import { apiRequest, apiDownload } from './api.js';
import { PromoList, PromoStatus, AuditLogItem, Product, PromoTypeOption, PromoLine } from '../types/index.js';

export interface ProductSalesSummary {
  productCode: string;
  productDesc: string;
  totalTransactions: number;
  totalQuantitySold: number;
  totalSalesValue: number;
  averageSellingPrice: number;
  previousMonthQty?: number;
  lastYearQty?: number;
  avg3MonthsQty?: number;
  salesNet?: number;
  periods?: {
    previousMonth: string; // 'YYYY-MM' — latest month with recorded sales
    lastYear: string;
    avg3Months: string[];
    firstSaleDate: string;
    lastSaleDate: string;
  };
  monthlyQty?: Record<string, number>;
  recentSalesLines: Array<{
    invoiceNumber: string;
    invoiceDate: string;
    locationDesc: string;
    qty: number;
    sellingPrice: number;
    amount: number;
  }>;
}

export async function fetchPromos(status?: PromoStatus, departmentId?: string): Promise<PromoList[]> {
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  if (departmentId) params.append('departmentId', departmentId);

  const query = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<PromoList[]>(`/promo-lists${query}`);
}

export async function fetchPromoById(id: string): Promise<PromoList> {
  return apiRequest<PromoList>(`/promo-lists/${id}`);
}

export async function fetchHeadReviewList(filters?: { status?: string; search?: string }): Promise<PromoList[]> {
  const params = new URLSearchParams();
  if (filters?.status) params.append('status', filters.status);
  if (filters?.search) params.append('search', filters.search);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<PromoList[]>(`/head-review${query}`);
}

export async function fetchHeadReviewById(id: string): Promise<PromoList> {
  return apiRequest<PromoList>(`/head-review/${id}`);
}

export interface ApprovedPromoFilterParams {
  search?: string;
  departmentId?: string;
  promoType?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedApprovedPromos {
  items: PromoList[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function fetchApprovedPromos(
  params?: ApprovedPromoFilterParams
): Promise<PaginatedApprovedPromos> {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.departmentId) query.append('departmentId', params.departmentId);
  if (params?.promoType) query.append('promoType', params.promoType);
  if (params?.startDate) query.append('startDate', params.startDate);
  if (params?.endDate) query.append('endDate', params.endDate);
  if (params?.page) query.append('page', params.page.toString());
  if (params?.pageSize) query.append('pageSize', params.pageSize.toString());

  const q = query.toString() ? `?${query.toString()}` : '';
  return apiRequest<PaginatedApprovedPromos>(`/approved-promos${q}`);
}

export async function fetchApprovedPromoById(id: string): Promise<PromoList> {
  return apiRequest<PromoList>(`/approved-promos/${id}`);
}

export async function fetchPromoTypes(scope?: 'line'): Promise<PromoTypeOption[]> {
  return apiRequest<PromoTypeOption[]>(`/promo-types${scope ? `?scope=${scope}` : ''}`);
}

export async function searchProducts(query: string, departmentId?: string): Promise<Product[]> {
  const params = new URLSearchParams();
  if (query) params.append('q', query);
  if (departmentId) params.append('departmentId', departmentId);

  return apiRequest<Product[]>(`/products/search?${params.toString()}`);
}

/** Sales source: 'warehouse' = WH Sales (shops, Corporate promos); 'ir' = IR Central Sale (sales to independent retailers). */
export type SalesSource = 'warehouse' | 'ir';

export async function fetchProductSales(code: string, source: SalesSource = 'warehouse'): Promise<ProductSalesSummary | null> {
  const query = source === 'ir' ? '?source=ir' : '';
  return apiRequest<ProductSalesSummary | null>(`/sales/product/${encodeURIComponent(code)}${query}`);
}

export async function createPromo(data: {
  title: string;
  promoType?: string;
  startDate: string;
  endDate: string;
  notes?: string | null;
  departmentId?: string;
  lines?: Partial<PromoLine>[];
}): Promise<PromoList> {
  return apiRequest<PromoList>('/promo-lists', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePromo(
  id: string,
  data: {
    title?: string;
    promoType?: string;
    startDate?: string;
    endDate?: string;
    notes?: string | null;
    lines?: Partial<PromoLine>[];
  }
): Promise<PromoList> {
  return apiRequest<PromoList>(`/promo-lists/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function submitPromoToHead(id: string): Promise<PromoList> {
  return apiRequest<PromoList>(`/promo-lists/${id}/submit`, {
    method: 'POST',
  });
}

export async function deletePromo(id: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/promo-lists/${id}`, {
    method: 'DELETE',
  });
}

export async function headApprovePromo(id: string, comments?: string): Promise<PromoList> {
  return apiRequest<PromoList>(`/approvals/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ comments }),
  });
}

export async function headRejectPromo(
  id: string,
  comments: string,
  lineComments?: Record<string, string>
): Promise<PromoList> {
  return apiRequest<PromoList>(`/approvals/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ comments, lineComments }),
  });
}

/**
 * Head approves only the selected lines. Unselected lines are returned to staff as a new
 * REJECTED_BY_HEAD list (`returnedPromo`), each carrying its line comment.
 */
export async function headApprovePromoLines(
  id: string,
  approvedLineIds: string[],
  lineComments: Record<string, string>,
  comments?: string
): Promise<PromoList & { returnedPromo: PromoList | null }> {
  return apiRequest<PromoList & { returnedPromo: PromoList | null }>(`/approvals/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ approvedLineIds, lineComments, comments }),
  });
}

export interface TypeReviewDecision {
  promoId: string;
  approvedLineIds: string[];
  lineComments?: Record<string, string>;
}

export interface TypeReviewResult {
  promoId: string;
  sourcePromoCode: string;
  reviewedPromoCode: string;
  approvedCount: number;
  returnedCount: number;
  stillWaitingCount: number;
  approvedPromo: PromoList | null;
  returnedPromo: PromoList | null;
}

/**
 * Head reviews the lines of one promotion type across promo lists. Ticked lines are approved,
 * unticked lines of that type are returned to Staff; lines of other types stay waiting.
 */
export async function headReviewByType(
  type: string,
  decisions: TypeReviewDecision[],
  comments?: string
): Promise<TypeReviewResult[]> {
  return apiRequest<TypeReviewResult[]>('/head-review/by-type/review', {
    method: 'POST',
    body: JSON.stringify({ type, decisions, comments }),
  });
}

export async function exportPromoExcel(id: string, fallbackFilename = 'promo_export.xlsx'): Promise<void> {
  return apiDownload(`/approved-promos/${id}/export/excel`, fallbackFilename);
}

export async function exportSpecialPromoExcel(id: string, fallbackFilename = 'Special_Promo.xlsx'): Promise<void> {
  return apiDownload(`/promos/${id}/export/special-excel`, fallbackFilename);
}

export async function fillSpecialPromoExcelDirect(
  payload: {
    lines: any[];
    promoType?: string;
    fromDate?: string;
    toDate?: string;
    title?: string;
  },
  fallbackFilename = 'Special_Promo_Sep_2026.xlsx'
): Promise<void> {
  return apiDownload(`/promos/fill-special-excel`, fallbackFilename, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function exportPromoPdf(id: string, fallbackFilename = 'promo_report.pdf'): Promise<void> {
  return apiDownload(`/approved-promos/${id}/export/pdf`, fallbackFilename);
}

export async function exportBatchApprovedPromos(
  params: ApprovedPromoFilterParams = {},
  format: 'excel' | 'pdf' | 'corporate' | 'ir' = 'excel'
): Promise<void> {
  const query = new URLSearchParams();
  if (params.search) query.append('search', params.search);
  if (params.departmentId) query.append('departmentId', params.departmentId);
  if (params.promoType) query.append('promoType', params.promoType);
  if (params.startDate) query.append('startDate', params.startDate);
  if (params.endDate) query.append('endDate', params.endDate);
  query.append('format', format);
  const ext = format === 'pdf' ? 'pdf' : 'xlsx';
  const name = format === 'corporate' || format === 'ir' ? `promo_${format}_template` : 'approved_promos_batch';
  return apiDownload(
    `/approved-promos/export/batch?${query.toString()}`,
    `${name}_${new Date().toISOString().slice(0, 10)}.${ext}`
  );
}

export interface ApprovedLineApiRow {
  line: PromoLine;
  promo: PromoList;
}

export interface PaginatedApprovedLines {
  items: ApprovedLineApiRow[];
  total: number;
  promoCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function fetchApprovedPromoLines(
  params: ApprovedPromoFilterParams = {}
): Promise<PaginatedApprovedLines> {
  const query = new URLSearchParams();
  if (params.search) query.append('search', params.search);
  if (params.departmentId) query.append('departmentId', params.departmentId);
  if (params.promoType) query.append('promoType', params.promoType);
  if (params.startDate) query.append('startDate', params.startDate);
  if (params.endDate) query.append('endDate', params.endDate);
  if (params.page) query.append('page', String(params.page));
  if (params.pageSize) query.append('pageSize', String(params.pageSize));
  const q = query.toString() ? `?${query.toString()}` : '';
  return apiRequest<PaginatedApprovedLines>(`/approved-promos/lines${q}`);
}

export interface MasterDataSummary {
  totalProducts: number;
  activeProducts: number;
  promoTypeCount: number;
  categoryCount: number;
  categories: string[];
  departmentCounts: Array<{ id: string; code: string; name: string; productCount: number }>;
  integrations: {
    productMaster: string;
    sales: string;
    fabric: string;
  };
}

export async function fetchMasterDataSummary(): Promise<MasterDataSummary> {
  return apiRequest<MasterDataSummary>('/products/summary');
}

export async function fetchCatalogProducts(search?: string, includeInactive = true): Promise<Product[]> {
  const query = new URLSearchParams();
  if (search) query.append('search', search);
  if (includeInactive) query.append('includeInactive', 'true');
  const q = query.toString() ? `?${query.toString()}` : '';
  return apiRequest<Product[]>(`/products${q}`);
}

export async function createCatalogProduct(data: {
  sku: string;
  dcCode?: string;
  barcode?: string;
  name: string;
  category: string;
  departmentId: string;
  baseCost: number;
  retailPrice: number;
  vatRate?: number;
  uom?: string;
}): Promise<Product> {
  return apiRequest<Product>('/products', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function toggleProductStatus(id: string, isActive: boolean): Promise<Product> {
  return apiRequest<Product>(`/products/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export async function syncProductMasterCatalog(limit = 50): Promise<{ syncedCount: number; totalAvailable: number }> {
  return apiRequest<{ syncedCount: number; totalAvailable: number }>('/products/sync', {
    method: 'POST',
    body: JSON.stringify({ limit }),
  });
}

export async function fetchAllPromoTypes(includeInactive = true, scope?: 'line'): Promise<PromoTypeOption[]> {
  const params = [includeInactive ? 'includeInactive=true' : '', scope ? `scope=${scope}` : ''].filter(Boolean).join('&');
  return apiRequest<PromoTypeOption[]>(`/promo-types${params ? `?${params}` : ''}`);
}

export async function createPromoTypeApi(data: {
  code?: string;
  name: string;
  description: string;
  scope?: 'line';
  appliesTo?: 'both' | 'corporate' | 'ir';
}): Promise<PromoTypeOption> {
  return apiRequest<PromoTypeOption>('/promo-types', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePromoTypeApi(
  code: string,
  data: { name?: string; description?: string; active?: boolean; appliesTo?: 'both' | 'corporate' | 'ir' }
): Promise<PromoTypeOption> {
  return apiRequest<PromoTypeOption>(`/promo-types/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deletePromoTypeApi(code: string): Promise<{ code: string; name: string; linesUsing: number }> {
  return apiRequest<{ code: string; name: string; linesUsing: number }>(`/promo-types/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
}

export interface ProductMasterItem {
  productCode: string;
  productDesc: string;
  department: string | null;
  subDepartment: string | null;
  productClass: string | null;
  segment: string | null;
  buyer: string | null;
  manager: string | null;
  deliveryType: string | null;
  productCost: number | null;
  supplierCode: string | null;
  supplierName: string | null;
  supplierCreditPeriod: number | null;
}

export interface ProductMasterPage {
  total: number;
  limit: number;
  offset: number;
  items: ProductMasterItem[];
}

/** The product master from the Fabric warehouse (ProductHierarchy), one page at a time. */
export async function fetchProductMaster(params: {
  search?: string;
  department?: string;
  limit: number;
  offset: number;
}): Promise<ProductMasterPage> {
  const q = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
  if (params.search?.trim()) q.set('search', params.search.trim());
  if (params.department) q.set('department', params.department);
  return apiRequest<ProductMasterPage>(`/products/master?${q.toString()}`);
}

export async function fetchProductMasterDepartments(): Promise<Array<{ code: string; name: string; products: number }>> {
  return apiRequest('/products/master/departments');
}

export interface OutletRecord {
  id: string;
  name: string;
  kind: 'corporate' | 'ir';
  tier?: 'T1' | 'T2' | 'T3' | null;
  active: boolean;
}

/** Branches kept by Master Data: SPAR outlets (corporate) and independent retailers (ir). */
export async function fetchOutlets(includeInactive = false): Promise<OutletRecord[]> {
  return apiRequest<OutletRecord[]>(`/outlets${includeInactive ? '?includeInactive=true' : ''}`);
}

export async function createOutletApi(data: {
  name: string;
  kind: 'corporate' | 'ir';
  tier?: string | null;
}): Promise<OutletRecord> {
  return apiRequest<OutletRecord>('/outlets', { method: 'POST', body: JSON.stringify(data) });
}

export async function updateOutletApi(
  id: string,
  data: { tier?: string | null; active?: boolean }
): Promise<OutletRecord> {
  return apiRequest<OutletRecord>(`/outlets/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteOutletApi(id: string): Promise<{ id: string; name: string; kind: 'corporate' | 'ir' }> {
  return apiRequest(`/outlets/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchFabricStatus(): Promise<{ status: string; missing?: string[]; error?: string }> {
  return apiRequest('/fabric/status');
}

export async function fetchFabricTables(): Promise<Array<{ schema: string; name: string; type: string }>> {
  return apiRequest('/fabric/tables');
}

export async function fetchAuditLogs(limit = 100): Promise<AuditLogItem[]> {
  return apiRequest<AuditLogItem[]>(`/audit?limit=${limit}`);
}

export async function fetchDepartments(): Promise<{ id: string; name: string }[]> {
  return apiRequest<{ id: string; name: string }[]>('/departments');
}
