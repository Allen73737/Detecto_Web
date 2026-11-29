// Types for the Detecto JS SDK. The full Report shape is the generated contract
// (frontend/src/lib/contract.ts); the essentials are repeated here for convenience.
export interface Report {
  id: string;
  verdict: 'low' | 'limited' | 'moderate' | 'high' | 'critical' | 'inconclusive';
  /** Heuristic 0-100 score. NOT a probability. */
  riskScore: number | null;
  modelConfidence: number | null;
  /** Null unless a calibrated fraud model supports it. */
  fraudProbability: number | null;
  externalEvidenceStrength: 'none' | 'weak' | 'moderate' | 'strong';
  category: { primary: string; secondary: string[]; confidence: number };
  executiveSummary: string;
  findings: { id: string; title: string; severity: string; description: string; supportingEvidenceIds: string[] }[];
  limitations: string[];
  [key: string]: unknown;
}

export interface AnalyzeOptions {
  wait?: boolean;
  timeoutMs?: number;
}

export class DetectoError extends Error {
  status: number;
  code: string;
  requestId: string | null;
}

export class Detecto {
  constructor(opts: { apiKey: string; baseUrl?: string; fetch?: typeof fetch });
  analyzeText(text: string, opts?: AnalyzeOptions): Promise<Report>;
  analyzeUrl(url: string, opts?: AnalyzeOptions): Promise<Report>;
  analyzeFile(blob: Blob, filename: string, kind?: 'image' | 'qr' | 'email' | 'document', opts?: AnalyzeOptions): Promise<Report>;
  getScan(id: string): Promise<{ id: string; status: string; stage: string; progress: number; reportId: string | null; error: string | null }>;
  getReport(id: string): Promise<Report>;
  waitForReport(scanId: string, timeoutMs?: number, intervalMs?: number): Promise<Report>;
  history(): Promise<{ reportId: string; scanId: string; createdAt: string; verdict: string; riskScore: number | null; category: string }[]>;
  domain(domain: string): Promise<Record<string, unknown>>;
  feedback(reportId: string, rating: 'correct' | 'incorrect' | 'unsure', comment?: string): Promise<unknown>;
  createInvestigation(title: string, priority?: 'low' | 'medium' | 'high' | 'urgent'): Promise<Record<string, unknown>>;
  attachEvidence(caseId: string, reportId: string, label?: string): Promise<Record<string, unknown>>;
  runAssistant(caseId: string): Promise<Record<string, unknown>>;
}

export function verifyWebhook(secret: string, rawBody: Buffer | string, signatureHeader: string): Promise<boolean>;
