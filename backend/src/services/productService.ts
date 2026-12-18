import { dbStore } from '../data/dbStore.js';
import { ProductData } from '../types/index.js';
import { productMasterService } from '../integrations/productMaster/productMaster.service.js';
import { listFabricProducts } from '../integrations/fabric/fabricProducts.service.js';
import { fabricClient } from '../integrations/fabric/fabric.client.js';

export async function getAllProducts(
  departmentId?: string,
  search?: string,
  includeInactive = false
): Promise<ProductData[]> {
  return dbStore.findProducts({ departmentId, search, limit: 500, includeInactive });
}

export async function searchProducts(query: string, departmentId?: string, limit = 20): Promise<ProductData[]> {
  // The Fabric product master (dbo.ProductHierarchy) is the authoritative source for product search
  return productMasterService.searchProducts(query || '', departmentId, limit);
}

export async function getProductById(id: string): Promise<ProductData | null> {
  const local = await dbStore.findProductById(id);
  if (local) return local;

  const cleanCode = id.startsWith('pm-') ? id.replace('pm-', '') : id;
  return productMasterService.getProductByCode(cleanCode);
}

export async function getMasterDataSummary() {
  await dbStore.initStore();
  const products = dbStore.products;
  const activeProducts = products.filter((p) => p.isActive !== false);
  const categories = Array.from(new Set(activeProducts.map((p) => p.category).filter(Boolean))).sort();
  const promoTypes = await dbStore.findPromoTypes(false, 'line');

  // Product master and sales both come from the Fabric warehouse now.
  const fabricHealth = await fabricClient.checkHealth().catch(() => ({ status: 'not_configured' }));

  const departmentCounts = dbStore.departments.map((d) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    productCount: activeProducts.filter((p) => p.departmentId === d.id).length,
  }));

  return {
    totalProducts: products.length,
    activeProducts: activeProducts.length,
    promoTypeCount: promoTypes.length,
    categoryCount: categories.length,
    categories,
    departmentCounts,
    integrations: {
      productMaster: fabricHealth.status,
      sales: fabricHealth.status,
      fabric: fabricHealth.status,
    },
  };
}

export async function syncProductsFromProductMaster(limit = 50) {
  const res = await listFabricProducts({ limit });
  const products = await productMasterService.mapAndStore(res.items);
  return { syncedCount: products.length, totalAvailable: res.total };
}
