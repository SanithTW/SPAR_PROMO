import { Response, NextFunction } from 'express';
import { AuthenticatedRequest, RoleType } from '../types/index.js';
import * as productService from '../services/productService.js';
import { dbStore } from '../data/dbStore.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { listFabricProducts, listFabricDepartments } from '../integrations/fabric/fabricProducts.service.js';

export async function searchProducts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const q = (req.query.q as string) || (req.query.search as string) || '';

    // Scoping: For STAFF, default to their assigned department unless searching catalog
    let departmentId = req.query.departmentId as string | undefined;
    if (req.user?.role === RoleType.STAFF && req.user.departmentId) {
      departmentId = req.user.departmentId;
    }

    const products = await productService.searchProducts(q, departmentId);
    return sendSuccess(res, products);
  } catch (err) {
    next(err);
  }
}

export async function listProducts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    let departmentId = req.query.departmentId as string | undefined;
    if (req.user?.role === RoleType.STAFF && req.user.departmentId) {
      departmentId = req.user.departmentId;
    }
    const search = req.query.search as string | undefined;
    const includeInactive = req.query.includeInactive === 'true';
    const products = await productService.getAllProducts(departmentId, search, includeInactive);
    return sendSuccess(res, products);
  } catch (err) {
    next(err);
  }
}

export async function getProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      return sendError(res, 'Product not found', 404);
    }
    return sendSuccess(res, product);
  } catch (err) {
    next(err);
  }
}

export async function getMasterDataSummary(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const summary = await productService.getMasterDataSummary();
    return sendSuccess(res, summary, 'Master data summary retrieved successfully.');
  } catch (err) {
    next(err);
  }
}

export async function createProduct(req: AuthenticatedRequest, res: Response) {
  try {
    const { sku, barcode, dcCode, name, category, departmentId, baseCost, retailPrice, vatRate, uom, supplierName } =
      req.body || {};

    if (!sku || !name || !category || !departmentId) {
      return sendError(res, 'sku, name, category, and departmentId are required.', 400);
    }
    if (baseCost === undefined || retailPrice === undefined || Number(retailPrice) <= 0) {
      return sendError(res, 'Valid baseCost and positive retailPrice are required.', 400);
    }

    const created = await dbStore.createProduct({
      sku,
      barcode,
      dcCode,
      name,
      category,
      departmentId,
      baseCost: Number(baseCost),
      retailPrice: Number(retailPrice),
      vatRate: vatRate !== undefined ? Number(vatRate) : 15,
      uom,
      supplierName,
    });

    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Product',
        entityId: created.id,
        action: 'PRODUCT_CREATED',
        performedById: req.user.id,
        details: `Created SKU ${created.sku} (${created.name})`,
        ipAddress: req.ip,
      });
    }

    return sendSuccess(res, created, 'Product created successfully.', 201);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create product.';
    return sendError(res, message, 400);
  }
}

export async function updateProduct(req: AuthenticatedRequest, res: Response) {
  try {
    const updated = await dbStore.updateProduct(req.params.id, req.body || {});
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Product',
        entityId: updated.id,
        action: 'PRODUCT_UPDATED',
        performedById: req.user.id,
        details: `Updated SKU ${updated.sku} (${updated.name})`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, updated, 'Product updated successfully.');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update product.';
    return sendError(res, message, message.includes('not found') ? 404 : 400);
  }
}

export async function updateProductStatus(req: AuthenticatedRequest, res: Response) {
  try {
    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return sendError(res, 'isActive boolean is required.', 400);
    }
    const updated = await dbStore.setProductActive(req.params.id, isActive);
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Product',
        entityId: updated.id,
        action: isActive ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED',
        performedById: req.user.id,
        details: `${isActive ? 'Activated' : 'Deactivated'} SKU ${updated.sku}`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, updated, `Product ${isActive ? 'activated' : 'deactivated'} successfully.`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update product status.';
    return sendError(res, message, message.includes('not found') ? 404 : 400);
  }
}

export async function importProducts(req: AuthenticatedRequest, res: Response) {
  try {
    const { products } = req.body || {};
    if (!Array.isArray(products) || products.length === 0) {
      return sendError(res, 'A non-empty products array is required.', 400);
    }

    let upserted = 0;
    for (const item of products) {
      if (!item.sku || !item.name) continue;
      const existing = await dbStore.findProductById(item.sku);
      if (existing) {
        await dbStore.updateProduct(existing.id, {
          name: item.name,
          category: item.category || existing.category,
          baseCost: item.baseCost !== undefined ? Number(item.baseCost) : existing.baseCost,
          retailPrice: item.retailPrice !== undefined ? Number(item.retailPrice) : existing.retailPrice,
          vatRate: item.vatRate !== undefined ? Number(item.vatRate) : existing.vatRate,
          dcCode: item.dcCode ?? existing.dcCode,
          barcode: item.barcode ?? existing.barcode,
        });
      } else {
        await dbStore.createProduct({
          sku: String(item.sku),
          name: String(item.name),
          category: String(item.category || 'General'),
          departmentId: String(item.departmentId || 'dept-food-002'),
          baseCost: Number(item.baseCost || 0),
          retailPrice: Number(item.retailPrice || 1),
          vatRate: item.vatRate !== undefined ? Number(item.vatRate) : 15,
          dcCode: item.dcCode || null,
          barcode: item.barcode || null,
          uom: item.uom || 'EA',
        });
      }
      upserted++;
    }

    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Product',
        action: 'PRODUCTS_BULK_IMPORTED',
        performedById: req.user.id,
        details: `Bulk imported/updated ${upserted} product(s)`,
        ipAddress: req.ip,
      });
    }

    return sendSuccess(res, { importedCount: upserted }, `Imported ${upserted} product(s).`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to import products.';
    return sendError(res, message, 400);
  }
}

export async function syncProducts(req: AuthenticatedRequest, res: Response) {
  try {
    const limit = req.body?.limit ? Math.min(200, Math.max(1, Number(req.body.limit))) : 50;
    const result = await productService.syncProductsFromProductMaster(limit);
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Product',
        action: 'PRODUCTS_SYNCED',
        performedById: req.user.id,
        details: `Synced ${result.syncedCount} SKU(s) from external Product Master API`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, result, `Synced ${result.syncedCount} product(s) from Product Master.`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Product Master API is currently unreachable.';
    return sendError(res, `Sync failed: ${message}`, 502);
  }
}

const csv = (v: unknown) => (v ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : undefined);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** Product master read live from the Fabric warehouse (dbo.ProductHierarchy). */
export async function listMasterProducts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const q = req.query;
    const result = await listFabricProducts({
      search: str(q.search) ?? str(q.q),
      productCodes: csv(q.product_code),
      department: str(q.department),
      subDepartment: str(q.sub_department),
      productClass: str(q.product_class),
      segment: str(q.segment),
      supplier: str(q.supplier),
      buyer: str(q.buyer),
      limit: q.limit ? parseInt(String(q.limit), 10) : undefined,
      offset: q.offset ? parseInt(String(q.offset), 10) : undefined,
    });
    return sendSuccess(res, result, 'Product master retrieved from Fabric.');
  } catch (err) {
    next(err);
  }
}

export async function listMasterDepartments(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return sendSuccess(res, await listFabricDepartments(), 'Product master departments retrieved from Fabric.');
  } catch (err) {
    next(err);
  }
}
