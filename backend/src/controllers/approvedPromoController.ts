import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import * as approvedPromoService from '../services/approvedPromoService.js';
import { sendSuccess, sendError } from '../utils/response.js';

export async function listApprovedPromos(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.user) {
      return sendError(res, 'Authentication required to access approved promos.', 401);
    }

    const { search, departmentId, promoType, startDate, endDate, page, pageSize } = req.query;

    const result = await approvedPromoService.getApprovedPromos(req.user, {
      search: search as string | undefined,
      departmentId: departmentId as string | undefined,
      promoType: promoType as string | undefined,
      startDate: startDate as string | undefined,
      endDate: endDate as string | undefined,
      page: page ? parseInt(page as string, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize as string, 10) : undefined,
    });

    return res.status(200).json({
      success: true,
      message: 'Approved promotional lists retrieved successfully.',
      data: {
        items: result.items,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
      },
      pagination: {
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to retrieve approved promo lists.';
    if (msg.includes('Unauthorized') || msg.includes('outside your department')) {
      return sendError(res, msg, 403);
    }
    next(err);
  }
}

export async function getApprovedPromo(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.user) {
      return sendError(res, 'Authentication required to access approved promos.', 401);
    }

    const promo = await approvedPromoService.getApprovedPromoById(req.user, req.params.id);
    return sendSuccess(res, promo, 'Approved promotional list retrieved successfully.');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to retrieve approved promo list.';
    if (msg.includes('Unauthorized') || msg.includes('outside your department')) {
      return sendError(res, msg, 403);
    }
    if (msg.includes('not found') || msg.includes('not approved')) {
      return sendError(res, msg, 404);
    }
    return sendError(res, msg, 400);
  }
}

export function rejectModification(
  _req: AuthenticatedRequest,
  res: Response
) {
  return sendError(
    res,
    'Approved promotional lists are permanently locked and read-only. No modifications or deletions are permitted.',
    403
  );
}

export async function listApprovedPromoLines(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.user) {
      return sendError(res, 'Authentication required to access approved promo lines.', 401);
    }

    const { search, departmentId, promoType, startDate, endDate, page, pageSize } = req.query;

    const result = await approvedPromoService.getApprovedPromoLines(req.user, {
      search: search as string | undefined,
      departmentId: departmentId as string | undefined,
      promoType: promoType as string | undefined,
      startDate: startDate as string | undefined,
      endDate: endDate as string | undefined,
      page: page ? parseInt(page as string, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize as string, 10) : undefined,
    });

    return sendSuccess(res, result, 'Approved promotional lines retrieved successfully.');
  } catch (err) {
    next(err);
  }
}

function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportApprovedPromoLinesCsv(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.user) {
      return sendError(res, 'Authentication required to export approved promo lines.', 401);
    }

    const { search, departmentId, promoType, startDate, endDate } = req.query;
    const result = await approvedPromoService.getApprovedPromoLines(req.user, {
      search: search as string | undefined,
      departmentId: departmentId as string | undefined,
      promoType: promoType as string | undefined,
      startDate: startDate as string | undefined,
      endDate: endDate as string | undefined,
      page: 1,
      pageSize: 500,
    });

    const headers = [
      'Promo Code',
      'Promo List',
      'Department',
      'Runs From',
      'Runs To',
      'Product Code',
      'DC Code',
      'Product Name',
      'Normal Price',
      'Promo Price',
      'Discount %',
      'Net Cost',
      'Margin %',
      'Est. Volume',
      'Forecast Revenue',
      'Forecast Margin',
      'Mechanic',
      'Display Type',
      'Feature Position',
      'Notes',
    ];

    const lines = result.items.map(({ line, promo }) =>
      [
        promo.promoCode,
        promo.title,
        promo.department?.name || '',
        new Date(promo.startDate).toISOString().slice(0, 10),
        new Date(promo.endDate).toISOString().slice(0, 10),
        line.product?.sku || '',
        line.product?.dcCode || '',
        line.product?.name || '',
        line.product?.retailPrice ?? '',
        line.promoPrice,
        line.discountPercent ?? '',
        line.netCost ?? '',
        line.marginPercent ?? '',
        line.estimatedVolume ?? '',
        line.forecastRevenue ?? '',
        line.forecastMargin ?? '',
        line.mechanic || '',
        line.displayType || '',
        line.featurePosition || '',
        line.notes || '',
      ]
        .map(csvCell)
        .join(',')
    );

    const csv = [headers.map(csvCell).join(','), ...lines].join('\r\n');
    const filename = `approved_promo_lines_${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(`\uFEFF${csv}`);
  } catch (err) {
    next(err);
  }
}
