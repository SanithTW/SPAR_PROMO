import { ProductSalesSummary, SalesFilterParams } from './sales.types.js';
import { getProductSalesData, querySalesLines, SalesSource } from '../fabric/fabricSales.service.js';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5-minute TTL cache

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Product sales performance, read live from the Fabric sales warehouse. */
export class SalesService {
  private summaryCache = new Map<string, { data: ProductSalesSummary | null; expiresAt: number }>();

  /** source: 'warehouse' = WH Sales (shops, Corporate), 'ir' = IR Central Sale (sales to independent retailers). */
  public async getProductSalesSummary(
    productCode: string,
    source: SalesSource = 'warehouse'
  ): Promise<ProductSalesSummary | null> {
    const cleanCode = productCode.trim().padStart(8, '0');
    const cacheKey = `${source}:${cleanCode}`;
    const cached = this.summaryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    let data;
    try {
      data = await getProductSalesData(cleanCode, source);
    } catch {
      return null;
    }
    if (!data) {
      this.summaryCache.set(cacheKey, { data: null, expiresAt: Date.now() + 60_000 });
      return null;
    }

    const monthlyQty: Record<string, number> = {};
    let totalQuantity = 0;
    let totalValue = 0;
    let totalTransactions = 0;
    for (const m of data.monthly) {
      monthlyQty[m.month] = m.qty;
      totalQuantity += m.qty;
      totalValue += m.amount;
      totalTransactions += m.transactions;
    }

    // Anchor on the last COMPLETE calendar month, so a part-finished current month never skews the figures.
    const now = new Date();
    const anchor = shiftMonth(`${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`, -1);
    const qtyIn = (ym: string) => monthlyQty[ym] || 0;
    const lastYearMonth = shiftMonth(anchor, -12);
    const avgMonths = [shiftMonth(anchor, -2), shiftMonth(anchor, -1), anchor];
    const firstSaleDate = data.monthly[0].month + '-01';
    const lastSaleDate = data.recent[0]?.invoiceDate.substring(0, 10) || anchor + '-01';

    const summary: ProductSalesSummary = {
      productCode: cleanCode,
      productDesc: data.productDesc || `Product ${cleanCode}`,
      totalTransactions,
      totalQuantitySold: parseFloat(totalQuantity.toFixed(2)),
      totalSalesValue: parseFloat(totalValue.toFixed(2)),
      averageSellingPrice: totalQuantity > 0 ? parseFloat((totalValue / totalQuantity).toFixed(2)) : 0,
      previousMonthQty: Math.round(qtyIn(anchor)),
      lastYearQty: Math.round(qtyIn(lastYearMonth)),
      avg3MonthsQty: Math.round(avgMonths.reduce((s, m) => s + qtyIn(m), 0) / avgMonths.length),
      salesNet: parseFloat(totalValue.toFixed(2)),
      periods: { previousMonth: anchor, lastYear: lastYearMonth, avg3Months: avgMonths, firstSaleDate, lastSaleDate },
      monthlyQty,
      recentSalesLines: data.recent.map((l) => ({ ...l, locationDesc: l.locationDesc ?? '' })),
    };

    this.summaryCache.set(cacheKey, { data: summary, expiresAt: Date.now() + CACHE_TTL_MS });
    return summary;
  }

  public async getBatchProductSalesSummaries(
    codes: string[],
    source: SalesSource = 'warehouse'
  ): Promise<Record<string, ProductSalesSummary | null>> {
    const unique = Array.from(new Set(codes.map((c) => c.trim()).filter(Boolean))).slice(0, 100);
    const entries = await Promise.all(unique.map(async (code) => [code, await this.getProductSalesSummary(code, source)] as const));
    return Object.fromEntries(entries);
  }

  /** Raw sales lines with filters (from Fabric). */
  public async querySales(params: SalesFilterParams) {
    return querySalesLines({
      productCode: params.product_code,
      locationCode: params.location_code,
      dateFrom: params.date_from,
      dateTo: params.date_to,
      limit: params.limit,
      offset: params.offset,
    });
  }
}

export const salesService = new SalesService();
