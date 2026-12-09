import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

/** SPAR outlets a promo line can be limited to. */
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
];

export const ALL_OUTLETS = 'All outlets';

/** "WATTALA, KANDY" -> ['WATTALA', 'KANDY'], in SPAR_OUTLETS order; "All outlets" (or nothing) -> []. */
export function parseOutlets(value: string | null | undefined): string[] {
  const picked = new Set(
    String(value || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
  return SPAR_OUTLETS.filter((o) => picked.has(o));
}

/** Selected outlets as the saved text; none selected (or every one) means "All outlets". */
export function formatOutlets(selected: string[]): string {
  if (selected.length === 0 || selected.length === SPAR_OUTLETS.length) return ALL_OUTLETS;
  return SPAR_OUTLETS.filter((o) => selected.includes(o)).join(', ');
}

interface OutletMultiSelectProps {
  /** Saved text: "All outlets" or a comma-separated list such as "WATTALA, KANDY". */
  value: string;
  onChange: (value: string) => void;
}

/** Dropdown with a checkbox per outlet. Ticking none (or "All outlets") means the line runs everywhere. */
export const OutletMultiSelect: React.FC<OutletMultiSelectProps> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The list is rendered on <body> (the form cards clip overflow), placed under the button.
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const selected = parseOutlets(value);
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
    onChange(formatOutlets(selected.includes(outlet) ? selected.filter((o) => o !== outlet) : [...selected, outlet]));

  const summary = isAll
    ? 'All outlets (Default)'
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
        title={isAll ? ALL_OUTLETS : selected.join(', ')}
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
          <OutletOption label="All outlets (Default)" checked={isAll} onToggle={() => onChange(ALL_OUTLETS)} />
          <div className="my-1 border-t border-slate-100" />
          {SPAR_OUTLETS.map((outlet) => (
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
              <button type="button" onClick={() => onChange(ALL_OUTLETS)} className="text-emerald-700 font-semibold hover:underline">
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
