import { Schema, type Connection, type Model } from 'mongoose';
import type { CollectionName } from '../store/store.js';

/**
 * Mongoose schemas. Collections holding user submissions carry a TTL index on `expiresAt`
 * (expireAfterSeconds: 0) so MongoDB deletes them automatically when they expire.
 * Nested report JSON is stored as-is (validated against the shared contract upstream).
 */
const base = { _id: { type: String, required: true }, createdAt: { type: Date, required: true } };
const ttl = { expiresAt: { type: Date, default: null } };
const opts = { strict: false, versionKey: false } as const;

function schema(fields: Record<string, unknown>, withTtl: boolean, indexes: string[] = []) {
  const s = new Schema({ ...base, ...(withTtl ? ttl : {}), ...fields }, opts);
  if (withTtl) s.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  s.index({ createdAt: -1 });
  for (const f of indexes) s.index({ [f]: 1 });
  return s;
}

const SCHEMAS: Record<CollectionName, Schema> = {
  // Scan / Report / Feedback: user-derived, expire automatically
  scans: schema(
    { status: String, stage: String, progress: Number, reportId: String, error: String },
    true,
    ['sessionHash', 'apiKeyId'],
  ),
  reports: schema({ scanId: String, report: Schema.Types.Mixed }, true, [
    'sessionHash',
    'apiKeyId',
  ]),
  feedback: schema({ reportId: String, rating: String, comment: String, status: String }, true, [
    'status',
  ]),
  cases: schema({ title: String, status: String, priority: String }, true, [
    'ownerSessionHash',
    'ownerUserId',
    'ownerApiKeyId',
    'ownerOrgId',
  ]),
  users: schema(
    { email: { type: String, unique: true }, passwordHash: String, role: String },
    false,
    ['orgId'],
  ),
  apiKeys: schema({ name: String, prefix: String, hash: { type: String, unique: true } }, false, [
    'ownerUserId',
  ]),
  communityReports: schema({ text: String, category: String, status: String }, true, ['status']),
  scamEntries: schema({ text: String, category: String }, false),
  blacklist: schema({ type: String, value: String, status: String }, false, ['status', 'value']),
  auditLogs: schema({ actor: String, action: String }, true),
  aggregates: schema({ date: String, total: Number }, false),
  orgs: schema({ name: { type: String, unique: true }, createdBy: String }, false),
  studyResponses: schema({ helpful: Number, trust: Number }, false),
};

export function buildModels(
  conn: Connection,
): Record<CollectionName, Model<Record<string, unknown>>> {
  return Object.fromEntries(
    Object.entries(SCHEMAS).map(([name, s]) => [name, conn.model(name, s, name)]),
  ) as unknown as Record<CollectionName, Model<Record<string, unknown>>>;
}
