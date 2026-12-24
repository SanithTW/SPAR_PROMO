import { useEffect, useState } from 'react';
import { PromoLine } from '../types/index.js';
import { fetchAllPromoTypes } from '../services/promoService.js';

/** Promotion types Staff pick per line on Promo Entry, in the same order as that dropdown. */
export const LINE_PROMO_TYPES: string[] = [
  'Special Promo',
  'Monthly (1st cycle)',
  'Monthly (2nd cycle)',
  'Rewards',
  'WEHD',
  'Stock Clearance',
  'Celeste',
];

/** Every type ever added (even switched off), so older lines keep their colour and order. */
const KNOWN_TYPES: string[] = [...LINE_PROMO_TYPES];

/** Types limited to one template; a type not listed here is offered on both. */
const TYPE_APPLIES = new Map<string, 'corporate' | 'ir'>();

/** The promotion types to offer on a Corporate or an IR promo. */
export function lineTypesFor(kind: 'corporate' | 'ir'): string[] {
  return LINE_PROMO_TYPES.filter((t) => {
    const only = TYPE_APPLIES.get(t);
    return !only || only === kind;
  });
}

/**
 * The promotion types come from Master Data (Promotion Types page). The array above is updated in place
 * once they load, so code that reads it sees the new list; components call usePromotionTypes() to re-render.
 */
const listeners = new Set<() => void>();
let loadPromise: Promise<void> | null = null;

/** Fetch the list (once, or again after Master Data changes it). A failure keeps the built-in list. */
export function loadPromotionTypes(force = false): Promise<void> {
  if (!loadPromise || force) {
    loadPromise = fetchAllPromoTypes(true, 'line')
      .then((rows) => {
        if (rows.length === 0) return;
        LINE_PROMO_TYPES.splice(0, LINE_PROMO_TYPES.length, ...rows.filter((r) => r.active !== false).map((r) => r.name));
        KNOWN_TYPES.splice(0, KNOWN_TYPES.length, ...rows.map((r) => r.name));
        TYPE_APPLIES.clear();
        rows.forEach((r) => {
          if (r.appliesTo === 'corporate' || r.appliesTo === 'ir') TYPE_APPLIES.set(r.name, r.appliesTo);
        });
        listeners.forEach((l) => l());
      })
      .catch(() => {
        loadPromise = null;
      });
  }
  return loadPromise;
}

/** Loads the promotion types and re-renders the component whenever they change. */
export function usePromotionTypes(): void {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const l = () => setVersion((v) => v + 1);
    listeners.add(l);
    loadPromotionTypes();
    return () => {
      listeners.delete(l);
    };
  }, []);
}

export const NO_LINE_PROMO_TYPE = 'No promotion type';

const TYPE_STYLES = [
  'bg-emerald-50 text-emerald-800 border-emerald-200',
  'bg-sky-50 text-sky-800 border-sky-200',
  'bg-indigo-50 text-indigo-800 border-indigo-200',
  'bg-amber-50 text-amber-800 border-amber-200',
  'bg-rose-50 text-rose-800 border-rose-200',
  'bg-orange-50 text-orange-800 border-orange-200',
  'bg-violet-50 text-violet-800 border-violet-200',
];
const OTHER_STYLE = 'bg-slate-100 text-slate-700 border-slate-200';

/** The promotion type Staff chose for a line (saved in `mechanic`). */
export function linePromoType(line: Pick<PromoLine, 'mechanic' | 'promo'>): string {
  return (line.mechanic || line.promo || '').trim() || NO_LINE_PROMO_TYPE;
}

/** Tailwind classes for a promotion-type badge. */
export function linePromoTypeStyle(type: string): string {
  const i = KNOWN_TYPES.indexOf(type);
  return i >= 0 ? TYPE_STYLES[i % TYPE_STYLES.length] : OTHER_STYLE;
}

/** Dropdown order first, then any other types A–Z, "No promotion type" last. */
export function compareLinePromoTypes(a: string, b: string): number {
  const rank = (t: string) => {
    if (t === NO_LINE_PROMO_TYPE) return 1000;
    const i = KNOWN_TYPES.indexOf(t);
    return i >= 0 ? i : 500;
  };
  return rank(a) - rank(b) || a.localeCompare(b);
}
