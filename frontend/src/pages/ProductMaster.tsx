import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../components/layout/PageHeader.js';
import { Button } from '../components/common/Button.js';
import {
  fetchProductMaster,
  fetchProductMasterDepartments,
  ProductMasterItem,
} from '../services/promoService.js';
import { formatZar } from '../utils/formatters.js';
import { AlertCircle, ChevronLeft, ChevronRight, Cloud, Search } from 'lucide-react';

const PAGE_SIZES = [50, 100, 200];

/** Master Data: the product master read from the Fabric warehouse (ProductHierarchy). */
export const ProductMaster: React.FC = () => {
  const [items, setItems] = useState<ProductMasterItem[]>([]);
  const [total, setTotal] = useState(0);
  const [departments, setDepartments] = useState<Array<{ code: string; name: string; products: number }>>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [pageSize, setPageSize] = useState(100);
  const [page, setPage] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchProductMasterDepartments()
      .then(setDepartments)
      .catch(() => setDepartments([]));
  }, []);

  // Wait for a pause in typing before searching the warehouse
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(0);
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchProductMaster({ search, department, limit: pageSize, offset: page * pageSize });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setItems([]);
      setTotal(0);
      setError(err instanceof Error ? err.message : 'Could not load the product master.');
    } finally {
      setIsLoading(false);
    }
  }, [search, department, pageSize, page]);

  useEffect(() => {
    load();
  }, [load]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  const allProducts = departments.reduce((n, d) => n + Number(d.products || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Master"
        description="Every product in the SPAR product master, read live from the Microsoft Fabric warehouse."
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Product Master' }]}
      />

      <div className="bg-white rounded-3xl border border-slate-200/90 p-4 sm:p-5 shadow-xl shadow-slate-900/[0.04] flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by product code or description..."
            className="w-full text-xs pl-9 pr-3 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007D32]/15 focus:border-[#007D32] text-slate-800 transition"
          />
        </div>
        <select
          value={department}
          onChange={(e) => {
            setDepartment(e.target.value);
            setPage(0);
          }}
          className="w-full lg:w-64 text-xs font-semibold py-2.5 px-3 bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#007D32] text-slate-700"
        >
          <option value="">All Departments{allProducts ? ` (${allProducts.toLocaleString()})` : ''}</option>
          {departments.map((d) => (
            <option key={d.code} value={d.code}>
              {d.name} ({Number(d.products).toLocaleString()})
            </option>
          ))}
        </select>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#007D32] whitespace-nowrap">
          <Cloud className="w-3.5 h-3.5" />
          {total.toLocaleString()} product{total === 1 ? '' : 's'}
        </span>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-[#E31B23] via-sky-500 to-[#007D32]" />
        {error ? (
          <div className="p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">{error}</p>
            <Button variant="outline" size="sm" onClick={load}>
              Retry
            </Button>
          </div>
        ) : (
          <div className={`overflow-x-auto ${isLoading ? 'opacity-60' : ''} transition-opacity`}>
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  {['Code', 'Description', 'Department', 'Sub Department', 'Class', 'Segment', 'Buyer', 'Supplier', 'Cost', 'Credit days'].map(
                    (h) => (
                      <th key={h} className={`px-4 py-3 font-bold ${h === 'Cost' || h === 'Credit days' ? 'text-right' : ''}`}>
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((p) => (
                  <tr key={p.productCode} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-800">{p.productCode}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 max-w-xs truncate" title={p.productDesc}>
                      {p.productDesc}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{p.department || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.subDepartment || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.productClass || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.segment || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.buyer || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-[14rem] truncate" title={p.supplierName || ''}>
                      {p.supplierName || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{p.productCost != null ? formatZar(p.productCost) : '—'}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{p.supplierCreditPeriod ?? '—'}</td>
                  </tr>
                ))}
                {!isLoading && items.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                      No products match your search.
                    </td>
                  </tr>
                )}
                {isLoading && items.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                      Loading the product master from Fabric...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>
            {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
          </span>
          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
              className="px-2 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n} per page
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
              disabled={page === 0 || isLoading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Prev
            </Button>
            <span className="font-semibold">
              Page {page + 1} / {pageCount.toLocaleString()}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page + 1 >= pageCount || isLoading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight className="w-3.5 h-3.5 inline" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
