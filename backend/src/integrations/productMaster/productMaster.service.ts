import { ProductData } from '../../types/index.js';
import { dbStore } from '../../data/dbStore.js';
import { listFabricProducts, FabricProduct } from '../fabric/fabricProducts.service.js';
import { getRecentSellingPrices } from '../fabric/fabricSales.service.js';

/** Product master, read live from the Fabric warehouse (dbo.ProductHierarchy). */
export class ProductMasterService {
  /**
   * Helper to map PM Department to local SPAR Department ID
   */
  private resolveDepartmentId(pmDept: string | null, requestedDeptId?: string): string {
    if (requestedDeptId) return requestedDeptId;
    if (!pmDept) return 'dept-food-002';

    const upper = pmDept.toUpperCase();
    if (upper.includes('FRESH') || upper.includes('BAKERY') || upper.includes('MEAT') || upper.includes('PRODUCE')) {
      return 'dept-fresh-001';
    }
    if (upper.includes('GROCER') || upper.includes('FOOD') || upper.includes('BEVERAGE') || upper.includes('EDIBLE')) {
      return 'dept-food-002';
    }
    return 'dept-nonfood-003';
  }

  /**
   * Maps a Fabric ProductHierarchy row to SPAR system ProductData.
   * ProductHierarchy has no price, barcode or UOM: retail price comes from recent sales.
   */
  public mapToProductData(p: FabricProduct, retailPrice = 0, departmentId?: string): ProductData {
    return {
      id: `pm-${p.productCode}`,
      sku: p.productCode,
      barcode: null,
      name: p.productDesc || `Product ${p.productCode}`,
      category: p.subDepartment || p.productClass || p.department || 'General',
      departmentId: this.resolveDepartmentId(p.department, departmentId),
      baseCost: p.productCost ?? 0,
      retailPrice,
      vatRate: 15.0,
      uom: 'EA',
      isActive: true,
      dcCode: null,
      departmentName: p.department,
      subDepartment: p.subDepartment,
      productClass: p.productClass,
      segment: p.segment,
      brand: null,
      supplierName: p.supplierName,
      supplierCode: p.supplierCode,
      caseSize: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  /** Map rows, attach recent selling prices, and upsert into the local store. */
  public async mapAndStore(rows: FabricProduct[], departmentId?: string): Promise<ProductData[]> {
    const prices = await getRecentSellingPrices(rows.map((r) => r.productCode)).catch(() => ({}) as Record<string, number>);
    const products = rows.map((r) => this.mapToProductData(r, prices[r.productCode] ?? 0, departmentId));
    for (const product of products) await dbStore.upsertProduct(product);
    return products;
  }

  /** Search the Fabric product master by product code or description. */
  public async searchProducts(query: string, departmentId?: string, limit = 20): Promise<ProductData[]> {
    const clean = query.trim();
    const found = new Map<string, FabricProduct>();

    // Exact product code first (numeric, up to 8 digits), then text search on code/description.
    if (/^\d{1,8}$/.test(clean)) {
      const direct = await listFabricProducts({ productCodes: [clean], limit: 1 });
      for (const item of direct.items) found.set(item.productCode, item);
    }
    const res = await listFabricProducts({ search: clean || undefined, limit });
    for (const item of res.items) if (!found.has(item.productCode)) found.set(item.productCode, item);

    return this.mapAndStore(Array.from(found.values()).slice(0, limit), departmentId);
  }

  /** Look up one product by code in the Fabric product master. */
  public async getProductByCode(proCode: string, departmentId?: string): Promise<ProductData | null> {
    const res = await listFabricProducts({ productCodes: [proCode], limit: 1 });
    if (!res.items.length) return null;
    return (await this.mapAndStore(res.items, departmentId))[0];
  }

  /** Validate that a product code or ID is a genuine product in the Fabric product master. */
  public async validateProduct(codeOrId: string): Promise<boolean> {
    const code = codeOrId.startsWith('pm-') ? codeOrId.replace('pm-', '') : codeOrId;
    const res = await listFabricProducts({ productCodes: [code], limit: 1 });
    return res.items.length > 0;
  }
}

export const productMasterService = new ProductMasterService();
