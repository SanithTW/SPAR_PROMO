import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { fetchOutlets, OutletRecord } from '../../services/promoService.js';

/** SPAR outlets a promo line can be limited to. Replaced by the Master Data list once it loads (see useOutlets). */
export const SPAR_OUTLETS: string[] = [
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
];

export const ALL_OUTLETS = 'All outlets';
export const ALL_IR_OUTLETS = 'All IR outlets';

/** Upper-case, single spaces, " - " around dashes, "(CONTRACT)" without inner spaces. */
export const normalizeOutletName = (name: string): string =>
  name
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*-\s*/g, ' - ')
    .trim();

/** Independent retailers (IR template locations). Mirrors backend/src/config/outlets.ts. */
export const IR_OUTLETS: string[] = [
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
 * NOT FILLED IN YET: no size list has been provided. Mirrors backend/src/config/outlets.ts.
 * Example: 'NIRMAL SUPER': 'T1'.
 */
export const IR_OUTLET_TIER: Record<string, 'T1' | 'T2' | 'T3'> = {};

/** Every IR ever added (even switched off), so older promo lines still count as IR. */
export const IR_KNOWN_OUTLETS: string[] = [...IR_OUTLETS];

/**
 * Outlet lists from Master Data. The arrays above are updated in place, so existing code that reads
 * them sees the new lists; components call useOutlets() to re-render when they arrive or change.
 */
type OutletListener = () => void;
const listeners = new Set<OutletListener>();
let loadPromise: Promise<void> | null = null;

function applyOutlets(rows: OutletRecord[]) {
  const named = rows.map((r) => ({ ...r, name: normalizeOutletName(r.name) }));
  const active = named.filter((r) => r.active !== false);
  SPAR_OUTLETS.splice(0, SPAR_OUTLETS.length, ...active.filter((r) => r.kind === 'corporate').map((r) => r.name));
  IR_OUTLETS.splice(0, IR_OUTLETS.length, ...active.filter((r) => r.kind === 'ir').map((r) => r.name));
  IR_KNOWN_OUTLETS.splice(0, IR_KNOWN_OUTLETS.length, ...named.filter((r) => r.kind === 'ir').map((r) => r.name));
  for (const k of Object.keys(IR_OUTLET_TIER)) delete IR_OUTLET_TIER[k];
  for (const r of active) if (r.kind === 'ir' && r.tier) IR_OUTLET_TIER[r.name] = r.tier;
  listeners.forEach((l) => l());
}

/** Fetch the outlet lists (once, or again after Master Data changes them). A failure keeps the built-in lists. */
export function loadOutlets(force = false): Promise<void> {
  if (!loadPromise || force) {
    loadPromise = fetchOutlets(true)
      .then(applyOutlets)
      .catch(() => {
        loadPromise = null;
      });
  }
  return loadPromise;
}

/** Loads the outlets and re-renders the component whenever they change. */
export function useOutlets(): void {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const l = () => setVersion((v) => v + 1);
    listeners.add(l);
    loadOutlets();
    return () => {
      listeners.delete(l);
    };
  }, []);
}

/** "WATTALA, KANDY" -> ['WATTALA', 'KANDY'], in list order; "All outlets" (or nothing) -> []. */
export function parseOutlets(value: string | null | undefined, list: readonly string[] = SPAR_OUTLETS): string[] {
  const picked = new Set(
    String(value || '')
      .split(',')
      .map(normalizeOutletName)
      .filter(Boolean)
  );
  return list.filter((o) => picked.has(o));
}

/** Selected outlets as the saved text; none selected (or every one) means "All outlets" / "All IR outlets". */
export function formatOutlets(
  selected: string[],
  list: readonly string[] = SPAR_OUTLETS,
  allLabel: string = ALL_OUTLETS
): string {
  if (selected.length === 0 || selected.length === list.length) return allLabel;
  return list.filter((o) => selected.includes(o)).join(', ');
}

interface OutletMultiSelectProps {
  /** Saved text: "All outlets" or a comma-separated list such as "WATTALA, KANDY". */
  value: string;
  onChange: (value: string) => void;
  /** Outlets to choose from (default: the SPAR outlets). */
  outlets?: readonly string[];
  /** Saved text meaning every outlet in the list (default: "All outlets"). */
  allLabel?: string;
}

/** Dropdown with a checkbox per outlet. Ticking none (or "All outlets") means the line runs everywhere. */
export const OutletMultiSelect: React.FC<OutletMultiSelectProps> = ({
  value,
  onChange,
  outlets = SPAR_OUTLETS,
  allLabel = ALL_OUTLETS,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The list is rendered on <body> (the form cards clip overflow), placed under the button.
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const selected = parseOutlets(value, outlets);
  const isAll = selected.length === 0;

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = rootRef.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const maxHeight = Math.min(320, Math.max(below, above));
      const top = below >= Math.min(320, above) ? r.bottom + 4 : r.top - 4 - maxHeight;
      setPos({ top, left: r.left, width: Math.max(r.width, 208), maxHeight });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!rootRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (outlet: string) =>
    onChange(
      formatOutlets(
        selected.includes(outlet) ? selected.filter((o) => o !== outlet) : [...selected, outlet],
        outlets,
        allLabel
      )
    );

  const summary = isAll
    ? `${allLabel} (Default)`
    : selected.length <= 2
      ? selected.join(', ')
      : `${selected.length} outlets selected`;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={isAll ? allLabel : selected.join(', ')}
        className="w-full flex items-center justify-between gap-2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 text-left focus:outline-none focus:ring-1 focus:ring-emerald-600"
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && pos && createPortal(
        <div
          ref={listRef}
          role="listbox"
          aria-multiselectable="true"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}
          className="z-50 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-xs"
        >
          <OutletOption label={`${allLabel} (Default)`} checked={isAll} onToggle={() => onChange(allLabel)} />
          <div className="my-1 border-t border-slate-100" />
          {outlets.map((outlet) => (
            <OutletOption
              key={outlet}
              label={outlet}
              checked={selected.includes(outlet)}
              onToggle={() => toggle(outlet)}
            />
          ))}
          {!isAll && (
            <div className="px-3 pt-1.5 pb-1 mt-1 border-t border-slate-100 flex justify-between text-[11px]">
              <span className="text-slate-500">{selected.length} selected</span>
              <button type="button" onClick={() => onChange(allLabel)} className="text-emerald-700 font-semibold hover:underline">
                Clear
              </button>
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
};

const OutletOption: React.FC<{ label: string; checked: boolean; onToggle: () => void }> = ({ label, checked, onToggle }) => (
  <button
    type="button"
    role="option"
    aria-selected={checked}
    onClick={onToggle}
    className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-emerald-50"
  >
    <span
      className={`w-3.5 h-3.5 shrink-0 rounded border flex items-center justify-center ${
        checked ? 'bg-spar-green border-spar-green text-white' : 'border-slate-300 bg-white'
      }`}
    >
      {checked && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
    </span>
    <span className={checked ? 'font-semibold text-slate-900' : 'text-slate-700'}>{label}</span>
  </button>
);
