/** SPAR outlets a promo line can be limited to (same list and order as the Promo Entry dropdown). */
export const SPAR_OUTLETS = [
  'WATTALA',
  'THALAWATHUGODA',
  'KELANIYA',
  'KANDY',
  'GAMPAHA',
  'KALUBOWILA',
  'NEGOMBO',
  'KURUNEGALA',
  'GALLE',
  'PEPILIYANA',
  'SEEDUWA',
  'UNIONPLACE',
  'MALABE',
] as const;

export type OutletTier = 'T1' | 'T2' | 'T3';

/** "All outlets" for the SPAR outlets, "All IR outlets" for the independent retailers. */
export const ALL_OUTLETS_LABEL = 'ALL OUTLETS';
export const ALL_IR_OUTLETS_LABEL = 'ALL IR OUTLETS';

/** Upper-case, single spaces, " - " around dashes, "(CONTRACT)" without inner spaces. */
export const normalizeOutletName = (name: string): string =>
  name
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*-\s*/g, ' - ')
    .trim();

/** Independent retailers (IR template locations). Same list as the frontend Promo Entry IR outlets. */
export const IR_OUTLETS: readonly string[] = [
  'NIRMAL SUPER',
  'DK SUPER',
  'ANANDA SUPER',
  'D AND J SUPER',
  'PAHAN SUPER',
  'WIJAYA SUPER',
  'D & S SUPER',
  'WICKRAMA SUPER',
  'LIYANAGE SUPER',
  'RUPIKA SUPER',
  'NIMAL SUPER / HYPERMART',
  'SHAKUNI SUPER',
  'PRIMART FOODS',
  'SSA SUPER',
  'MAHARAJA  - WELLAWATTA',
  'LEENA SUPER ',
  'KUMARA SUPER ',
  'RAHEEM SUPER  ( CONTRACT )',
  'GAMAGE SUPER ',
  'KUMARAGE SUPER   ( CONTRACT ) ',
  'MAHARAJA - KOTAHENA ',
  'RANASINGHE SUPER ',
  'CHANDRA SUPER  - GODAKAWELA',
  'CHANDRA SUPER  - GANEGAMA',
  'GAMAGE SUPER  - UDUGAMA ',
  'RTS SUPER  - AMBALANGODA',
  'NEBULA SUPER  - ALUTHGAMA',
  'PTI SUPER   -  KESBAWA ',
  'WIN WILL SUPER  - WATHUREGAMA ',
  'SK SUPER  - RADAWANA ',
  'DAYARATHNA SUPER  - POLGASOVITA',
  'CHETHANA SUPER - ELPITYA ',
  'GAMAGE SUPER  - NAGODA ',
  'CHANDRA SUPER - PELMADULLA ',
  'CHANDRA SUPER  - PILIYANDALA',
].map(normalizeOutletName);

/**
 * Size of each IR for the IR template's T1/T2/T3 (big / medium / small), keyed by the names above.
 * NOT FILLED IN YET: no size list has been provided, so the T1/T2/T3 columns stay blank.
 * Example: 'NIRMAL SUPER': 'T1'.
 */
export const IR_OUTLET_TIER: Record<string, OutletTier> = {};

/**
 * IR line = it has T1/T2/T3 sizes, or it runs in independent retailers ("All IR outlets" or any IR name).
 * Everything else is a Corporate line. `irNames` is the set of every IR name (normalised), active or not.
 * Same rule as the web pages (frontend utils/lineTemplate.ts).
 */
export function isIrLine(
  line: { outlets?: string | null; sizes?: string | null; notes?: string | null },
  irNames: ReadonlySet<string>
): boolean {
  if ((line.sizes || '').trim()) return true;
  const saved = line.outlets || /Outlets:\s*(.+?)(?:,\s*Feature:|$)/.exec(line.notes || '')?.[1] || '';
  return saved
    .split(',')
    .map(normalizeOutletName)
    .some((o) => o === ALL_IR_OUTLETS_LABEL || irNames.has(o));
}
