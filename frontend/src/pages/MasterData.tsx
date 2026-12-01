import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/layout/PageHeader.js';
import { Button } from '../components/common/Button.js';
import { Modal } from '../components/common/Modal.js';
import { Input } from '../components/common/Input.js';
import { MetricCard } from '../components/common/MetricCard.js';
import { Product, PromoTypeOption } from '../types/index.js';
import {
  createCatalogProduct,
  createPromoTypeApi,
  fetchAllPromoTypes,
  fetchCatalogProducts,
  fetchDepartments,
  fetchFabricStatus,
  fetchFabricTables,
  fetchMasterDataSummary,
  MasterDataSummary,
  syncProductMasterCatalog,
  toggleProductStatus,
  updatePromoTypeApi,
} from '../services/promoService.js';
import { formatZar } from '../utils/formatters.js';
import {
  Database,
  Package,
  Tag,
  Layers,
  ArrowRight,
  CheckCircle2,
  List as ListIcon,
  Plus,
  RefreshCw,
  Search,
  AlertCircle,
  Cloud,
} from 'lucide-react';

export const MasterData: React.FC = () => {
  const navigate = useNavigate();

  const [summary, setSummary] = useState<MasterDataSummary | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [promoTypes, setPromoTypes] = useState<PromoTypeOption[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [fabricTables, setFabricTables] = useState<Array<{ schema: string; name: string; type: string }>>([]);
  const [fabricStatus, setFabricStatus] = useState<string>('checking');

  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add Product Modal
  const [addSkuOpen, setAddSkuOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [dcCode, setDcCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [baseCost, setBaseCost] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [vatRate, setVatRate] = useState('15');
  const [savingSku, setSavingSku] = useState(false);

  // Add Promo Type Modal
  const [addTypeOpen, setAddTypeOpen] = useState(false);
  const [typeCode, setTypeCode] = useState('');
  const [typeName, setTypeName] = useState('');
  const [typeDesc, setTypeDesc] = useState('');
  const [savingType, setSavingType] = useState(false);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sum, prods, ptypes, depts, fStatus] = await Promise.all([
        fetchMasterDataSummary(),
        fetchCatalogProducts(search.trim() || undefined, true),
        fetchAllPromoTypes(true),
        fetchDepartments(),
        fetchFabricStatus().catch(() => ({ status: 'not_configured' })),
      ]);
      setSummary(sum);
      setProducts(prods);
      setPromoTypes(ptypes);
      setDepartments(depts);
      if (depts.length > 0 && !departmentId) {
        setDepartmentId(depts[0].id);
      }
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
  }, [search, departmentId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSyncProductMaster = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      const res = await syncProductMasterCatalog(50);
      setFeedback({
        type: 'success',
        text: `Synced ${res.syncedCount} SKU(s) from Product Master API.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Product Master API sync unavailable.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCreateSku = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSku(true);
    setFeedback(null);
    try {
      await createCatalogProduct({
        sku,
        dcCode: dcCode || undefined,
        barcode: barcode || undefined,
        name,
        category,
        departmentId,
        baseCost: Number(baseCost),
        retailPrice: Number(retailPrice),
        vatRate: Number(vatRate || 15),
      });
      setAddSkuOpen(false);
      setSku('');
      setDcCode('');
      setBarcode('');
      setName('');
      setCategory('');
      setBaseCost('');
      setRetailPrice('');
      setFeedback({ type: 'success', text: 'New SKU added to Master Catalog.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not add SKU.' });
    } finally {
      setSavingSku(false);
    }
  };

  const handleCreatePromoType = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingType(true);
    setFeedback(null);
    try {
      await createPromoTypeApi({ code: typeCode, name: typeName, description: typeDesc });
      setAddTypeOpen(false);
      setTypeCode('');
      setTypeName('');
      setTypeDesc('');
      setFeedback({ type: 'success', text: 'Promotional mechanism created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not create promo type.' });
    } finally {
      setSavingType(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Master Data & SKU Catalog"
        description="Live catalog management for SKUs, base pricing, promotional mechanisms, and external ERP/Fabric feeds."
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Master Data' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />}
              isLoading={isSyncing}
              onClick={handleSyncProductMaster}
            >
              Sync Product Master
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setAddSkuOpen(true)}
            >
              Add SKU
            </Button>
            <button
              onClick={() => navigate('/list')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 transition cursor-pointer"
            >
              <ListIcon className="w-3.5 h-3.5" />
              <span>Approved Lines</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        }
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

      {/* Promotional Mechanisms Table */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900">Promotional Mechanisms ({promoTypes.length})</h3>
            <p className="text-xs text-slate-500">Campaign types available to Commercial Staff when creating promo lists.</p>
          </div>
          <Button variant="outline" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />} onClick={() => setAddTypeOpen(true)}>
            Add Mechanism
          </Button>
        </div>
        <div className="divide-y divide-slate-100">
          {promoTypes.map((pt) => (
            <div key={pt.code} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
              <div>
                <p className="font-bold text-slate-900">
                  {pt.name} <span className="font-mono text-[11px] text-slate-500 ml-1.5">({pt.code})</span>
                </p>
                <p className="text-slate-500 mt-0.5">{pt.description}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await updatePromoTypeApi(pt.code, { active: pt.active === false });
                  await loadAll();
                }}
                className={`px-3 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  pt.active !== false
                    ? 'bg-emerald-50 text-[#007D32] border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {pt.active !== false ? 'Active' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Add SKU Modal */}
      <Modal isOpen={addSkuOpen} onClose={() => setAddSkuOpen(false)} title="Add Product SKU">
        <form onSubmit={handleCreateSku} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Product Code / SKU *" value={sku} onChange={(e) => setSku(e.target.value)} required />
            <Input label="DC Code" value={dcCode} onChange={(e) => setDcCode(e.target.value)} />
          </div>
          <Input label="Product Description *" value={name} onChange={(e) => setName(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Category *" value={category} onChange={(e) => setCategory(e.target.value)} required />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department *</label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white py-2 px-3 text-sm"
                required
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label="Base Cost *" type="number" step="0.01" value={baseCost} onChange={(e) => setBaseCost(e.target.value)} required />
            <Input label="Normal Retail *" type="number" step="0.01" value={retailPrice} onChange={(e) => setRetailPrice(e.target.value)} required />
            <Input label="VAT %" type="number" step="0.1" value={vatRate} onChange={(e) => setVatRate(e.target.value)} />
          </div>
          <Input label="Barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAddSkuOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={savingSku}>
              Save SKU
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Promo Type Modal */}
      <Modal isOpen={addTypeOpen} onClose={() => setAddTypeOpen(false)} title="Add Promotional Mechanism">
        <form onSubmit={handleCreatePromoType} className="space-y-4">
          <Input label="Code (e.g. WEEKEND_SPECIAL) *" value={typeCode} onChange={(e) => setTypeCode(e.target.value)} required />
          <Input label="Display Name *" value={typeName} onChange={(e) => setTypeName(e.target.value)} required />
          <Input label="Description" value={typeDesc} onChange={(e) => setTypeDesc(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAddTypeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={savingType}>
              Save Mechanism
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
