import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../components/layout/PageHeader.js';
import { MetricCard } from '../components/common/MetricCard.js';
import { Product } from '../types/index.js';
import {
  fetchCatalogProducts,
  fetchFabricStatus,
  fetchFabricTables,
  fetchMasterDataSummary,
  MasterDataSummary,
  toggleProductStatus,
} from '../services/promoService.js';
import { formatZar } from '../utils/formatters.js';
import {
  Database,
  Package,
  Tag,
  Layers,
  CheckCircle2,
  Search,
  AlertCircle,
  Cloud,
} from 'lucide-react';

export const MasterData: React.FC = () => {

  const [summary, setSummary] = useState<MasterDataSummary | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [fabricTables, setFabricTables] = useState<Array<{ schema: string; name: string; type: string }>>([]);
  const [fabricStatus, setFabricStatus] = useState<string>('checking');

  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sum, prods, fStatus] = await Promise.all([
        fetchMasterDataSummary(),
        fetchCatalogProducts(search.trim() || undefined, true),
        fetchFabricStatus().catch(() => ({ status: 'not_configured' })),
      ]);
      setSummary(sum);
      setProducts(prods);
      setFabricStatus(fStatus.status);
      if (fStatus.status === 'connected') {
        const tables = await fetchFabricTables().catch(() => []);
        setFabricTables(tables);
      } else {
        setFabricTables([]);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Master Data catalog.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Master Data & SKU Catalog"
        description="Live catalog management for SKUs, base pricing, promotional mechanisms, and external ERP/Fabric feeds."
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Master Data' }]}
      />

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#007D32]" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#E31B23]" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="underline text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          title="Active SKU Catalog"
          value={summary ? summary.activeProducts.toLocaleString() : '—'}
          subtitle={summary ? `${summary.totalProducts} total items in catalog` : 'Loading catalog...'}
          icon={<Package className="w-5 h-5" />}
          color="green"
        />
        <MetricCard
          title="Promotional Mechanisms"
          value={summary ? summary.promoTypeCount : '—'}
          subtitle="Active campaign promo types"
          icon={<Tag className="w-5 h-5" />}
          color="blue"
        />
        <MetricCard
          title="Retail Categories"
          value={summary ? summary.categoryCount : '—'}
          subtitle="Distinct product categories"
          icon={<Layers className="w-5 h-5" />}
          color="slate"
        />
      </div>

      {/* Integrations & Fabric Status */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-[#E31B23] via-amber-500 to-[#007D32]" />
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold uppercase tracking-wider">
              <Database className="w-3.5 h-3.5" />
              External Integrations Telemetry
            </div>
            <h3 className="text-lg font-black text-slate-900 tracking-tight">
              Product Master, POS Sales &amp; Microsoft Fabric
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Live integration health across SPAR&apos;s Product Master API, Sales API, and Microsoft Fabric SQL endpoint.
              {fabricTables.length > 0 && ` (${fabricTables.length} Fabric warehouse tables visible.)`}
            </p>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              { label: 'Product Master', status: summary?.integrations.productMaster || 'checking' },
              { label: 'POS Sales API', status: summary?.integrations.sales || 'checking' },
              { label: 'Microsoft Fabric', status: fabricStatus },
            ].map((item) => {
              const ok = item.status === 'connected' || item.status === 'online';
              return (
                <div
                  key={item.label}
                  className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-1.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Cloud className="w-3.5 h-3.5 text-[#007D32]" />
                    <span>{item.label}</span>
                  </div>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${
                      ok
                        ? 'bg-emerald-50 border-emerald-200 text-[#007D32]'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Catalog SKUs Table */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900">Master Product Catalog ({products.length})</h3>
            <p className="text-xs text-slate-500">Manage SKUs, base cost, normal retail price, and active status.</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, DC code, name, category..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#007D32]"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading catalog...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 border-b border-slate-200/80 text-slate-500 text-[11px] font-bold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">SKU / DC Code</th>
                  <th className="py-3 px-4">Product Name</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Base Cost</th>
                  <th className="py-3 px-4 text-right">Normal Retail</th>
                  <th className="py-3 px-4 text-right">VAT</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-emerald-50/30 transition">
                    <td className="py-3 px-4 font-mono">
                      <span className="font-bold text-slate-900 block">{p.sku}</span>
                      {p.dcCode && <span className="text-[10px] text-slate-500">DC: {p.dcCode}</span>}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{p.name}</td>
                    <td className="py-3 px-4 text-slate-600">{p.category}</td>
                    <td className="py-3 px-4 text-right font-mono">{formatZar(Number(p.baseCost))}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatZar(Number(p.retailPrice))}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{Number(p.vatRate)}%</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          p.isActive
                            ? 'bg-emerald-50 text-[#007D32] border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleProductStatus(p.id, !p.isActive);
                          await loadAll();
                        }}
                        className="text-xs font-bold text-[#007D32] hover:underline cursor-pointer"
                      >
                        {p.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

    </div>
  );
};
