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

/** Monthly totals (all months in the warehouse) and the 10 latest lines for one product. */
export async function getProductSalesData(productCode: string): Promise<FabricProductSalesData | null> {
  const params = { code: productCode.trim().padStart(8, '0') };
  const [monthly, recent] = await Promise.all([
    fabricClient.query<Record<string, any>>(
      'product monthly sales',
      `SELECT CONVERT(char(7), INVDET_TXNDATE, 126) AS month, MAX(INVDET_PRODESC) AS productDesc,
              SUM(CusQty) AS qty, SUM(NetSales) AS amount, COUNT(DISTINCT INVDET_INVNO) AS transactions
         FROM ${TABLE} WHERE INVDET_PROCODE = @code
        GROUP BY CONVERT(char(7), INVDET_TXNDATE, 126) ORDER BY month`,
      params
    ),
    fabricClient.query<Record<string, any>>(
      'product recent sales lines',
      `SELECT TOP 10 INVDET_INVNO AS invoiceNumber, INVDET_TXNDATE AS invoiceDate, LOC_DESC AS locationDesc,
              CusQty AS qty, INVDET_PROSELLING AS sellingPrice, NetSales AS amount
         FROM ${TABLE} WHERE INVDET_PROCODE = @code ORDER BY INVDET_TXNDATE DESC, INVDET_INVNO DESC`,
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
