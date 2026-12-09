import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { PromoLineData, PromoListData } from '../types/index.js';
import { linePromoType, NO_LINE_PROMO_TYPE } from './typeReviewService.js';

/** Promotion types in the same order as the Promo Entry dropdown (and the web pages). */
const LINE_PROMO_TYPE_ORDER = [
  'Special Promo',
  'Monthly (1st cycle)',
  'Monthly (2nd cycle)',
  'Rewards',
  'WEHD',
  'Stock Clearance',
  'Celeste',
];

/** Light fill + dark text per type, matching the web badges. [fill, text] as hex without '#'. */
const TYPE_COLOURS: Record<string, [string, string]> = {
  'Special Promo': ['D1FAE5', '065F46'],
  'Monthly (1st cycle)': ['E0F2FE', '075985'],
  'Monthly (2nd cycle)': ['E0E7FF', '3730A3'],
  Rewards: ['FEF3C7', '92400E'],
  WEHD: ['FFE4E6', '9F1239'],
  'Stock Clearance': ['FFEDD5', '9A3412'],
  Celeste: ['EDE9FE', '5B21B6'],
};
const OTHER_TYPE_COLOURS: [string, string] = ['F1F5F9', '334155'];
const typeColours = (type: string) => TYPE_COLOURS[type] || OTHER_TYPE_COLOURS;

interface TypeGroupRow {
  promo: PromoListData;
  line: PromoLineData;
}

interface TypeGroup {
  type: string;
  rows: TypeGroupRow[];
  promoCount: number;
  volume: number;
  revenue: number;
  margin: number;
  /** Forecast margin as a fraction of forecast revenue (0.123 = 12.3%), null without revenue. */
  marginRatio: number | null;
}

/** Every line of every promo, grouped by the promotion type Staff picked, in dropdown order. */
function groupLinesByPromoType(promos: PromoListData[]): TypeGroup[] {
  const byType = new Map<string, TypeGroupRow[]>();
  for (const promo of promos) {
    for (const line of promo.promoLines || []) {
      const type = linePromoType(line);
      const bucket = byType.get(type);
      if (bucket) bucket.push({ promo, line });
      else byType.set(type, [{ promo, line }]);
    }
  }
  const rank = (t: string) => {
    if (t === NO_LINE_PROMO_TYPE) return 1000;
    const i = LINE_PROMO_TYPE_ORDER.indexOf(t);
    return i >= 0 ? i : 500;
  };
  return [...byType.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([type, rows]) => {
      rows.sort(
        (a, b) =>
          a.promo.promoCode.localeCompare(b.promo.promoCode) ||
          (a.line.product?.sku || '').localeCompare(b.line.product?.sku || '')
      );
      const sum = (pick: (l: PromoLineData) => number | null | undefined) =>
        rows.reduce((s, r) => s + (Number(pick(r.line)) || 0), 0);
      const revenue = sum((l) => l.forecastRevenue);
      const margin = sum((l) => l.forecastMargin);
      return {
        type,
        rows,
        promoCount: new Set(rows.map((r) => r.promo.id)).size,
        volume: sum((l) => l.estimatedVolume),
        revenue,
        margin,
        marginRatio: revenue ? margin / revenue : null,
      };
    });
}

const creatorName = (p: PromoListData) =>
  p.creator ? `${p.creator.firstName} ${p.creator.lastName}`.trim() : '';

// ---------------------------------------------------------------------------------------------
// "Special Promo - MB, TG - Sep 2026" Excel template (repo root). Approved-promo Excel exports
// write their lines into its PROMO DETAILS sheet so the file matches the format the team uses.
// ---------------------------------------------------------------------------------------------
const TEMPLATE_FILE = 'Special Promo - MB, TG - Sep 2026.template.xlsx';
const TEMPLATE_SHEET = 'PROMO DETAILS';
/** Rows 11–13 are the headers; data starts on row 14. */
const TEMPLATE_FIRST_ROW = 14;
/** Columns A (Food/Non Food/Fresh) to AY (Outlet). */
const TEMPLATE_COLS = 51;

function findPromoDetailsTemplate(): string {
  const candidates = [path.resolve(process.cwd(), TEMPLATE_FILE), path.resolve(process.cwd(), '..', TEMPLATE_FILE)];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(`Excel template "${TEMPLATE_FILE}" was not found (looked in: ${candidates.join(', ')}).`);
  }
  return found;
}

/**
 * The template highlights duplicate DC codes (column J) and POS codes (column K) with Excel's
 * "Duplicate Values" rule. ExcelJS can't write that rule type back: it saves empty
 * <conditionalFormatting> elements and Excel then refuses to open the file. Rebuild the same
 * highlight as formula rules ExcelJS writes correctly.
 */
function rebuildDuplicateHighlights(sheet: ExcelJS.Worksheet): void {
  const redHighlight: Partial<ExcelJS.Style> = {
    font: { color: { argb: 'FF9C0006' } },
    fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } },
  };
  const first = TEMPLATE_FIRST_ROW;
  (sheet as unknown as { conditionalFormattings: unknown[] }).conditionalFormattings = [];
  for (const col of ['J', 'K']) {
    sheet.addConditionalFormatting({
      ref: `${col}${first}:${col}1048576`,
      rules: [
        {
          type: 'expression',
          priority: 1,
          formulae: [`AND(${col}${first}<>"",COUNTIF($${col}$${first}:$${col}$1048576,${col}${first})>1)`],
          style: redHighlight,
        },
      ],
    });
  }
}

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = new Date(v as string | Date);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * One promo line in the template's column layout (A–AY). Inputs come from the line and its
 * Product Master record; calculated columns are written as the template's formulas, with their
 * values cached so the file reads correctly even before Excel recalculates.
 *
 * Lines saved without the supplier/SPAR discount split (or without sales history) can't drive
 * those formulas, so their approved figures are written as plain values instead.
 */
function writePromoDetailsRow(row: ExcelJS.Row, R: number, promo: PromoListData, line: PromoLineData): void {
  const p = line.product;
  const set = (col: string, value: ExcelJS.CellValue, numFmt?: string) => {
    const cell = row.getCell(col);
    cell.value = value;
    if (numFmt) cell.numFmt = numFmt;
  };
  const f = (formula: string, result: number | string) => ({ formula, result }) as ExcelJS.CellFormulaValue;
  const PCT = '0.00%';
  const MONEY = '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)';
  const QTY = '_(* #,##0_);_(* (#,##0);_(* "-"??_);_(@_)';

  // --- Period ---
  const from = toDate(line.from) ?? toDate(promo.startDate);
  const to = toDate(line.to) ?? toDate(promo.endDate);
  const days =
    num(line.days) ?? (from && to ? Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1 : 0);

  // --- Pricing inputs ---
  const nmrp = num(line.nmrp) ?? num(p?.retailPrice) ?? 0;
  const baseCost = num(p?.baseCost);
  const normalMargin = num(line.normalMargin) ?? (nmrp > 0 && baseCost !== null ? (nmrp - baseCost) / nmrp : 0);
  const supPct = num(line.supDisc);
  const sparPct = num(line.sparDisc);
  const hasSplit = supPct !== null && sparPct !== null;
  const sup = (supPct ?? 0) / 100;
  const spar = (sparPct ?? 0) / 100;

  const type = linePromoType(line);
  const typeLabel = type === NO_LINE_PROMO_TYPE ? '' : type.toUpperCase();
  const tabloid = line.tabloid || (line.featurePosition && line.featurePosition !== 'None' ? line.featurePosition : '');
  const outlet =
    line.outlets || /Outlets:\s*(.+?)(?:,\s*Feature:|$)/.exec(line.notes || '')?.[1]?.replace(/\s*\(Default\)\s*$/, '').trim() || '';

  // A–N: what is promoted, where and when
  set('A', line.food || promo.department?.name || '');
  set('B', typeLabel);
  set('C', from, 'd-mmm');
  set('D', to, 'd-mmm');
  set('E', f(`D${R}-C${R}+1`, days));
  set('F', line.dept || p?.departmentName || promo.department?.name || '');
  set('G', line.subDept || p?.subDepartment || '');
  set('H', line.pClass || p?.productClass || '');
  set('I', line.segment || p?.segment || '');
  set('J', line.dc || p?.dcCode || '');
  set('K', line.pos || '');
  set('L', line.barcode || p?.barcode || '');
  set('M', line.desc || p?.name || '');
  set('N', line.statusText || '');

  // O–Y: pricing
  set('O', nmrp, MONEY);
  set('P', normalMargin, PCT);
  let sellingAfterRound: number;
  if (hasSplit) {
    const finalCost = nmrp - nmrp * (normalMargin + sup);
    const beforeRound = nmrp - nmrp * (spar + sup);
    sellingAfterRound = Math.round(beforeRound / 10) * 10;
    set('Q', sup, PCT);
    set('R', spar, PCT);
    set('S', f(`O${R}-(O${R}*(P${R}+Q${R}))`, finalCost), MONEY);
    set('T', f(`O${R}-(O${R}*(R${R}+Q${R}))`, beforeRound), MONEY);
    set('U', f(`MROUND(T${R},10)`, sellingAfterRound), MONEY);
    set('V', f(`IFERROR((T${R}-U${R})/T${R},0)`, beforeRound ? (beforeRound - sellingAfterRound) / beforeRound : 0), PCT);
    set('W', f(`IFERROR((U${R}-S${R})/U${R},0)`, sellingAfterRound ? (sellingAfterRound - finalCost) / sellingAfterRound : 0), PCT);
  } else {
    // No supplier/SPAR split saved for this line: show the approved price, cost and margin as values.
    sellingAfterRound = num(line.promoPrice) ?? 0;
    set('S', num(line.netCost) ?? num(line.dealCost), MONEY);
    set('T', sellingAfterRound, MONEY);
    set('U', sellingAfterRound, MONEY);
    set('W', (num(line.marginPercent) ?? 0) / 100, PCT);
  }
  const saving = nmrp - sellingAfterRound;
  set('X', f(`O${R}-U${R}`, saving), MONEY);
  set('Y', f(`IFERROR(X${R}/O${R},0)`, nmrp ? saving / nmrp : 0), PCT);

  // Z–AM: supplier, comment, sales history
  const avg3 = num(line.avg3Months);
  set('Z', p?.supplierName || line.supplierName || '');
  set('AA', line.comment || '');
  set('AC', avg3, QTY);
  set('AE', tabloid);
  set('AF', num(line.previousMonth), QTY);
  set('AG', num(line.lastYear), QTY);
  set('AH', avg3, QTY);
  set('AI', num(line.salesNet), QTY);

  // AN–AX: promo forecast
  let forecastQty: number;
  if (avg3 !== null) {
    const avgQty = (avg3 / 30) * days;
    const sparContribBase = avgQty * (nmrp * spar);
    const incSales = normalMargin - spar > 0 && nmrp ? sparContribBase / (nmrp * (normalMargin - spar)) : 0;
    const t = tabloid.toUpperCase();
    const upliftPct =
      typeLabel === 'WEHD' ? 0.5 : typeLabel === 'REWARDS' ? 0.8 : t.includes('FRONT') ? 0.25 : t.includes('INSIDER') ? 0.2 : 0.15;
    const inc5 = avgQty * 0.05;
    forecastQty = Math.ceil(avgQty + avgQty * upliftPct + inc5);
    set('AN', f(`AH${R}/30*E${R}`, avgQty), MONEY);
    set('AO', f(`AN${R}*O${R}`, avgQty * nmrp), MONEY);
    set('AP', f(`AN${R}*(O${R}*R${R})`, sparContribBase), MONEY);
    set('AQ', f(`IF((P${R}-R${R})>0,AP${R}/(O${R}*(P${R}-R${R})),0)`, incSales), MONEY);
    set(
      'AR',
      f(
        `IF(B${R}="WEHD",50%,IF(B${R}="REWARDS",80%,IF(ISNUMBER(SEARCH("FRONT",AE${R})),25%,IF(ISNUMBER(SEARCH("INSIDER",AE${R})),20%,15%))))`,
        upliftPct
      ),
      PCT
    );
    set('AS', f(`AN${R}*5%`, inc5), MONEY);
    set('AT', f(`CEILING(SUM(AN${R},(AN${R}*AR${R}),AS${R}),1)`, forecastQty), QTY);
  } else {
    // No sales history saved for this line: use the approved forecast volume.
    forecastQty = num(line.forecastedQty) ?? num(line.estimatedVolume) ?? 0;
    set('AT', forecastQty, QTY);
  }
  set('AD', forecastQty, '0');
  const totalSavings = forecastQty * saving;
  const supplierContrib = hasSplit ? forecastQty * nmrp * sup : num(line.coopSupport) ?? 0;
  set('AU', f(`AT${R}*O${R}`, forecastQty * nmrp), QTY);
  set('AV', f(`AT${R}*X${R}`, totalSavings), MONEY);
  set('AW', hasSplit ? f(`AT${R}*O${R}*Q${R}`, supplierContrib) : supplierContrib, MONEY);
  set('AX', f(`AV${R}-AW${R}`, totalSavings - supplierContrib), MONEY);
  set('AY', outlet);
}

export class ExportService {
  /**
   * Excel export for one approved promo: the official "Special Promo - MB, TG" PROMO DETAILS sheet,
   * plus a "By Promotion Type" summary sheet.
   */
  public async generateExcel(promo: PromoListData): Promise<Buffer> {
    const workbook = await this.buildPromoDetailsWorkbook([promo]);
    this.addPromotionTypeSheet(workbook, [promo]);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  /**
   * Load the "Special Promo - MB, TG" template and write every line of the given promos into its
   * PROMO DETAILS sheet (row 14 onwards, columns A–AY), ordered by promotion type.
   * The template file itself is never modified.
   */
  private async buildPromoDetailsWorkbook(promos: PromoListData[]): Promise<ExcelJS.Workbook> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(findPromoDetailsTemplate());
    workbook.creator = 'SPAR Promo Approval System';
    workbook.created = new Date();
    // Excel recalculates every formula when the file is opened.
    workbook.calcProperties.fullCalcOnLoad = true;

    const sheet = workbook.getWorksheet(TEMPLATE_SHEET) ?? workbook.worksheets[0];
    rebuildDuplicateHighlights(sheet);
    const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? {}));
    const lastCol = Math.max(sheet.columnCount, TEMPLATE_COLS);

    // Styles of the template's first sample row (borders, fills, number formats) and of a blank row.
    const dataStyles = Array.from({ length: TEMPLATE_COLS }, (_, i) =>
      clone(sheet.getRow(TEMPLATE_FIRST_ROW).getCell(i + 1).style)
    );
    const blankStyles = Array.from({ length: lastCol }, (_, i) =>
      clone(sheet.getRow(TEMPLATE_FIRST_ROW + 2).getCell(i + 1).style)
    );

    // Clear the template's sample rows and the note under them.
    for (let r = TEMPLATE_FIRST_ROW; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      for (let c = 1; c <= lastCol; c++) {
        const cell = row.getCell(c);
        cell.value = null;
        cell.style = clone(blankStyles[c - 1]);
      }
    }
    // The template carries 55 copies of an invisible 1x1 spacer GIF pasted onto the sample rows.
    (sheet as unknown as { _media: unknown[] })._media = [];

    let r = TEMPLATE_FIRST_ROW;
    for (const group of groupLinesByPromoType(promos)) {
      for (const { promo, line } of group.rows) {
        const row = sheet.getRow(r);
        dataStyles.forEach((s, i) => (row.getCell(i + 1).style = clone(s)));
        writePromoDetailsRow(row, r, promo, line);
        row.commit();
        r++;
      }
    }
    return workbook;
  }

  /**
   * First sheet of the batch workbook: a summary per promotion type, then one section per type
   * (coloured heading, its lines, subtotal), the same grouping as the Approved Promos page.
   */
  private addPromotionTypeSheet(workbook: ExcelJS.Workbook, promos: PromoListData[]): void {
    const groups = groupLinesByPromoType(promos);
    const sheet = workbook.addWorksheet('By Promotion Type', {
      views: [{ showGridLines: false, state: 'frozen', ySplit: 1 }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const headers = [
      'Promo Code',
      'Campaign Title',
      'Department',
      'SKU',
      'Product Name',
      'Category',
      'Normal Retail',
      'Promo Price',
      'Discount %',
      'Margin %',
      'Est. Volume',
      'Forecast Revenue',
      'Forecast Margin',
      'Submitted By',
    ];
    const lastCol = headers.length; // N
    const widths = [17, 30, 13, 11, 36, 24, 13, 12, 11, 10, 11, 16, 15, 17];
    widths.forEach((w, i) => (sheet.getColumn(i + 1).width = w));

    const totalLines = groups.reduce((n, g) => n + g.rows.length, 0);
    sheet.mergeCells(1, 1, 1, lastCol);
    const banner = sheet.getCell(1, 1);
    banner.value = `SPAR APPROVED PROMOTIONS BY PROMOTION TYPE — ${totalLines} LINES IN ${groups.length} TYPES (${promos.length} PROMO LISTS)`;
    banner.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    banner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF007D32' } };
    banner.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(1).height = 28;

    const thinBorder = { style: 'thin' as const, color: { argb: 'FFE2E8F0' } };
    const money = '"R"#,##0.00';

    // --- Summary per type ---
    let r = 3;
    const sumHeaders = ['Promotion Type', 'Lines', 'Promo Lists', 'Est. Volume', 'Forecast Revenue', 'Forecast Margin', 'Margin %'];
    const sh = sheet.getRow(r++);
    sh.values = sumHeaders;
    sh.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    for (let c = 1; c <= sumHeaders.length; c++) {
      sh.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    }
    for (const g of groups) {
      const [fill, text] = typeColours(g.type);
      const row = sheet.getRow(r++);
      row.values = [g.type, g.rows.length, g.promoCount, g.volume, g.revenue, g.margin, g.marginRatio ?? ''];
      row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fill}` } };
      row.getCell(1).font = { bold: true, color: { argb: `FF${text}` } };
      row.getCell(4).numFmt = '#,##0';
      row.getCell(5).numFmt = money;
      row.getCell(6).numFmt = money;
      row.getCell(7).numFmt = '0.0%';
      for (let c = 1; c <= sumHeaders.length; c++) row.getCell(c).border = { bottom: thinBorder };
    }
    const tot = sheet.getRow(r++);
    const revenueAll = groups.reduce((s, g) => s + g.revenue, 0);
    const marginAll = groups.reduce((s, g) => s + g.margin, 0);
    tot.values = [
      'Total',
      totalLines,
      promos.length,
      groups.reduce((s, g) => s + g.volume, 0),
      revenueAll,
      marginAll,
      revenueAll ? marginAll / revenueAll : '',
    ];
    tot.font = { bold: true };
    tot.getCell(4).numFmt = '#,##0';
    tot.getCell(5).numFmt = money;
    tot.getCell(6).numFmt = money;
    tot.getCell(7).numFmt = '0.0%';

    // --- One section per type ---
    for (const g of groups) {
      r += 2;
      const [fill, text] = typeColours(g.type);
      sheet.mergeCells(r, 1, r, lastCol);
      const head = sheet.getCell(r, 1);
      const marginTxt = g.marginRatio === null ? '—' : `${(g.marginRatio * 100).toFixed(1)}%`;
      head.value = `${g.type}  ·  ${g.rows.length} line(s) from ${g.promoCount} promo list(s)  ·  Forecast R ${g.revenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}  ·  Margin ${marginTxt}`;
      head.font = { name: 'Calibri', size: 12, bold: true, color: { argb: `FF${text}` } };
      head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fill}` } };
      head.alignment = { vertical: 'middle', indent: 1 };
      sheet.getRow(r).height = 22;
      r++;

      const hr = sheet.getRow(r++);
      hr.values = headers;
      hr.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
      for (let c = 1; c <= lastCol; c++) {
        hr.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        hr.getCell(c).border = { bottom: thinBorder };
      }

      for (const { promo, line } of g.rows) {
        const row = sheet.getRow(r++);
        row.values = [
          promo.promoCode,
          promo.title,
          promo.department?.name || promo.departmentId,
          line.product?.sku || line.productId,
          line.product?.name || '',
          line.product?.category || '',
          Number(line.product?.retailPrice || 0),
          Number(line.promoPrice || 0),
          Number(line.discountPercent || 0) / 100,
          Number(line.marginPercent || 0) / 100,
          Number(line.estimatedVolume || 0),
          Number(line.forecastRevenue || 0),
          Number(line.forecastMargin || 0),
          creatorName(promo),
        ];
        [7, 8, 12, 13].forEach((c) => (row.getCell(c).numFmt = money));
        [9, 10].forEach((c) => (row.getCell(c).numFmt = '0.0%'));
        row.getCell(11).numFmt = '#,##0';
        if (Number(line.marginPercent || 0) < 10) row.getCell(10).font = { color: { argb: 'FFE11D48' }, bold: true };
        for (let c = 1; c <= lastCol; c++) row.getCell(c).border = { bottom: thinBorder };
      }

      const sub = sheet.getRow(r++);
      sub.getCell(1).value = `${g.type} subtotal`;
      sub.getCell(11).value = g.volume;
      sub.getCell(12).value = g.revenue;
      sub.getCell(13).value = g.margin;
      sub.getCell(10).value = g.marginRatio ?? '';
      sub.font = { bold: true };
      sub.getCell(10).numFmt = '0.0%';
      sub.getCell(11).numFmt = '#,##0';
      sub.getCell(12).numFmt = money;
      sub.getCell(13).numFmt = money;
    }
  }

  /**
   * Batch Excel export: every approved line in the template's PROMO DETAILS sheet, ordered by
   * promotion type, plus a "By Promotion Type" summary sheet.
   */
  public async generateBatchExcel(promos: PromoListData[]): Promise<Buffer> {
    const workbook = await this.buildPromoDetailsWorkbook(promos);
    this.addPromotionTypeSheet(workbook, promos);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  /**
   * PDF: summary per promotion type, then one section per type with its lines and a subtotal.
   * Returns the y position after the last section.
   */
  private drawPromotionTypeSections(doc: PDFKit.PDFDocument, promos: PromoListData[], startY: number): number {
    const groups = groupLinesByPromoType(promos);
    const left = 30;
    const right = doc.page.width - 30;
    const bottom = doc.page.height - 40;
    let y = startY;

    const newPage = () => {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 30 });
      y = 36;
    };
    const ensure = (h: number) => {
      if (y + h > bottom) newPage();
    };
    const money = (n: number) => `R ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const pctTxt = (ratio: number | null) => (ratio === null ? '—' : `${(ratio * 100).toFixed(1)}%`);

    // --- Summary per type ---
    doc.fillColor('#0F172A').fontSize(12).font('Helvetica-Bold').text('By promotion type', left, y);
    y += 20;
    const sCols = [left, 190, 250, 330, 420, 540, 660];
    const sHead = ['Promotion type', 'Lines', 'Promo lists', 'Est. volume', 'Forecast revenue', 'Forecast margin', 'Margin %'];
    doc.rect(left, y - 3, right - left, 16).fill('#1E293B');
    doc.fillColor('#FFFFFF').fontSize(8.5).font('Helvetica-Bold');
    sHead.forEach((h, i) => doc.text(h, sCols[i] + 4, y + 1, { width: 115 }));
    y += 17;
    doc.font('Helvetica').fontSize(8.5);
    for (const g of groups) {
      ensure(16);
      const [fill, text] = typeColours(g.type);
      doc.rect(left, y - 3, 158, 15).fill(`#${fill}`);
      doc.fillColor(`#${text}`).font('Helvetica-Bold').text(g.type, sCols[0] + 4, y, { width: 150 });
      doc.fillColor('#0F172A').font('Helvetica');
      [String(g.rows.length), String(g.promoCount), g.volume.toLocaleString(), money(g.revenue), money(g.margin), pctTxt(g.marginRatio)].forEach(
        (v, i) => doc.text(v, sCols[i + 1] + 4, y, { width: 115 })
      );
      y += 16;
    }

    // --- One section per type ---
    const lCols = [left, 122, 300, 395, 452, 509, 552, 600, 642, 722];
    const lHead = ['Promo list', 'Product', 'Category', 'Normal', 'Promo', 'Disc %', 'Margin %', 'Est. vol', 'Forecast', 'Submitted by'];
    const lWidths = [90, 175, 92, 55, 55, 40, 45, 40, 78, 70];

    const drawSectionHead = (g: TypeGroup, cont: boolean) => {
      const [fill, text] = typeColours(g.type);
      doc.rect(left, y, right - left, 20).fill(`#${fill}`);
      doc
        .fillColor(`#${text}`)
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .text(`${g.type}${cont ? ' (continued)' : ''}`, left + 6, y + 5, { continued: !cont });
      if (!cont) {
        doc
          .fontSize(8.5)
          .font('Helvetica')
          .fillColor('#334155')
          .text(
            `    ${g.rows.length} line(s) from ${g.promoCount} promo list(s)  ·  Forecast ${money(g.revenue)}  ·  Margin ${pctTxt(g.marginRatio)}`
          );
      }
      y += 25;
      doc.fillColor('#64748B').fontSize(7.5).font('Helvetica-Bold');
      lHead.forEach((h, i) => doc.text(h.toUpperCase(), lCols[i], y, { width: lWidths[i] }));
      y += 12;
      doc.moveTo(left, y - 2).lineTo(right, y - 2).strokeColor('#E2E8F0').stroke();
    };

    for (const g of groups) {
      y += 14;
      ensure(70);
      drawSectionHead(g, false);
      doc.font('Helvetica').fontSize(8);
      for (const { promo, line } of g.rows) {
        if (y + 22 > bottom) {
          newPage();
          drawSectionHead(g, true);
          doc.font('Helvetica').fontSize(8);
        }
        const marginPct = Number(line.marginPercent || 0);
        doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7).text(promo.promoCode, lCols[0], y, { width: lWidths[0], lineBreak: false, ellipsis: true });
        doc.font('Helvetica').fillColor('#64748B').fontSize(6.5).text(promo.title, lCols[0], y + 9, { width: lWidths[0], height: 8, ellipsis: true });
        doc.fontSize(6.5).fillColor('#64748B').text(line.product?.sku || line.productId, lCols[1], y, { width: lWidths[1] });
        doc.fontSize(8).fillColor('#0F172A').font('Helvetica-Bold').text(line.product?.name || '', lCols[1], y + 8, { width: lWidths[1], height: 10, ellipsis: true });
        doc.font('Helvetica').fillColor('#475569').text(line.product?.category || '', lCols[2], y + 4, { width: lWidths[2], height: 10, ellipsis: true });
        doc.fillColor('#64748B').text(money(Number(line.product?.retailPrice || 0)), lCols[3], y + 4, { width: lWidths[3] });
        doc.fillColor('#0F172A').font('Helvetica-Bold').text(money(Number(line.promoPrice || 0)), lCols[4], y + 4, { width: lWidths[4] });
        doc.font('Helvetica').text(`${Number(line.discountPercent || 0).toFixed(1)}%`, lCols[5], y + 4, { width: lWidths[5] });
        doc.fillColor(marginPct < 10 ? '#E11D48' : '#047857').font('Helvetica-Bold').text(`${marginPct.toFixed(1)}%`, lCols[6], y + 4, { width: lWidths[6] });
        doc.fillColor('#0F172A').font('Helvetica').text(Number(line.estimatedVolume || 0).toLocaleString(), lCols[7], y + 4, { width: lWidths[7] });
        doc.fillColor('#B45309').font('Helvetica-Bold').text(money(Number(line.forecastRevenue || 0)), lCols[8], y + 4, { width: lWidths[8] });
        doc.fillColor('#475569').font('Helvetica').text(creatorName(promo), lCols[9], y + 4, { width: lWidths[9], height: 10, ellipsis: true });
        y += 21;
        doc.moveTo(left, y - 3).lineTo(right, y - 3).strokeColor('#F1F5F9').stroke();
      }
      ensure(14);
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8);
      doc.text(`${g.type} subtotal`, lCols[0], y, { width: 250 });
      doc.text(pctTxt(g.marginRatio), lCols[6], y, { width: lWidths[6] });
      doc.text(g.volume.toLocaleString(), lCols[7], y, { width: lWidths[7] });
      doc.text(money(g.revenue), lCols[8], y, { width: lWidths[8] });
      y += 14;
    }
    return y;
  }

  /**
   * Generate a consolidated executive PDF report covering multiple approved promos.
   */
  public async generateBatchPdf(promos: PromoListData[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          layout: 'landscape',
          margin: 30,
        });
        const buffers: Buffer[] = [];
        doc.on('data', (chunk) => buffers.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(buffers)));

        doc.rect(0, 0, doc.page.width, 55).fill('#007D32');
        doc
          .fillColor('#FFFFFF')
          .fontSize(15)
          .font('Helvetica-Bold')
          .text('SPAR PROMO APPROVAL SYSTEM — APPROVED CAMPAIGNS BATCH SUMMARY', 30, 18);
        doc
          .fontSize(9)
          .font('Helvetica')
          .text(
            `Generated: ${new Date().toISOString().slice(0, 10)} | Total Campaigns: ${promos.length}`,
            30,
            37
          );

        // Promotion-type sections first (same grouping as the Approved Promos page)
        let y = this.drawPromotionTypeSections(doc, promos, 72);

        // Then the campaign summary, on its own page
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 30 });
        y = 36;
        doc.fillColor('#0F172A').fontSize(12).font('Helvetica-Bold').text('Campaign summary', 30, y);
        y += 22;
        doc.fillColor('#1E293B').fontSize(9).font('Helvetica-Bold');
        const cols = [30, 125, 310, 410, 505, 580, 645, 725];
        const headers = ['Promo Code', 'Title', 'Department', 'Type', 'Period', 'Lines', 'Volume', 'Forecast Rev'];
        headers.forEach((h, i) => doc.text(h, cols[i], y));
        y += 16;
        doc.moveTo(30, y - 3).lineTo(790, y - 3).strokeColor('#CBD5E1').stroke();

        doc.font('Helvetica').fontSize(8.5);
        for (const p of promos) {
          if (y > 530) {
            doc.addPage({ size: 'A4', layout: 'landscape', margin: 30 });
            y = 40;
          }
          const period = `${new Date(p.startDate).toISOString().slice(0, 10)} to ${new Date(p.endDate).toISOString().slice(0, 10)}`;
          doc.fillColor('#0F172A').text(p.promoCode, cols[0], y, { width: 90 });
          doc.text(p.title, cols[1], y, { width: 180, ellipsis: true });
          doc.text(p.department?.name || p.departmentId, cols[2], y, { width: 95 });
          doc.text(p.promoType, cols[3], y, { width: 90 });
          doc.text(period, cols[4], y, { width: 70 });
          doc.text(String(p.promoLines?.length || 0), cols[5], y, { width: 55 });
          doc.text((p.totalVolume || 0).toLocaleString(), cols[6], y, { width: 70 });
          doc.text(`R${Number(p.totalRevenue || 0).toFixed(2)}`, cols[7], y, { width: 70 });
          y += 18;
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Generate professional PDF report for an approved promotional list.
   */
  public async generatePdf(promo: PromoListData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          layout: 'landscape',
          margins: { top: 30, bottom: 30, left: 30, right: 30 },
          info: {
            Title: `SPAR Promotion Report - ${promo.promoCode}`,
            Author: 'SPAR Promo Approval System',
          },
        });

        const chunks: Buffer[] = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));

        const sparGreen = '#007D32';
        const darkSlate = '#1E293B';
        const grayText = '#64748B';
        const lightBg = '#F8FAFC';

        // Header Background Banner
        doc.rect(30, 25, 782, 45).fill(sparGreen);

        // Header Text
        doc.fillColor('#FFFFFF').fontSize(16).font('Helvetica-Bold').text('SPAR PROMOTION APPROVAL REPORT', 45, 33);
        doc
          .fontSize(9)
          .font('Helvetica')
          .text(`OFFICIAL COMMERCIAL RELEASE • ${promo.promoCode} • STATUS: APPROVED`, 45, 52);

        // Metadata grid
        let y = 80;
        doc.rect(30, y, 782, 55).fill(lightBg).stroke('#E2E8F0');

        doc.fillColor(darkSlate).fontSize(9);
        const dept = promo.department?.name || promo.departmentId;
        const startDate = new Date(promo.startDate).toISOString().split('T')[0];
        const endDate = new Date(promo.endDate).toISOString().split('T')[0];
        const approverName = promo.headApprover
          ? `${promo.headApprover.firstName} ${promo.headApprover.lastName}`
          : promo.approvals?.find((a) => a.action === 'APPROVED')?.reviewer
          ? `${promo.approvals.find((a) => a.action === 'APPROVED')!.reviewer!.firstName} ${
              promo.approvals.find((a) => a.action === 'APPROVED')!.reviewer!.lastName
            }`
          : 'Department Head';

        // Column 1
        doc.font('Helvetica-Bold').text('Campaign Title:', 45, y + 8);
        doc.font('Helvetica').text(promo.title, 130, y + 8);
        doc.font('Helvetica-Bold').text('Department:', 45, y + 23);
        doc.font('Helvetica').text(dept, 130, y + 23);
        doc.font('Helvetica-Bold').text('Promo Type:', 45, y + 38);
        doc.font('Helvetica').text(promo.promoType, 130, y + 38);

        // Column 2
        doc.font('Helvetica-Bold').text('Validity Period:', 320, y + 8);
        doc.font('Helvetica').text(`${startDate} to ${endDate}`, 405, y + 8);
        doc.font('Helvetica-Bold').text('Approved By:', 320, y + 23);
        doc.font('Helvetica').text(approverName, 405, y + 23);
        doc.font('Helvetica-Bold').text('Approval Date:', 320, y + 38);
        doc.font('Helvetica').text(promo.headApprovedAt ? new Date(promo.headApprovedAt).toISOString().split('T')[0] : 'Approved', 405, y + 38);

        // Column 3 - KPI Summary Box
        doc.font('Helvetica-Bold').text('Total Volume:', 590, y + 8);
        doc.font('Helvetica').text(`${(promo.totalVolume || 0).toLocaleString()} units`, 680, y + 8);
        doc.font('Helvetica-Bold').text('Promo Revenue:', 590, y + 23);
        doc.font('Helvetica').text(`R${Number(promo.totalRevenue || 0).toFixed(2)}`, 680, y + 23);
        doc.font('Helvetica-Bold').text('Blended Margin:', 590, y + 38);
        doc.font('Helvetica').text(`${promo.blendedMarginPercent || 0}%`, 680, y + 38);

        // Promo Lines Table
        y = 145;
        doc.rect(30, y, 782, 20).fill(darkSlate);
        doc.fillColor('#FFFFFF').fontSize(8).font('Helvetica-Bold');

        const colX = [35, 60, 120, 280, 340, 400, 460, 520, 580, 640, 710];
        doc.text('#', colX[0], y + 6);
        doc.text('SKU', colX[1], y + 6);
        doc.text('Product Description', colX[2], y + 6);
        doc.text('Barcode', colX[3], y + 6);
        doc.text('Retail', colX[4], y + 6);
        doc.text('Promo Price', colX[5], y + 6);
        doc.text('Disc %', colX[6], y + 6);
        doc.text('Net Cost', colX[7], y + 6);
        doc.text('Est. Vol', colX[8], y + 6);
        doc.text('Fcst Sales', colX[9], y + 6);
        doc.text('Fcst Margin', colX[10], y + 6);

        y += 20;
        doc.font('Helvetica').fontSize(7.5);

        const lines = promo.promoLines || [];
        let lineIdx = 1;

        for (const line of lines) {
          if (y > 520) {
            doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: 30, bottom: 30, left: 30, right: 30 } });
            y = 35;
            // Repeat table header
            doc.rect(30, y, 782, 20).fill(darkSlate);
            doc.fillColor('#FFFFFF').fontSize(8).font('Helvetica-Bold');
            doc.text('#', colX[0], y + 6);
            doc.text('SKU', colX[1], y + 6);
            doc.text('Product Description', colX[2], y + 6);
            doc.text('Barcode', colX[3], y + 6);
            doc.text('Retail', colX[4], y + 6);
            doc.text('Promo Price', colX[5], y + 6);
            doc.text('Disc %', colX[6], y + 6);
            doc.text('Net Cost', colX[7], y + 6);
            doc.text('Est. Vol', colX[8], y + 6);
            doc.text('Fcst Sales', colX[9], y + 6);
            doc.text('Fcst Margin', colX[10], y + 6);
            y += 20;
            doc.font('Helvetica').fontSize(7.5);
          }

          const prod = line.product;
          const normalRetail = prod ? Number(prod.retailPrice) : 0;
          const promoPrice = Number(line.promoPrice) || 0;
          const discPercent = normalRetail > 0 ? (((normalRetail - promoPrice) / normalRetail) * 100).toFixed(1) : '0';
          const netCost = Number(line.netCost) || 0;
          const volume = Number(line.estimatedVolume) || 0;
          const fcstSales = Number(line.forecastRevenue) || 0;
          const fcstMargin = Number(line.forecastMargin) || 0;

          // Row background
          if (lineIdx % 2 === 0) {
            doc.rect(30, y, 782, 16).fill('#F8FAFC');
          }
          doc.rect(30, y, 782, 16).stroke('#E2E8F0');

          doc.fillColor(darkSlate);
          doc.text(String(lineIdx++), colX[0], y + 4);
          doc.text(prod?.sku || line.productId, colX[1], y + 4);
          const pName = (prod?.name || 'Product').substring(0, 32);
          doc.text(pName, colX[2], y + 4);
          doc.text(prod?.barcode || '-', colX[3], y + 4);
          doc.text(`R${normalRetail.toFixed(2)}`, colX[4], y + 4);
          doc.text(`R${promoPrice.toFixed(2)}`, colX[5], y + 4);
          doc.text(`${discPercent}%`, colX[6], y + 4);
          doc.text(`R${netCost.toFixed(2)}`, colX[7], y + 4);
          doc.text(volume.toLocaleString(), colX[8], y + 4);
          doc.text(`R${fcstSales.toFixed(2)}`, colX[9], y + 4);
          doc.text(`R${fcstMargin.toFixed(2)}`, colX[10], y + 4);

          y += 16;
        }

        // Totals Footer Row
        doc.rect(30, y, 782, 18).fill('#E2E8F0').stroke('#CBD5E1');
        doc.fillColor(darkSlate).font('Helvetica-Bold').fontSize(8);
        doc.text('CAMPAIGN TOTALS', colX[2], y + 5);
        doc.text((promo.totalVolume || 0).toLocaleString(), colX[8], y + 5);
        doc.text(`R${Number(promo.totalRevenue || 0).toFixed(2)}`, colX[9], y + 5);
        doc.text(`R${Number(promo.totalMargin || 0).toFixed(2)}`, colX[10], y + 5);

        // Footer Note
        y += 30;
        doc
          .fillColor(grayText)
          .fontSize(7.5)
          .font('Helvetica-Oblique')
          .text(
            'SPAR Commercial & Marketing Operations • Final Approved Promotion Record • Confidential & Proprietary',
            30,
            550,
            { align: 'center', width: 782 }
          );

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Fill the official SPAR "Special Promo - MB, TG - Sep 2026.xlsx" workbook template
   * with promotional lines matching the exact 51-column layout and Excel formulas.
   * Also writes the populated workbook back to disk.
   */
  public async fillSpecialPromoExcel(promoData: any): Promise<Buffer> {
    const candidateTemplates = [
      path.resolve(process.cwd(), 'Special Promo - MB, TG - Sep 2026.template.xlsx'),
      path.resolve(process.cwd(), '..', 'Special Promo - MB, TG - Sep 2026.template.xlsx'),
      'e:/SPAR promo/Special Promo - MB, TG - Sep 2026.template.xlsx',
      path.resolve(process.cwd(), 'Special Promo - MB, TG - Sep 2026.xlsx'),
      path.resolve(process.cwd(), '..', 'Special Promo - MB, TG - Sep 2026.xlsx'),
      'e:/SPAR promo/Special Promo - MB, TG - Sep 2026.xlsx',
    ];

    let templatePath = candidateTemplates.find((p) => fs.existsSync(p));
    if (!templatePath) {
      throw new Error('Special Promo Excel template file could not be found.');
    }

    const candidateTargets = [
      'e:/SPAR promo/Special Promo - MB, TG - Sep 2026.xlsx',
      path.resolve(process.cwd(), 'Special Promo - MB, TG - Sep 2026.xlsx'),
      path.resolve(process.cwd(), '..', 'Special Promo - MB, TG - Sep 2026.xlsx'),
    ];
    let targetPath = candidateTargets[0];

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(templatePath);
    const sheet = workbook.getWorksheet('PROMO DETAILS') || workbook.worksheets[0];
    rebuildDuplicateHighlights(sheet);

    const rawLines = promoData.lines || promoData.promoLines || [];

    const MASTER_LOOKUP: Record<string, any> = {
      '100245': { pos: 'P-88231', barcode: '4791002450017', desc: 'Fresh Milk 1L', dept: 'Fresh', subDept: 'Dairy', pClass: 'Chilled', segment: 'Milk', nmrp: 450, margin: 0.18, pack: 12 },
      '100391': { pos: 'P-88412', barcode: '4791003910014', desc: 'Red Onions 1kg', dept: 'Fresh', subDept: 'Vegetables', pClass: 'Produce', segment: 'Onions', nmrp: 380, margin: 0.15, pack: 20 },
      '100517': { pos: 'P-88790', barcode: '4791005170019', desc: 'Chicken Breast 500g', dept: 'Fresh', subDept: 'Meat', pClass: 'Chilled', segment: 'Poultry', nmrp: 920, margin: 0.14, pack: 10 },
      '100688': { pos: 'P-88955', barcode: '4791006880016', desc: 'Bananas (Ambul) 1kg', dept: 'Fresh', subDept: 'Fruits', pClass: 'Produce', segment: 'Bananas', nmrp: 290, margin: 0.16, pack: 15 },
      '100742': { pos: 'P-89102', barcode: '4791007420013', desc: 'Free-range Eggs x10', dept: 'Fresh', subDept: 'Dairy', pClass: 'Chilled', segment: 'Eggs', nmrp: 640, margin: 0.12, pack: 8 },
      '3000432': { pos: 'P-99120', barcode: '4791009912003', desc: 'Campion Super Basmati Rice 5kg', dept: 'Food', subDept: 'Grains & Rice', pClass: 'Dry Food', segment: 'Basmati', nmrp: 2450, margin: 0.22, pack: 4 },
    };

    let startRow = 14;
    for (let idx = 0; idx < rawLines.length; idx++) {
      const line = rawLines[idx];
      const R = startRow + idx;
      const row = sheet.getRow(R);

      const prod = line.product || {};
      // Real DC code from Product Master (blank when the product has none), never the product code.
      const dcCode = String(line.dc || line.dcCode || prod.dcCode || '').trim();
      // Sample fallback data, keyed by product code so a real DC code can't pick up a sample product.
      const masterInfo = MASTER_LOOKUP[String(prod.sku || '')] || {};

      const food = line.food || masterInfo.dept || prod.department?.name || 'Fresh';
      const pType = String(line.promo || line.promoType || promoData.promoType || 'SPECIAL PROMO').toUpperCase();
      const fromDate = line.from || line.fromDate || promoData.startDate || '2026-10-01';
      const toDate = line.to || line.toDate || promoData.endDate || '2026-10-30';
      const days = line.days || Math.max(1, Math.ceil((new Date(toDate).getTime() - new Date(fromDate).getTime()) / (1000 * 3600 * 24)) + 1);

      const dept = line.dept || masterInfo.dept || 'Fresh';
      const subDept = line.subDept || masterInfo.subDept || 'General';
      const pClass = line.pClass || masterInfo.pClass || 'Standard';
      const segment = line.segment || masterInfo.segment || 'General';
      const posCode = line.pos || line.posCode || masterInfo.pos || 'P-00000';
      const barcode = line.barcode || prod.barcode || masterInfo.barcode || '';
      const desc = line.desc || prod.name || masterInfo.desc || 'Promo Product';
      const status = 'ACTIVE';

      const nmrp = Number(line.nmrp || prod.retailPrice || masterInfo.nmrp || 400);
      const normalMargin = Number(line.normalMargin || line.baseMargin || masterInfo.margin || 0.15);
      const supDisc = (Number(line.supDisc ?? line.supplierDisc ?? 5)) / 100;
      const sparDisc = (Number(line.sparDisc ?? line.sparDiscount ?? 5)) / 100;

      // Mathematical formulas matching Excel
      const finalCost = nmrp - (nmrp * (normalMargin + supDisc));
      const rawSellingPrice = nmrp - (nmrp * (sparDisc + supDisc));
      const roundedSellingPrice = Math.round(rawSellingPrice / 10) * 10;
      const roundingMargin = rawSellingPrice > 0 ? (rawSellingPrice - roundedSellingPrice) / rawSellingPrice : 0;
      const finalMargin = roundedSellingPrice > 0 ? (roundedSellingPrice - finalCost) / roundedSellingPrice : 0;
      const savingAmount = nmrp - roundedSellingPrice;
      const savingPercent = nmrp > 0 ? savingAmount / nmrp : 0;

      const avg3Months = Number(line.avg3Months ?? line.avg3MonthsQty ?? 350);
      const avgPromoQty = Number(((avg3Months / 30) * days).toFixed(2));
      const avgPromoValue = Number((avgPromoQty * nmrp).toFixed(2));
      const sparContribBase = Number((avgPromoQty * (nmrp * sparDisc)).toFixed(2));
      const incSales = (normalMargin - sparDisc) > 0
        ? Number((sparContribBase / (nmrp * (normalMargin - sparDisc))).toFixed(2))
        : 0;

      const tabloid = String(line.tabloid || line.tabloidFeature || 'None');
      let salesIncPct = 0.15;
      if (pType.includes('WEHD')) salesIncPct = 0.50;
      else if (pType.includes('REWARDS')) salesIncPct = 0.80;
      else if (tabloid.toUpperCase().includes('FRONT')) salesIncPct = 0.25;
      else if (tabloid.toUpperCase().includes('INSIDER')) salesIncPct = 0.20;

      const incSales5 = Number((avgPromoQty * 0.05).toFixed(2));
      const forecastedQty = Math.ceil(avgPromoQty + (avgPromoQty * salesIncPct) + incSales5);
      const forecastedValue = Number((forecastedQty * nmrp).toFixed(2));
      const totalSavings = Number((forecastedQty * savingAmount).toFixed(2));
      const supplierContrib = Number((forecastedQty * nmrp * supDisc).toFixed(2));
      const sparContrib = Number((totalSavings - supplierContrib).toFixed(2));

      const outlet = line.outlet || line.outlets || 'All outlets';
      const comment = line.comment || line.notes || '';
      const supplierName = line.supplierName || 'SPAR Retail Distributors';

      // 51 Columns Mapping
      row.getCell(1).value = food;
      row.getCell(2).value = pType;
      row.getCell(3).value = new Date(fromDate);
      row.getCell(4).value = new Date(toDate);
      row.getCell(5).value = { formula: `D${R}-C${R}+1`, result: days };
      row.getCell(6).value = dept;
      row.getCell(7).value = subDept;
      row.getCell(8).value = pClass;
      row.getCell(9).value = segment;
      row.getCell(10).value = dcCode;
      row.getCell(11).value = posCode;
      row.getCell(12).value = barcode;
      row.getCell(13).value = desc;
      row.getCell(14).value = status;
      row.getCell(15).value = nmrp;
      row.getCell(16).value = normalMargin;
      row.getCell(17).value = supDisc;
      row.getCell(18).value = sparDisc;
      row.getCell(19).value = { formula: `O${R}-(O${R}*(P${R}+Q${R}))`, result: finalCost };
      row.getCell(20).value = { formula: `O${R}-(O${R}*(R${R}+Q${R}))`, result: rawSellingPrice };
      row.getCell(21).value = { formula: `MROUND(T${R},10)`, result: roundedSellingPrice };
      row.getCell(22).value = { formula: `(T${R}-U${R})/T${R}`, result: roundingMargin };
      row.getCell(23).value = { formula: `(U${R}-S${R})/U${R}`, result: finalMargin };
      row.getCell(24).value = { formula: `O${R}-U${R}`, result: savingAmount };
      row.getCell(25).value = { formula: `X${R}/O${R}`, result: savingPercent };
      row.getCell(26).value = supplierName;
      row.getCell(27).value = comment;
      row.getCell(28).value = idx + 1;
      row.getCell(29).value = avg3Months;
      row.getCell(30).value = forecastedQty;
      row.getCell(31).value = tabloid;
      row.getCell(32).value = Number(line.previousMonth ?? line.previousMonthQty ?? 340);
      row.getCell(33).value = Number(line.lastYear ?? line.lastYearQty ?? 310);
      row.getCell(34).value = avg3Months;
      row.getCell(35).value = Number(line.salesNet ?? 11434);
      row.getCell(36).value = 725;
      row.getCell(37).value = 2;
      row.getCell(38).value = 2;
      row.getCell(39).value = idx + 1;
      row.getCell(40).value = { formula: `AH${R}/30*E${R}`, result: avgPromoQty };
      row.getCell(41).value = { formula: `AN${R}*O${R}`, result: avgPromoValue };
      row.getCell(42).value = { formula: `AN${R}*(O${R}*R${R})`, result: sparContribBase };
      row.getCell(43).value = { formula: `IF((P${R}-R${R})>0, AP${R}/(O${R}*(P${R}-R${R})), 0)`, result: incSales };
      row.getCell(44).value = { formula: `IF(B${R}="WEHD",0.5,(IF(B${R}="REWARDS",0.8,(IF(AE${R}="FRONT",0.25,(IF(AE${R}="INSIDER",0.2,0.15))))))`, result: salesIncPct };
      row.getCell(45).value = { formula: `AN${R}*0.05`, result: incSales5 };
      row.getCell(46).value = { formula: `CEILING(SUM(AN${R},(AN${R}*AR${R}),AS${R}),1)`, result: forecastedQty };
      row.getCell(47).value = { formula: `AT${R}*O${R}`, result: forecastedValue };
      row.getCell(48).value = { formula: `AT${R}*X${R}`, result: totalSavings };
      row.getCell(49).value = { formula: `AT${R}*O${R}*Q${R}`, result: supplierContrib };
      row.getCell(50).value = { formula: `AV${R}-AW${R}`, result: sparContrib };
      row.getCell(51).value = outlet;

      row.commit();
    }

    // Write back to disk
    try {
      await workbook.xlsx.writeFile(targetPath);
      console.log(`[ExportService] Successfully filled and persisted "${targetPath}" with ${rawLines.length} promo lines.`);
    } catch (saveErr) {
      console.warn(`[ExportService] Warning: Could not write file directly to disk at "${targetPath}":`, saveErr);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

}

export const exportService = new ExportService();
