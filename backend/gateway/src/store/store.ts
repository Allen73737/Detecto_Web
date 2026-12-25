import type {
  AggregateDoc,
  ApiKeyDoc,
  AuditDoc,
  BaseDoc,
  BlacklistDoc,
  CaseDoc,
  CommunityReportDoc,
  FeedbackDoc,
  OrgDoc,
  ReportDoc,
  ScamEntryDoc,
  ScanDoc,
  StudyResponseDoc,
  UserDoc,
} from '../types/domain.js';

export interface FindOptions {
  limit?: number;
  sort?: 'asc' | 'desc';
}

/** Minimal repository API shared by the MongoDB and in-memory implementations. */
export interface Collection<T extends BaseDoc> {
  insert(doc: T): Promise<T>;
  get(id: string): Promise<T | null>;
  update(id: string, patch: Partial<T>): Promise<T | null>;
  find(filter?: Partial<T>, opts?: FindOptions): Promise<T[]>;
  count(filter?: Partial<T>): Promise<number>;
  delete(id: string): Promise<boolean>;
  deleteWhere(filter: Partial<T>): Promise<number>;
  deleteExpired(now?: Date): Promise<number>;
}

export interface Store {
  kind: 'memory' | 'mongo';
  scans: Collection<ScanDoc>;
  reports: Collection<ReportDoc>;
  feedback: Collection<FeedbackDoc>;
  cases: Collection<CaseDoc>;
  users: Collection<UserDoc>;
  apiKeys: Collection<ApiKeyDoc>;
  communityReports: Collection<CommunityReportDoc>;
  scamEntries: Collection<ScamEntryDoc>;
  blacklist: Collection<BlacklistDoc>;
  auditLogs: Collection<AuditDoc>;
  aggregates: Collection<AggregateDoc>;
  orgs: Collection<OrgDoc>;
  studyResponses: Collection<StudyResponseDoc>;
  health(): { status: 'up' | 'down' | 'disabled'; detail?: string };
  close(): Promise<void>;
}

export const COLLECTIONS = [
  'scans',
  'reports',
  'feedback',
  'cases',
  'users',
  'apiKeys',
  'communityReports',
  'scamEntries',
  'blacklist',
  'auditLogs',
  'aggregates',
  'orgs',
  'studyResponses',
] as const;

export type CollectionName = (typeof COLLECTIONS)[number];
