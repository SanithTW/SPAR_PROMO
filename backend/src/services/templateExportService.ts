import ExcelJS from 'exceljs';
import { PromoLineData, PromoListData } from '../types/index.js';
import { linePromoType, NO_LINE_PROMO_TYPE } from './typeReviewService.js';
import { ALL_OUTLETS_LABEL, ALL_IR_OUTLETS_LABEL, normalizeOutletName } from '../config/outlets.js';
import { dbStore } from '../data/dbStore.js';

/** The outlet lists in use (kept by Master Data): see dbStore.outletConfig(). */
export type OutletConfig = Awaited<ReturnType<typeof dbStore.outletConfig>>;

export type TemplateKind = 'corporate' | 'ir';

const BASE_HEADERS = [
  'Promo Type',
  'Location',
  'From Date',
  'To Date',
  'ProCode',
  'Product_Description',
  'Supplier Disc %',
  'SPAR Disc %',
] as const;
const TIER_HEADERS = ['T1', 'T2', 'T3'] as const;

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = new Date(v as string | Date);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Outlets a line runs in for the given template, one entry each.
 * Corporate: SPAR outlets ("All outlets" or nothing saved = every SPAR outlet); IR outlets are left out.
 * IR: only independent retailers ("All IR outlets" = every one); SPAR outlets are left out.
 */
export function lineOutlets(line: PromoLineData, kind: TemplateKind, outlets: OutletConfig): string[] {
  const IR_SET = new Set<string>(outlets.irKnown);
  const saved =
    line.outlets ||
    /Outlets:\s*(.+?)(?:,\s*Feature:|$)/.exec(line.notes || '')?.[1]?.replace(/\s*\(Default\)\s*$/, '').trim() ||
    '';
  const picked = saved
    .split(',')
    .map(normalizeOutletName)
    .filter(Boolean);
  if (kind === 'ir') {
    if (picked.includes(ALL_IR_OUTLETS_LABEL)) return [...outlets.ir];
    return Array.from(new Set(picked.filter((o) => IR_SET.has(o))));
  }
  if (picked.length === 0 || picked.some((o) => o === ALL_OUTLETS_LABEL || o === 'ALL')) return [...outlets.spar];
  return Array.from(new Set(picked.filter((o) => !IR_SET.has(o) && o !== ALL_IR_OUTLETS_LABEL)));
}

/**
 * Corporate / IR promo template: one row per promo line per outlet.
 * The IR template lists the independent retailers and adds T1/T2/T3 (size: big / medium / small); the
 * row is marked "Y" under the sizes picked on the line (or the retailer's own size set in Master Data).
 */
export async function generateTemplateExcel(promos: PromoListData[], kind: TemplateKind): Promise<Buffer> {
  const outlets = await dbStore.outletConfig();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(kind === 'ir' ? 'IR Template' : 'Corporate Template');
  const headers: string[] = kind === 'ir' ? [...BASE_HEADERS, ...TIER_HEADERS] : [...BASE_HEADERS];

  sheet.addRow(headers);
  const widths = [22, 20, 13, 13, 12, 44, 16, 14, 6, 6, 6];
  headers.forEach((_, i) => (sheet.getColumn(i + 1).width = widths[i]));
  const head = sheet.getRow(1);
  head.font = { bold: true };
  head.alignment = { vertical: 'middle' };
  head.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
    cell.border = { bottom: { style: 'thin' } };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const DATE = 'd-mmm-yyyy';
  const PCT = '0.00%';
  const rows: Array<Array<ExcelJS.CellValue>> = [];
  for (const promo of promos) {
    for (const line of promo.promoLines || []) {
      const type = linePromoType(line);
      const from = toDate(line.from) ?? toDate(promo.startDate);
      const to = toDate(line.to) ?? toDate(promo.endDate);
      const sup = num(line.supDisc);
      const spar = num(line.sparDisc);
      for (const outlet of lineOutlets(line, kind, outlets)) {
        const row: ExcelJS.CellValue[] = [
          type === NO_LINE_PROMO_TYPE ? '' : type.toUpperCase(),
          outlet,
          from,
          to,
          line.product?.sku || '',
          line.desc || line.product?.name || '',
          sup === null ? null : sup / 100,
          spar === null ? null : spar / 100,
        ];
        if (kind === 'ir') {
          // The sizes picked on the line; if none, the retailer's own size (when Master Data has it).
          const picked = (line.sizes || '')
            .split(',')
            .map((t) => t.trim().toUpperCase())
            .filter(Boolean);
          const sizes = picked.length ? picked : [outlets.tier[outlet]];
          row.push(...TIER_HEADERS.map((t) => (sizes.includes(t) ? 'Y' : null)));
        }
        rows.push(row);
      }
    }
  }

  // Stable order: promo type, outlet, product code
  rows.sort(
    (a, b) =>
      String(a[0]).localeCompare(String(b[0])) ||
      String(a[1]).localeCompare(String(b[1])) ||
      String(a[4]).localeCompare(String(b[4]))
  );
  for (const r of rows) {
    const row = sheet.addRow(r);
    row.getCell(3).numFmt = DATE;
    row.getCell(4).numFmt = DATE;
    row.getCell(5).numFmt = '@'; // keep leading zeros in product codes
    row.getCell(7).numFmt = PCT;
    row.getCell(8).numFmt = PCT;
    if (kind === 'ir') for (const c of [9, 10, 11]) row.getCell(c).alignment = { horizontal: 'center' };
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
