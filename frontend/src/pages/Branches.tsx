import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/layout/PageHeader.js';
import { Button } from '../components/common/Button.js';
import { TemplateBadge } from '../components/common/TemplateBadge.js';
import { loadOutlets } from '../components/common/OutletMultiSelect.js';
import { createOutletApi, deleteOutletApi, fetchOutlets, OutletRecord, updateOutletApi } from '../services/promoService.js';
import { AlertCircle, CheckCircle2, Plus, Search, Trash2 } from 'lucide-react';

type Kind = 'corporate' | 'ir';

const KIND_TEXT: Record<Kind, { tab: string; singular: string; placeholder: string; blurb: string }> = {
  corporate: {
    tab: 'Corporate',
    singular: 'Corporate (SPAR) branch',
    placeholder: 'e.g. RAGAMA',
    blurb: 'SPAR-owned outlets. They appear in the Corporate template and in Promo Entry when Corporate is selected.',
  },
  ir: {
    tab: 'IR',
    singular: 'IR (independent retailer)',
    placeholder: 'e.g. NEW SUPER - GALLE',
    blurb: 'Independent retailers. They appear in the IR template, with their size in the T1 / T2 / T3 columns.',
  },
};

const SIZE_OPTIONS = [
  { value: '', label: 'Not set' },
  { value: 'T1', label: 'T1 · Big' },
  { value: 'T2', label: 'T2 · Medium' },
  { value: 'T3', label: 'T3 · Small' },
];

/** Master Data: add and manage the Corporate branches and IR retailers promo lines can run in. */
export const Branches: React.FC = () => {
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [kind, setKind] = useState<Kind>('corporate');
  const [name, setName] = useState('');
  const [tier, setTier] = useState('');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const reload = useCallback(async () => {
    setOutlets(await fetchOutlets(true));
    await loadOutlets(true); // Promo Entry and the badges use the same list
  }, []);

  useEffect(() => {
    fetchOutlets(true)
      .then(setOutlets)
      .catch((err) => setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not load branches.' }))
      .finally(() => setIsLoading(false));
  }, []);

  const count = (k: Kind, activeOnly = false) => outlets.filter((o) => o.kind === k && (!activeOnly || o.active)).length;

  const shown = useMemo(() => {
    const q = search.trim().toUpperCase();
    return outlets.filter((o) => o.kind === kind && (!q || o.name.includes(q)));
  }, [outlets, kind, search]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFeedback({ type: 'error', text: 'Enter the branch name.' });
      return;
    }
    setSaving(true);
    try {
      const created = await createOutletApi({ name, kind, tier: kind === 'ir' ? tier : null });
      setName('');
      setTier('');
      await reload();
      setFeedback({ type: 'success', text: `Added ${created.name} to ${KIND_TEXT[kind].tab}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not add the branch.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (id: string, data: { tier?: string | null; active?: boolean }) => {
    try {
      await updateOutletApi(id, data);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not update the branch.' });
    }
  };

  const handleDelete = async (o: OutletRecord) => {
    if (!window.confirm(`Delete the branch "${o.name}"?\n\nOlder promo lines keep the name. To just hide it from new promos, use Disable instead.`)) return;
    try {
      await deleteOutletApi(o.id);
      await reload();
      setFeedback({ type: 'success', text: `Deleted "${o.name}".` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not delete the branch.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        description="Add Corporate branches and IR retailers. Commercial Staff pick from these on Promo Entry, and they fill the Corporate and IR templates."
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Branches' }]}
      />

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {feedback.text}
          </span>
          <button onClick={() => setFeedback(null)} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {(['corporate', 'ir'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`text-left rounded-3xl border p-5 shadow-xl shadow-slate-900/[0.04] transition cursor-pointer ${
              kind === k ? 'bg-white border-[#007D32] ring-2 ring-[#007D32]/15' : 'bg-white border-slate-200/90 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <TemplateBadge template={k} />
              <span className="text-[11px] font-semibold text-slate-400">{count(k)} total</span>
            </div>
            <p className="mt-3 text-3xl font-black text-slate-900">{count(k, true)}</p>
            <p className="text-xs font-semibold text-slate-600">active {k === 'ir' ? 'IR retailers' : 'Corporate branches'}</p>
          </button>
        ))}
      </div>

      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h3 className="text-base font-black text-slate-900">Add {KIND_TEXT[kind].singular}</h3>
          <p className="text-xs text-slate-500">{KIND_TEXT[kind].blurb}</p>
        </div>
        <form onSubmit={handleAdd} className="p-5 flex flex-wrap items-end gap-3 bg-slate-50/50">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-bold">
            {(['corporate', 'ir'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setTier('');
                }}
                className={`px-3 py-2 rounded-[10px] whitespace-nowrap transition cursor-pointer ${
                  kind === k ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {KIND_TEXT[k].tab}
              </button>
            ))}
          </div>
          <div className="flex-1 min-w-[220px]">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Branch name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={KIND_TEXT[kind].placeholder}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#007D32]"
            />
          </div>
          {kind === 'ir' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Size</label>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value)}
                className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#007D32]"
              >
                {SIZE_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button type="submit" variant="primary" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />} isLoading={saving}>
            Add {KIND_TEXT[kind].tab === 'IR' ? 'IR' : 'Branch'}
          </Button>
        </form>
      </section>

      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900">
              {KIND_TEXT[kind].tab} branches ({count(kind)})
            </h3>
            <p className="text-xs text-slate-500">Disabled branches are hidden from new promos; older promos keep them.</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search branches..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#007D32]"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading branches...</div>
        ) : shown.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No branches found.</div>
        ) : (
          <div className="max-h-[32rem] overflow-y-auto divide-y divide-slate-100">
            {shown.map((o) => (
              <div key={o.id} className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs">
                <span className={`font-semibold truncate ${o.active ? 'text-slate-900' : 'text-slate-400 line-through'}`}>
                  {o.name}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {o.kind === 'ir' && (
                    <select
                      value={o.tier || ''}
                      onChange={(e) => handleUpdate(o.id, { tier: e.target.value })}
                      className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none"
                      title="IR size (T1 big, T2 medium, T3 small)"
                    >
                      <option value="">No size</option>
                      <option value="T1">T1 · Big</option>
                      <option value="T2">T2 · Medium</option>
                      <option value="T3">T3 · Small</option>
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => handleUpdate(o.id, { active: !o.active })}
                    className={`px-3 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      o.active
                        ? 'bg-emerald-50 text-[#007D32] border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {o.active ? 'Active' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(o)}
                    title="Delete this branch"
                    aria-label={`Delete ${o.name}`}
                    className="p-1.5 rounded-lg border border-rose-200 text-rose-600 bg-rose-50 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
