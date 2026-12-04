// App-level types. The report contract itself is GENERATED into ./contract.ts from the
// Pydantic models in backend/ai-service (source of truth) — do not redefine it here.
export type * from './contract';

export interface ErrorResponse {
  error: { code: string; message: string; requestId: string | null };
}

export type DependencyStatus = 'up' | 'down' | 'disabled';

export interface DependencyHealth {
  status: DependencyStatus;
  latencyMs?: number;
  detail?: string;
}

export interface GatewayHealthResponse {
  status: 'ok' | 'degraded';
  service: 'gateway';
  version: string;
  time: string;
  uptimeSeconds: number;
  dependencies: { aiService: DependencyHealth; database: DependencyHealth };
}

export type ScanStage =
  | 'queued'
  | 'recognizing'
  | 'extracting'
  | 'analyzing'
  | 'fusing'
  | 'reporting'
  | 'done'
  | 'failed';

export interface ScanView {
  id: string;
  status: ScanStage;
  stage: ScanStage;
  progress: number;
  reportId: string | null;
  /** Short note on the current step, e.g. "Reading page 2 of 3 with OCR". */
  detail?: string | null;
  error: string | null;
  createdAt: string;
}

export interface CaseSummary {
  id: string;
  title: string;
  status: 'new' | 'in_progress' | 'needs_review' | 'resolved' | 'archived';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  evidenceCount: number;
  /** True when the case belongs to the creator's organisation (shared with teammates). */
  shared?: boolean;
}

export interface AssistantResult {
  generatedAt: string;
  verifiedFacts: { statement: string; source: string; evidenceRefs: string[] }[];
  inferences: { statement: string; basis: string; strength: string }[];
  unresolved: { question: string; why: string }[];
  toolCalls: { tool: string; input: string; outcome: string; durationMs: number }[];
  disclaimer: string;
  method: string;
}

export interface CaseDetail extends CaseSummary {
  notes: { id: string; text: string; at: string }[];
  timeline: { at: string; type: string; text: string }[];
  assistant: AssistantResult | null;
  entities: { type: string; value: string; evidence: string[] }[];
  evidence: {
    id: string;
    ref: string;
    reportId: string;
    label: string;
    addedAt: string;
    verdict: string;
    riskScore: number | null;
    category: string;
    summary: string;
    inputs: { kind: string; name: string | null; status: string }[];
  }[];
}
