import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/layout/PageHeader.js';
import { Button } from '../components/common/Button.js';
import { loadPromotionTypes, linePromoTypeStyle } from '../utils/linePromoTypes.js';
import { createPromoTypeApi, fetchAllPromoTypes, updatePromoTypeApi } from '../services/promoService.js';
import { PromoTypeOption } from '../types/index.js';
import { AlertCircle, CheckCircle2, Plus, Search } from 'lucide-react';

/** Master Data: add and manage the promotion types Staff pick per line on Promo Entry. */
export const PromotionTypes: React.FC = () => {
  const [types, setTypes] = useState<PromoTypeOption[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const reload = useCallback(async () => {
    setTypes(await fetchAllPromoTypes(true, 'line'));
    await loadPromotionTypes(true); // Promo Entry and Head Review use the same list
  }, []);

  useEffect(() => {
    fetchAllPromoTypes(true, 'line')
      .then(setTypes)
      .catch((err) => setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not load promotion types.' }))
      .finally(() => setIsLoading(false));
  }, []);

  const activeCount = types.filter((t) => t.active !== false).length;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return types.filter((t) => !q || t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q));
  }, [types, search]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFeedback({ type: 'error', text: 'Enter the promotion type name.' });
      return;
    }
    setSaving(true);
    try {
      const created = await createPromoTypeApi({ name, description, scope: 'line' });
      setName('');
      setDescription('');
      await reload();
      setFeedback({ type: 'success', text: `Added "${created.name}". Staff can now pick it on Promo Entry.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not add the promotion type.' });
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (t: PromoTypeOption) => {
    try {
      await updatePromoTypeApi(t.code, { active: t.active === false });
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not update the promotion type.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promotion Types"
        description="Add the promotion types Commercial Staff choose for each line on Promo Entry. They also appear in Head review and the exports."
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Promotion Types' }]}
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

      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h3 className="text-base font-black text-slate-900">Add a promotion type</h3>
          <p className="text-xs text-slate-500">The name is what staff see and what is saved on the promo line.</p>
        </div>
        <form onSubmit={handleAdd} className="p-5 flex flex-wrap items-end gap-3 bg-slate-50/50">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Weekend Special"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#007D32]"
            />
          </div>
          <div className="flex-[2] min-w-[260px]">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Description (optional)</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this promotion type is for"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#007D32]"
            />
          </div>
          <Button type="submit" variant="primary" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />} isLoading={saving}>
            Add type
          </Button>
        </form>
      </section>

      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900">
              Promotion types ({types.length}) <span className="text-xs font-semibold text-slate-400 ml-1">{activeCount} active</span>
            </h3>
            <p className="text-xs text-slate-500">Disabled types are hidden from new promos; older promo lines keep them.</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search types..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#007D32]"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading promotion types...</div>
        ) : shown.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No promotion types found.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {shown.map((t) => (
              <div key={t.code} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md border font-bold ${linePromoTypeStyle(t.name)} ${
                      t.active === false ? 'opacity-50' : ''
                    }`}
                  >
                    {t.name}
                  </span>
                  {t.description && <p className="text-slate-500 mt-1">{t.description}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => toggle(t)}
                  className={`px-3 py-1 rounded-lg border text-[11px] font-bold cursor-pointer shrink-0 ${
                    t.active !== false
                      ? 'bg-emerald-50 text-[#007D32] border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  {t.active !== false ? 'Active' : 'Disabled'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
