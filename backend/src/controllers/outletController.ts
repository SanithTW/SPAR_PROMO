import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import { dbStore } from '../data/dbStore.js';
import { sendError, sendSuccess } from '../utils/response.js';

const parseKind = (v: unknown): 'corporate' | 'ir' | undefined =>
  v === 'corporate' || v === 'ir' ? v : undefined;

/** GET /api/outlets?kind=corporate|ir&includeInactive=true */
export async function listOutlets(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const outlets = await dbStore.findOutlets(parseKind(req.query.kind), req.query.includeInactive === 'true');
    return sendSuccess(res, outlets);
  } catch (err) {
    next(err);
  }
}

/** POST /api/outlets  { name, kind, tier? } */
export async function createOutlet(req: AuthenticatedRequest, res: Response) {
  try {
    const { name, kind, tier } = req.body || {};
    const created = await dbStore.createOutlet({ name: String(name || ''), kind, tier });
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Outlet',
        entityId: created.id,
        action: 'OUTLET_CREATED',
        performedById: req.user.id,
        details: `Added ${created.kind === 'ir' ? 'IR' : 'Corporate'} outlet ${created.name}`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, created, 'Outlet added.', 201);
  } catch (err) {
    return sendError(res, err instanceof Error ? err.message : 'Could not add outlet.', 400);
  }
}

/** PATCH /api/outlets/:id  { tier?, active? } */
export async function updateOutlet(req: AuthenticatedRequest, res: Response) {
  try {
    const { tier, active } = req.body || {};
    const updated = await dbStore.updateOutlet(req.params.id, { tier, active });
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Outlet',
        entityId: updated.id,
        action: 'OUTLET_UPDATED',
        performedById: req.user.id,
        details: `Updated outlet ${updated.name} (${updated.active ? 'active' : 'inactive'}${updated.tier ? ', ' + updated.tier : ''})`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, updated, 'Outlet updated.');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not update outlet.';
    return sendError(res, message, message.includes('not found') ? 404 : 400);
  }
}

/** DELETE /api/outlets/:id */
export async function deleteOutlet(req: AuthenticatedRequest, res: Response) {
  try {
    const removed = await dbStore.deleteOutlet(req.params.id);
    if (req.user) {
      await dbStore.logAudit({
        entityType: 'Outlet',
        entityId: removed.id,
        action: 'OUTLET_DELETED',
        performedById: req.user.id,
        details: `Deleted ${removed.kind === 'ir' ? 'IR' : 'Corporate'} outlet ${removed.name}`,
        ipAddress: req.ip,
      });
    }
    return sendSuccess(res, { id: removed.id, name: removed.name, kind: removed.kind }, 'Outlet deleted.');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not delete outlet.';
    return sendError(res, message, message.includes('not found') ? 404 : 400);
  }
}
