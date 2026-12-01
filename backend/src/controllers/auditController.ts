import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import * as auditService from '../services/auditService.js';
import { sendSuccess } from '../utils/response.js';

function queryStr(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

export async function listAuditLogs(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const limitRaw = queryStr(req.query.limit);
    const pageRaw = queryStr(req.query.page);
    const pageSizeRaw = queryStr(req.query.pageSize);

    const result = await auditService.getAuditLogs({
      limit: limitRaw ? parseInt(limitRaw, 10) : 100,
      page: pageRaw ? parseInt(pageRaw, 10) : undefined,
      pageSize: pageSizeRaw ? parseInt(pageSizeRaw, 10) : undefined,
      action: queryStr(req.query.action),
      entityType: queryStr(req.query.entityType),
      performedById: queryStr(req.query.performedById),
      search: queryStr(req.query.search),
      dateFrom: queryStr(req.query.dateFrom),
      dateTo: queryStr(req.query.dateTo),
    });
    return sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function exportAuditLogsCsv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const logs = (
      await auditService.getAuditLogEntries({
        action: queryStr(req.query.action),
        entityType: queryStr(req.query.entityType),
        search: queryStr(req.query.search),
        dateFrom: queryStr(req.query.dateFrom),
        dateTo: queryStr(req.query.dateTo),
      })
    ).slice(0, 500);

    const csvCell = (v: unknown) => {
      const s = v == null ? '' : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const headers = ['Timestamp', 'Action', 'Entity Type', 'Actor', 'Email', 'Role', 'Details', 'IP'];
    const rows = logs.map((l) =>
      [
        new Date(l.createdAt).toISOString(),
        l.action,
        l.entityType,
        l.performer ? `${l.performer.firstName} ${l.performer.lastName}` : 'System',
        l.performer?.email || '',
        l.performer?.role || '',
        l.details || '',
        l.ipAddress || '',
      ]
        .map(csvCell)
        .join(',')
    );

    const csv = [headers.map(csvCell).join(','), ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit_logs_${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send(`\uFEFF${csv}`);
  } catch (err) {
    next(err);
  }
}
