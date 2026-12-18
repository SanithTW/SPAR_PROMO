import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import { dbStore } from '../data/dbStore.js';
import { sendError, sendSuccess } from '../utils/response.js';

export async function listPromoTypes(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const scope = req.query.scope === 'line' ? 'line' : undefined;
    const promoTypes = await dbStore.findPromoTypes(includeInactive, scope);
    return sendSuccess(res, promoTypes);
  } catch (err) {
    next(err);
  }
}

export async function createPromoType(req: AuthenticatedRequest, res: Response) {
  try {
    const { code, name, description, scope } = req.body || {};
    const isLine = scope === 'line';
    // Per-line promotion types only need a name (the code is made from it); the older promo-level types need both.
    if (!name || (!isLine && !code)) {
      return sendError(res, isLine ? 'Promotion type name is required.' : 'Promo type code and name are required.', 400);
    }
    const created = await dbStore.createPromoType({
      code: code ? String(code) : undefined,
      name: String(name),
      description: String(description || ''),
      scope: isLine ? 'line' : undefined,
    });
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'PromoType',
        entityId: created.id,
        action: 'PROMO_TYPE_CREATED',
        performedById: req.user.id,
        details: `Created ${created.scope === 'line' ? 'promotion' : 'promo'} type ${created.code} (${created.name})`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, created, 'Promo type created successfully.', 201);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create promo type.';
    return sendError(res, message, 400);
  }
}

export async function updatePromoType(req: AuthenticatedRequest, res: Response) {
  try {
    const { name, description, active } = req.body || {};
    const updated = await dbStore.updatePromoType(req.params.code, { name, description, active });
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'PromoType',
        entityId: updated.id,
        action: 'PROMO_TYPE_UPDATED',
        performedById: req.user.id,
        details: `Updated promo type ${updated.code}`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, updated, 'Promo type updated successfully.');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update promo type.';
    return sendError(res, message, message.includes('not found') ? 404 : 400);
  }
}
