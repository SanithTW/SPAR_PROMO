import { dbStore } from '../data/dbStore.js';

export interface AuditFilterOptions {
  limit?: number;
  page?: number;
  pageSize?: number;
  action?: string;
  entityType?: string;
  performedById?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function logAuditEvent(params: {
  entityType: string;
  entityId?: string;
  action: string;
  performedById?: string;
  details?: string;
  ipAddress?: string;
}) {
  return dbStore.logAudit(params);
}

export async function getAuditLogEntries(opts: AuditFilterOptions = {}) {
  await dbStore.initStore();
  const users = await dbStore.findUsers();
  const userMap = new Map(users.map((u) => [u.id, u]));

  let logs = dbStore.auditLogs.map((l) => {
    const performer = l.performedById ? userMap.get(l.performedById) || null : null;
    return {
      ...l,
      performer: performer
        ? {
            id: performer.id,
            name: performer.name,
            firstName: performer.firstName,
            lastName: performer.lastName,
            email: performer.email,
            role: performer.role,
          }
        : null,
    };
  });

  if (opts.action) {
    logs = logs.filter((l) => l.action === opts.action);
  }
  if (opts.entityType) {
    logs = logs.filter((l) => l.entityType === opts.entityType);
  }
  if (opts.performedById) {
    logs = logs.filter((l) => l.performedById === opts.performedById);
  }
  if (opts.dateFrom) {
    const from = new Date(opts.dateFrom);
    if (!isNaN(from.getTime())) logs = logs.filter((l) => new Date(l.createdAt) >= from);
  }
  if (opts.dateTo) {
    const to = new Date(opts.dateTo);
    if (!isNaN(to.getTime())) logs = logs.filter((l) => new Date(l.createdAt) <= to);
  }
  if (opts.search && opts.search.trim()) {
    const q = opts.search.trim().toLowerCase();
    logs = logs.filter((l) =>
      [l.action, l.entityType, l.details, l.performer?.name, l.performer?.email]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  return logs;
}

export async function getAuditLogs(limitOrFilters: number | AuditFilterOptions = 100) {
  const opts: AuditFilterOptions =
    typeof limitOrFilters === 'number' ? { limit: limitOrFilters } : limitOrFilters;
  const logs = await getAuditLogEntries(opts);

  if (opts.page !== undefined) {
    const page = Math.max(1, Number(opts.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(opts.pageSize) || 50));
    const total = logs.length;
    const totalPages = Math.ceil(total / pageSize) || 1;
    return {
      items: logs.slice((page - 1) * pageSize, page * pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  const limit = Math.min(500, Math.max(1, Number(opts.limit) || 100));
  return logs.slice(0, limit);
}
