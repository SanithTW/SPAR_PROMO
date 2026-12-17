import { fabricClient } from './fabric.client.js';

const TABLE = 'dbo.View_Sale28MoCatgory';
const DEFAULT_DAYS = 28;
const MAX_RANGE_DAYS = 400;
const MAX_CODES = 100;
const MAX_LIMIT = 1000;

export interface ProductOutletSalesFilter {
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD (inclusive)
  productCodes?: string[];
  locationCodes?: string[];
  excludeVouchers?: boolean;
  limit?: number;
  offset?: number;
}

export interface ProductOutletSalesRow {
  productCode: string;
  productDesc: string;
  department: string | null;
  locationCode: string;
  locationAbr: string | null;
  locationDesc: string | null;
  qty: number;
  grossSales: number;
  netSales: number;
  invoiceCount: number;
  firstSaleDate: string | null;
  lastSaleDate: string | null;
}

export class FabricSalesInputError extends Error {}

const isoDay = (d: Date) => d.toISOString().substring(0, 10);

function parseDay(value: string, label: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new FabricSalesInputError(`${label} must be YYYY-MM-DD.`);
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new FabricSalesInputError(`${label} is not a valid date.`);
  return d;
}

export async function getSalesByProductAndOutlet(f: ProductOutletSalesFilter) {
  const to = f.dateTo ? parseDay(f.dateTo, 'date_to') : new Date(new Date().setUTCHours(0, 0, 0, 0));
  const from = f.dateFrom ? parseDay(f.dateFrom, 'date_from') : new Date(to.getTime() - (DEFAULT_DAYS - 1) * 86400000);
  if (from > to) throw new FabricSalesInputError('date_from must not be after date_to.');
  if ((to.getTime() - from.getTime()) / 86400000 > MAX_RANGE_DAYS) {
    throw new FabricSalesInputError(`Date range cannot exceed ${MAX_RANGE_DAYS} days.`);
  }

  const limit = Math.min(Math.max(f.limit ?? 200, 1), MAX_LIMIT);
  const offset = Math.max(f.offset ?? 0, 0);

  const params: Record<string, string | number | Date> = {
    from,
    // exclusive upper bound = day after date_to
    toExclusive: new Date(to.getTime() + 86400000),
    limit,
    offset,
  };
  const where = ['INVDET_TXNDATE >= @from', 'INVDET_TXNDATE < @toExclusive'];

  const addList = (values: string[] | undefined, column: string, prefix: string, pad?: number) => {
    const clean = Array.from(new Set((values ?? []).map((v) => v.trim()).filter(Boolean)));
    if (!clean.length) return;
    if (clean.length > MAX_CODES) throw new FabricSalesInputError(`At most ${MAX_CODES} ${prefix} values allowed.`);
    const names = clean.map((v, i) => {
      params[`${prefix}${i}`] = pad ? v.padStart(pad, '0') : v;
      return `@${prefix}${i}`;
    });
    where.push(`${column} IN (${names.join(', ')})`);
  };
  addList(f.productCodes, 'INVDET_PROCODE', 'pc', 8);
  addList(f.locationCodes, 'LOC_CODE', 'lc', 5);
  if (f.excludeVouchers) where.push('(INVDET_ISVOUCHER = 0 OR INVDET_ISVOUCHER IS NULL)');

  const rows = await fabricClient.query<Record<string, any>>(
    'sales by product and outlet',
    `SELECT INVDET_PROCODE AS productCode,
            MAX(INVDET_PRODESC) AS productDesc,
            MAX(Department) AS department,
            LOC_CODE AS locationCode,
            MAX(LOC_ABRCODE) AS locationAbr,
            MAX(LOC_DESC) AS locationDesc,
            SUM(CusQty) AS qty,
            SUM(GrossSales) AS grossSales,
            SUM(NetSales) AS netSales,
            COUNT(DISTINCT INVDET_INVNO) AS invoiceCount,
            MIN(INVDET_TXNDATE) AS firstSaleDate,
            MAX(INVDET_TXNDATE) AS lastSaleDate,
            COUNT(*) OVER() AS totalRows
       FROM ${TABLE}
      WHERE ${where.join(' AND ')}
      GROUP BY INVDET_PROCODE, LOC_CODE
      ORDER BY SUM(NetSales) DESC, INVDET_PROCODE, LOC_CODE
     OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    params
  );

  const num = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
  const items: ProductOutletSalesRow[] = rows.map((r) => ({
    productCode: r.productCode,
    productDesc: r.productDesc,
    department: r.department ?? null,
    locationCode: r.locationCode,
    locationAbr: r.locationAbr ?? null,
    locationDesc: r.locationDesc ?? null,
    qty: num(r.qty),
    grossSales: num(r.grossSales),
    netSales: num(r.netSales),
    invoiceCount: Number(r.invoiceCount) || 0,
    firstSaleDate: r.firstSaleDate ? new Date(r.firstSaleDate).toISOString().substring(0, 10) : null,
    lastSaleDate: r.lastSaleDate ? new Date(r.lastSaleDate).toISOString().substring(0, 10) : null,
  }));

  return {
    dateFrom: isoDay(from),
    dateTo: isoDay(to),
    total: rows.length ? Number(rows[0].totalRows) : 0,
    limit,
    offset,
    items,
  };
}

const HEAD_OFFICE = '00001';

/** Current shelf price per product: highest positive selling price in the last 30 days at shops (not Head Office). */
export async function getRecentSellingPrices(codes: string[]): Promise<Record<string, number>> {
  const clean = Array.from(new Set(codes.map((c) => c.trim().padStart(8, '0')).filter(Boolean))).slice(0, MAX_CODES);
  if (!clean.length) return {};
  const params: Record<string, string | Date> = {
    since: new Date(Date.now() - 30 * 86400000),
    ho: HEAD_OFFICE,
  };
  const names = clean.map((c, i) => ((params[`pc${i}`] = c), `@pc${i}`));
  const rows = await fabricClient.query<{ code: string; price: number }>(
    'recent selling prices',
    `SELECT INVDET_PROCODE AS code, MAX(INVDET_PROSELLING) AS price
       FROM ${TABLE}
      WHERE INVDET_PROCODE IN (${names.join(', ')})
        AND INVDET_TXNDATE >= @since AND LOC_CODE <> @ho AND INVDET_PROSELLING > 0
      GROUP BY INVDET_PROCODE`,
    params
  );
  return Object.fromEntries(rows.map((r) => [r.code, Number(r.price) || 0]));
}

export interface FabricProductSalesData {
  productDesc: string | null;
  monthly: Array<{ month: string; qty: number; amount: number; transactions: number }>;
  recent: Array<{
    invoiceNumber: string;
    invoiceDate: string;
    locationDesc: string | null;
    qty: number;
    sellingPrice: number;
    amount: number;
  }>;
}

/**
 * Where sales history comes from:
 *  - warehouse: "WH Sales", the shop sales table (Corporate promos)
 *  - ir: "IR Central Sale", SPAR's sales to independent retailers (IR promos)
 * Column names differ between the two tables.
 */
export type SalesSource = 'warehouse' | 'ir';

const SOURCES: Record<
  SalesSource,
  { table: string; code: string; date: string; desc: string; qty: string; amount: string; invoice: string; where: string; price: string }
> = {
  warehouse: {
    table: TABLE,
    code: 'INVDET_PROCODE',
    date: 'INVDET_TXNDATE',
    desc: 'INVDET_PRODESC',
    qty: 'CusQty',
    amount: 'NetSales',
    invoice: 'INVDET_INVNO',
    where: 'LOC_DESC',
    price: 'INVDET_PROSELLING',
  },
  ir: {
    table: 'dbo.Fact_CIR_Sales',
    code: '[Product Code]',
    date: '[Date]',
    desc: '[Product Desc]',
    qty: '[Qty]',
    amount: '[Amount]',
    invoice: '[Invoice Number]',
    where: '[Customer Name]', // the retailer that bought
    price: '[Selling Price]',
  },
};

/** Monthly totals (all months in the chosen table) and the 10 latest lines for one product. */
export async function getProductSalesData(
  productCode: string,
  source: SalesSource = 'warehouse'
): Promise<FabricProductSalesData | null> {
  const c = SOURCES[source];
  const params = { code: productCode.trim().padStart(8, '0') };
  const [monthly, recent] = await Promise.all([
    fabricClient.query<Record<string, any>>(
      `product monthly sales (${source})`,
      `SELECT CONVERT(char(7), ${c.date}, 126) AS month, MAX(${c.desc}) AS productDesc,
              SUM(${c.qty}) AS qty, SUM(${c.amount}) AS amount, COUNT(DISTINCT ${c.invoice}) AS transactions
         FROM ${c.table} WHERE ${c.code} = @code
        GROUP BY CONVERT(char(7), ${c.date}, 126) ORDER BY month`,
      params
    ),
    fabricClient.query<Record<string, any>>(
      `product recent sales lines (${source})`,
      `SELECT TOP 10 ${c.invoice} AS invoiceNumber, ${c.date} AS invoiceDate, ${c.where} AS locationDesc,
              ${c.qty} AS qty, ${c.price} AS sellingPrice, ${c.amount} AS amount
         FROM ${c.table} WHERE ${c.code} = @code ORDER BY ${c.date} DESC, ${c.invoice} DESC`,
      params
    ),
  ]);
  if (!monthly.length) return null;
  return {
    productDesc: monthly[monthly.length - 1].productDesc ?? null,
    monthly: monthly.map((m) => ({
      month: m.month,
      qty: Number(m.qty) || 0,
      amount: Number(m.amount) || 0,
      transactions: Number(m.transactions) || 0,
    })),
    recent: recent.map((r) => ({
      invoiceNumber: r.invoiceNumber,
      invoiceDate: new Date(r.invoiceDate).toISOString(),
      locationDesc: r.locationDesc ?? null,
      qty: Number(r.qty) || 0,
      sellingPrice: Number(r.sellingPrice) || 0,
      amount: Number(r.amount) || 0,
    })),
  };
}

/** Raw sales lines (paged), same filters as the old Sales API. Date range defaults to the last 28 days. */
export async function querySalesLines(f: {
  productCode?: string;
  locationCode?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}) {
  const to = f.dateTo ? parseDay(f.dateTo, 'date_to') : new Date(new Date().setUTCHours(0, 0, 0, 0));
  const from = f.dateFrom ? parseDay(f.dateFrom, 'date_from') : new Date(to.getTime() - (DEFAULT_DAYS - 1) * 86400000);
  if (from > to) throw new FabricSalesInputError('date_from must not be after date_to.');
  if ((to.getTime() - from.getTime()) / 86400000 > MAX_RANGE_DAYS) {
    throw new FabricSalesInputError(`Date range cannot exceed ${MAX_RANGE_DAYS} days.`);
  }
  const limit = Math.min(Math.max(f.limit ?? 100, 1), MAX_LIMIT);
  const offset = Math.max(f.offset ?? 0, 0);
  const params: Record<string, string | number | Date> = {
    from,
    toExclusive: new Date(to.getTime() + 86400000),
    limit,
    offset,
  };
  const where = ['INVDET_TXNDATE >= @from', 'INVDET_TXNDATE < @toExclusive'];
  if (f.productCode?.trim()) {
    params.pc = f.productCode.trim().padStart(8, '0');
    where.push('INVDET_PROCODE = @pc');
  }
  if (f.locationCode?.trim()) {
    params.lc = f.locationCode.trim().padStart(5, '0');
    where.push('LOC_CODE = @lc');
  }
  const rows = await fabricClient.query<Record<string, any>>(
    'sales lines',
    `SELECT INVDET_INVNO, INVDET_TXNDATE, INVDET_LINENO, LOC_CODE, LOC_DESC, MemberCode, INVDET_PROCODE,
            INVDET_PRODESC, Department, CusQty, INVDET_PROSELLING, GrossSales, NetSales,
            COUNT(*) OVER() AS totalRows
       FROM ${TABLE} WHERE ${where.join(' AND ')}
      ORDER BY INVDET_TXNDATE DESC, INVDET_INVNO, INVDET_LINENO
     OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    params
  );
  return {
    total: rows.length ? Number(rows[0].totalRows) : 0,
    limit,
    offset,
    items: rows.map((r) => ({
      invoice_number: r.INVDET_INVNO,
      invoice_date: new Date(r.INVDET_TXNDATE).toISOString(),
      line_no: r.INVDET_LINENO,
      location_code: r.LOC_CODE,
      location_desc: r.LOC_DESC,
      member_code: r.MemberCode,
      product_code: r.INVDET_PROCODE,
      product_desc: r.INVDET_PRODESC,
      department: r.Department,
      qty: String(r.CusQty ?? 0),
      selling_price: String(r.INVDET_PROSELLING ?? 0),
      gross_amount: String(r.GrossSales ?? 0),
      amount: String(r.NetSales ?? 0),
    })),
  };
}

export interface IrSalesFilter {
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD (inclusive)
  productCodes?: string[];
  customerCodes?: string[];
  limit?: number;
  offset?: number;
}

/** IR Central Sale (dbo.Fact_CIR_Sales) summed per product and retailer. Returns/credit notes net off. */
export async function getIrSalesByProductAndCustomer(f: IrSalesFilter) {
  const to = f.dateTo ? parseDay(f.dateTo, 'date_to') : new Date(new Date().setUTCHours(0, 0, 0, 0));
  const from = f.dateFrom ? parseDay(f.dateFrom, 'date_from') : new Date(to.getTime() - (DEFAULT_DAYS - 1) * 86400000);
  if (from > to) throw new FabricSalesInputError('date_from must not be after date_to.');
  if ((to.getTime() - from.getTime()) / 86400000 > MAX_RANGE_DAYS) {
    throw new FabricSalesInputError(`Date range cannot exceed ${MAX_RANGE_DAYS} days.`);
  }
  const limit = Math.min(Math.max(f.limit ?? 200, 1), MAX_LIMIT);
  const offset = Math.max(f.offset ?? 0, 0);
  const params: Record<string, string | number | Date> = {
    from,
    toExclusive: new Date(to.getTime() + 86400000),
    limit,
    offset,
  };
  const where = ['[Date] >= @from', '[Date] < @toExclusive'];
  const addList = (values: string[] | undefined, column: string, prefix: string, pad: number) => {
    const clean = Array.from(new Set((values ?? []).map((v) => v.trim()).filter(Boolean)));
    if (!clean.length) return;
    if (clean.length > MAX_CODES) throw new FabricSalesInputError(`At most ${MAX_CODES} ${prefix} values allowed.`);
    where.push(`${column} IN (${clean.map((v, i) => ((params[`${prefix}${i}`] = v.padStart(pad, '0')), `@${prefix}${i}`)).join(', ')})`);
  };
  addList(f.productCodes, '[Product Code]', 'pc', 8);
  addList(f.customerCodes, '[Customer Code]', 'cc', 10);

  const rows = await fabricClient.query<Record<string, any>>(
    'IR sales by product and customer',
    `SELECT [Product Code] AS productCode, MAX([Product Desc]) AS productDesc,
            [Customer Code] AS customerCode, MAX([Customer Name]) AS customerName,
            SUM([Qty]) AS qty, SUM([Amount]) AS amount,
            COUNT(DISTINCT [Invoice Number]) AS invoiceCount,
            MIN([Date]) AS firstSaleDate, MAX([Date]) AS lastSaleDate,
            COUNT(*) OVER() AS totalRows
       FROM dbo.Fact_CIR_Sales
      WHERE ${where.join(' AND ')}
      GROUP BY [Product Code], [Customer Code]
      ORDER BY SUM([Amount]) DESC, [Product Code], [Customer Code]
     OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    params
  );
  const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
  const day = (v: unknown) => (v ? new Date(v as string).toISOString().substring(0, 10) : null);
  return {
    dateFrom: isoDay(from),
    dateTo: isoDay(to),
    total: rows.length ? Number(rows[0].totalRows) : 0,
    limit,
    offset,
    items: rows.map((r) => ({
      productCode: r.productCode,
      productDesc: r.productDesc,
      customerCode: r.customerCode,
      customerName: r.customerName,
      qty: money(r.qty),
      amount: money(r.amount),
      invoiceCount: Number(r.invoiceCount) || 0,
      firstSaleDate: day(r.firstSaleDate),
      lastSaleDate: day(r.lastSaleDate),
    })),
  };
}
