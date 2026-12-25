import type { Report } from './contract.js';

export interface BaseDoc {
  id: string;
  createdAt: string;
  expiresAt?: string | null;
}

export type ScanStatus =
  | 'queued'
  | 'recognizing'
  | 'extracting'
  | 'analyzing'
  | 'fusing'
  | 'reporting'
  | 'done'
  | 'failed';

export interface ScanDoc extends BaseDoc {
  status: ScanStatus;
  stage: ScanStatus;
  progress: number;
  /** Short user-facing note on the current step (never submitted content). */
  detail?: string | null;
  reportId: string | null;
  error: string | null;
  sessionHash: string | null;
  apiKeyId: string | null;
  inputSummary: { textChars: number; files: number };
}

export interface ReportDoc extends BaseDoc {
  scanId: string;
  sessionHash: string | null;
  apiKeyId: string | null;
  report: Report;
}

export type ReviewStatus = 'pending_review' | 'accepted' | 'rejected';

export interface FeedbackDoc extends BaseDoc {
  reportId: string;
  rating: 'correct' | 'incorrect' | 'unsure';
  comment: string;
  status: ReviewStatus;
  reviewedBy: string | null;
  reportVerdict: string | null;
  reportCategory: string | null;
}

export type CaseStatus = 'new' | 'in_progress' | 'needs_review' | 'resolved' | 'archived';

export interface CaseEvidence {
  id: string;
  reportId: string;
  label: string;
  addedAt: string;
  report: Report;
}

export interface CaseDoc extends BaseDoc {
  title: string;
  status: CaseStatus;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  ownerSessionHash: string | null;
  ownerUserId: string | null;
  ownerApiKeyId: string | null;
  /** Set when the creator belongs to an organisation: every member of it can open the case. */
  ownerOrgId?: string | null;
  notes: { id: string; text: string; at: string }[];
  evidence: CaseEvidence[];
  timeline: { at: string; type: string; text: string }[];
  assistant: Record<string, unknown> | null;
  updatedAt: string;
}

export type Role = 'user' | 'analyst' | 'admin';

export interface UserDoc extends BaseDoc {
  email: string;
  passwordHash: string;
  role: Role;
  disabled: boolean;
  lastLoginAt: string | null;
  orgId?: string | null;
}

export interface OrgDoc extends BaseDoc {
  name: string;
  createdBy: string;
}

export type Scope =
  | 'analyze'
  | 'reports:read'
  | 'history:read'
  | 'investigations'
  | 'domains:read'
  | 'feedback:write';

export interface ApiKeyDoc extends BaseDoc {
  name: string;
  prefix: string;
  hash: string;
  ownerUserId: string;
  scopes: Scope[];
  rateLimitPerMin: number;
  revoked: boolean;
  lastUsedAt: string | null;
  webhookUrl: string | null;
  webhookSecret: string | null;
  kind: 'api' | 'extension';
}

export interface CommunityReportDoc extends BaseDoc {
  text: string;
  url: string | null;
  category: string;
  status: ReviewStatus;
  reviewedBy: string | null;
  reviewNote: string | null;
}

export interface ScamEntryDoc extends BaseDoc {
  text: string;
  category: string;
  source: 'community_report' | 'analyst';
  sourceId: string | null;
  approvedBy: string;
  entities: { type: string; value: string }[];
}

export interface BlacklistDoc extends BaseDoc {
  type: 'domain' | 'url' | 'upi' | 'phone' | 'email';
  value: string;
  reason: string;
  status: 'proposed' | 'active' | 'rejected';
  proposedBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface AuditDoc extends BaseDoc {
  actor: string;
  role: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown>;
}

export interface StudyResponseDoc extends BaseDoc {
  sus: number[];
  helpful: number;
  trust: number;
  tasks: Partial<Record<'t1' | 't2' | 't3', 'correct' | 'incorrect'>>;
  experience: 'low' | 'medium' | 'high';
  device: 'phone' | 'computer';
}

export interface AggregateDoc extends BaseDoc {
  date: string;
  total: number;
  verdicts: Record<string, number>;
  categories: Record<string, number>;
  kinds: Record<string, number>;
  /** Count of reports per fraud-probability bin (0-0.1, ..., 0.9-1); no content is stored. */
  fraudHistogram?: number[];
}
