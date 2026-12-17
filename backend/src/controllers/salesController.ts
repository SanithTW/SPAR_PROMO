import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import { salesService } from '../integrations/sales/sales.service.js';
import { sendSuccess, sendError } from '../utils/response.js';
import {
  getSalesByProductAndOutlet,
  getIrSalesByProductAndCustomer,
  FabricSalesInputError,
  SalesSource,
} from '../integrations/fabric/fabricSales.service.js';

/** ?source=ir -> IR Central Sale; anything else -> WH Sales (shops). */
function parseSource(v: unknown): SalesSource {
  return String(v ?? '').toLowerCase() === 'ir' ? 'ir' : 'warehouse';
}

export async function getProductSales(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { code } = req.params;
    if (!code) {
      return sendError(res, 'Product code is required.', 400);
    }

    const summary = await salesService.getProductSalesSummary(code, parseSource(req.query.source));
    if (!summary) {
      return sendSuccess(res, null, 'No sales records found for this product.');
    }

    return sendSuccess(res, summary, 'Product sales performance retrieved successfully.');
  } catch (err) {
    next(err);
  }
}

export async function listSales(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { product_code, date_from, date_to, location_code, limit, offset } = req.query;

    const result = await salesService.querySales({
      product_code: product_code as string | undefined,
      date_from: date_from as string | undefined,
      date_to: date_to as string | undefined,
      location_code: location_code as string | undefined,
      limit: limit ? parseInt(limit as string, 10) : undefined,
      offset: offset ? parseInt(offset as string, 10) : undefined,
    });

    return sendSuccess(res, result, 'Sales lines retrieved successfully.');
  } catch (err) {
    if (err instanceof FabricSalesInputError) return sendError(res, err.message, 400);
    next(err);
  }
}

export async function getBatchProductSales(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { codes } = req.body || {};
    if (!Array.isArray(codes) || codes.length === 0) {
      return sendError(res, 'A non-empty codes array is required.', 400);
    }
    const map = await salesService.getBatchProductSalesSummaries(codes.map(String), parseSource(req.body?.source ?? req.query.source));
    return sendSuccess(res, map, 'Batch product sales retrieved successfully.');
  } catch (err) {
    next(err);
  }
}

const csv = (v: unknown) => (v ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : undefined);

export async function getSalesByProductOutlet(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const q = req.query;
    const result = await getSalesByProductAndOutlet({
      dateFrom: q.date_from as string | undefined,
      dateTo: q.date_to as string | undefined,
      productCodes: csv(q.product_code),
      locationCodes: csv(q.location_code),
      excludeVouchers: q.exclude_vouchers === 'true',
      limit: q.limit ? parseInt(String(q.limit), 10) : undefined,
      offset: q.offset ? parseInt(String(q.offset), 10) : undefined,
    });
    return sendSuccess(res, result, 'Sales by product and outlet retrieved successfully.');
  } catch (err) {
    if (err instanceof FabricSalesInputError) return sendError(res, err.message, 400);
    next(err);
  }
}

/** IR Central Sale (sales to independent retailers) per product and retailer. */
export async function getIrSalesByProductCustomer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const q = req.query;
    const result = await getIrSalesByProductAndCustomer({
      dateFrom: q.date_from as string | undefined,
      dateTo: q.date_to as string | undefined,
      productCodes: csv(q.product_code),
      customerCodes: csv(q.customer_code),
      limit: q.limit ? parseInt(String(q.limit), 10) : undefined,
      offset: q.offset ? parseInt(String(q.offset), 10) : undefined,
    });
    return sendSuccess(res, result, 'IR sales by product and customer retrieved successfully.');
  } catch (err) {
    if (err instanceof FabricSalesInputError) return sendError(res, err.message, 400);
    next(err);
  }
}
