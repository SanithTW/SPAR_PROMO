import { fabricClient } from './fabric.client.js';

const TABLE = 'dbo.ProductHierarchy';
const MAX_LIMIT = 1000;

export interface FabricProductFilter {
  search?: string; // matches PLU code or description
  productCodes?: string[];
  department?: string; // code or name
  subDepartment?: string;
  productClass?: string;
  segment?: string;
  supplier?: string; // code or name
  buyer?: string;
  limit?: number;
  offset?: number;
}

export interface FabricProduct {
  productCode: string;
  productDesc: string;
  departmentCode: string | null;
  department: string | null;
  subDepartmentCode: string | null;
  subDepartment: string | null;
  productClassCode: string | null;
  productClass: string | null;
  segmentCode: string | null;
  segment: string | null;
  managerCode: string | null;
  manager: string | null;
  plannerCode: string | null;
  planner: string | null;
  buyerCode: string | null;
  buyer: string | null;
  deliveryTypeCode: string | null;
  deliveryType: string | null;
  productCost: number | null;
  supplierCode: string | null;
  supplierName: string | null;
  supplierCreditPeriod: number | null;
}

const escapeLike = (s: string) => s.replace(/[\\%_\[]/g, (c) => `\\${c}`);

export async function listFabricProducts(f: FabricProductFilter) {
  const limit = Math.min(Math.max(f.limit ?? 100, 1), MAX_LIMIT);
  const offset = Math.max(f.offset ?? 0, 0);
  const params: Record<string, string | number> = { limit, offset };
  const where: string[] = [];

  if (f.search?.trim()) {
    params.search = `%${escapeLike(f.search.trim())}%`;
    where.push(`(PLU_CODE LIKE @search ESCAPE '\\' OR UPPER(PLU_DESC) LIKE UPPER(@search) ESCAPE '\\')`);
  }
  const codes = Array.from(new Set((f.productCodes ?? []).map((c) => c.trim()).filter(Boolean))).slice(0, 200);
  if (codes.length) {
    where.push(`PLU_CODE IN (${codes.map((c, i) => ((params[`pc${i}`] = c.padStart(8, '0')), `@pc${i}`)).join(', ')})`);
  }
  const eqCodeOrName = (value: string | undefined, name: string, codeCol: string, descCol: string) => {
    if (!value?.trim()) return;
    params[name] = value.trim();
    where.push(`(${codeCol} = @${name} OR UPPER(${descCol}) = UPPER(@${name}))`);
  };
  eqCodeOrName(f.department, 'dept', 'DepartmentCode', 'Department');
  eqCodeOrName(f.subDepartment, 'sub', 'SubDepartmentCode', 'SubDepartment');
  eqCodeOrName(f.productClass, 'cls', 'ProductClassCode', 'ProductClass');
  eqCodeOrName(f.segment, 'seg', 'SegmentCode', 'Segment');
  eqCodeOrName(f.supplier, 'sup', 'SupplierCode', 'SupplierName');
  eqCodeOrName(f.buyer, 'buy', 'BuyerCode', 'Buyer');

  const rows = await fabricClient.query<Record<string, any>>(
    'product master (ProductHierarchy)',
    `SELECT PLU_CODE, PLU_DESC, DepartmentCode, Department, SubDepartmentCode, SubDepartment,
            ProductClassCode, ProductClass, SegmentCode, Segment, ManagerCode, Manager,
            PlannerCode, Planner, BuyerCode, Buyer, DeliveryTypeCode, DeliveryType,
            ProductCost, SupplierCode, SupplierName, SupCreditPeriod,
            COUNT(*) OVER() AS totalRows
       FROM ${TABLE}
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY PLU_CODE
     OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    params
  );

  const s = (v: unknown) => (v === null || v === undefined ? null : String(v).trim());
  const items: FabricProduct[] = rows.map((r) => ({
    productCode: String(r.PLU_CODE),
    productDesc: s(r.PLU_DESC) ?? '',
    departmentCode: s(r.DepartmentCode),
    department: s(r.Department),
    subDepartmentCode: s(r.SubDepartmentCode),
    subDepartment: s(r.SubDepartment),
    productClassCode: s(r.ProductClassCode),
    productClass: s(r.ProductClass),
    segmentCode: s(r.SegmentCode),
    segment: s(r.Segment),
    managerCode: s(r.ManagerCode),
    manager: s(r.Manager),
    plannerCode: s(r.PlannerCode),
    planner: s(r.Planner),
    buyerCode: s(r.BuyerCode),
    buyer: s(r.Buyer),
    deliveryTypeCode: s(r.DeliveryTypeCode),
    deliveryType: s(r.DeliveryType),
    productCost: r.ProductCost === null || r.ProductCost === undefined ? null : Number(r.ProductCost),
    supplierCode: s(r.SupplierCode),
    supplierName: s(r.SupplierName),
    supplierCreditPeriod: r.SupCreditPeriod === null || r.SupCreditPeriod === undefined ? null : Number(r.SupCreditPeriod),
  }));

  return { total: rows.length ? Number(rows[0].totalRows) : 0, limit, offset, items };
}

/** Distinct departments for filter dropdowns. */
export async function listFabricDepartments() {
  return fabricClient.query<{ code: string; name: string; products: number }>(
    'product master departments',
    `SELECT DepartmentCode AS code, Department AS name, COUNT(*) AS products
       FROM ${TABLE} GROUP BY DepartmentCode, Department ORDER BY Department`
  );
}
