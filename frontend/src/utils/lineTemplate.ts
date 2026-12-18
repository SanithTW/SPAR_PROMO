import { PromoLine, PromoList } from '../types/index.js';
import { IR_KNOWN_OUTLETS, ALL_IR_OUTLETS, normalizeOutletName } from '../components/common/OutletMultiSelect.js';

/** Which template a promo line was prepared for on Promo Entry. */
export type LineTemplate = 'corporate' | 'ir';

export const TEMPLATE_LABEL: Record<LineTemplate, string> = { corporate: 'Corporate', ir: 'IR' };

export const TEMPLATE_STYLE: Record<LineTemplate, string> = {
  corporate: 'bg-sky-50 text-sky-800 border-sky-200',
  ir: 'bg-violet-50 text-violet-800 border-violet-200',
};

const irSet = () => new Set<string>([...IR_KNOWN_OUTLETS, normalizeOutletName(ALL_IR_OUTLETS)]);

/**
 * IR when the line has IR sizes (T1/T2/T3) or runs in independent retailers; otherwise Corporate.
 * Worked out from the saved outlets, so lines entered before this was shown are classified too.
 */
export function lineTemplate(line: Pick<PromoLine, 'outlets' | 'sizes' | 'notes'>): LineTemplate {
  if ((line.sizes || '').trim()) return 'ir';
  const saved = line.outlets || /Outlets:\s*(.+?)(?:,\s*Feature:|$)/.exec(line.notes || '')?.[1] || '';
  const IR_SET = irSet();
  const hasIr = saved
    .split(',')
    .map(normalizeOutletName)
    .some((o) => IR_SET.has(o));
  return hasIr ? 'ir' : 'corporate';
}

/** The templates used by a promo's lines (a list can mix both), Corporate first. */
export function promoTemplates(promo: Pick<PromoList, 'promoLines'>): LineTemplate[] {
  const found = new Set((promo.promoLines || []).map(lineTemplate));
  return (['corporate', 'ir'] as const).filter((t) => found.has(t));
}
