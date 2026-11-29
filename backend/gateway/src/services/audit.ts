import type { Request } from 'express';
import { addHours, newId, nowIso } from '../lib/util.js';
import type { Store } from '../store/store.js';

const AUDIT_RETENTION_HOURS = 24 * 365;

/** Append-only audit log for admin/analyst actions. */
export async function audit(
  store: Store,
  req: Request,
  action: string,
  target: string | null,
  detail: Record<string, unknown> = {},
) {
  await store.auditLogs.insert({
    id: newId(),
    createdAt: nowIso(),
    expiresAt: addHours(AUDIT_RETENTION_HOURS),
    actor: req.user?.email ?? 'system',
    role: req.user?.role ?? 'system',
    action,
    target,
    detail,
  });
}
