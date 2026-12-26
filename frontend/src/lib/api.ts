// The only module that calls the gateway. The browser never calls the AI service.
import { getSessionToken } from './session';
import type {
  AssistantResult,
  CaseDetail,
  CaseSummary,
  ErrorResponse,
  GatewayHealthResponse,
  Report,
  ScanView,
} from './types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId: string | null = null,
  ) {
    super(message);
  }
}

let authToken: string | null = null;
export function setAuthToken(token: string | null) {
  authToken = token;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Detecto-Session', getSessionToken());
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  if (init.body && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the Detecto gateway.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ErrorResponse | null;
    throw new ApiError(
      res.status,
      body?.error.code ?? 'HTTP_ERROR',
      body?.error.message ?? `Request failed with status ${res.status}.`,
      body?.error.requestId ?? null,
    );
  }
  if (res.status === 204) return undefined as T;
  const type = res.headers.get('content-type') ?? '';
  return (type.includes('json') ? await res.json() : await res.text()) as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = <T>(path: string) => request<T>(path, { method: 'DELETE' });

export const reportPdfUrl = (id: string) => `${API_BASE_URL}/api/v1/reports/${id}/pdf`;
export const reportExportUrl = (id: string, format: 'json' | 'txt' = 'json') =>
  `${API_BASE_URL}/api/v1/reports/${id}/export?format=${format}`;

export const api = {
  health: (signal?: AbortSignal) => request<GatewayHealthResponse>('/health', { signal }),

  analyze(text: string, files: File[]): Promise<{ scanId: string }> {
    if (files.length === 0) return post('/api/v1/analyze', { text });
    const form = new FormData();
    if (text.trim()) form.set('text', text);
    for (const f of files) form.append('files', f, f.name);
    return request('/api/v1/analyze', { method: 'POST', body: form });
  },
  scan: (id: string) => request<ScanView>(`/api/v1/scans/${id}`),
  report: (id: string) => request<Report>(`/api/v1/reports/${id}`),
  deleteReport: (id: string) => del<void>(`/api/v1/reports/${id}`),
  serverHistory: () => request<{ items: ServerHistoryItem[] }>('/api/v1/history'),
  clearServerHistory: () => del<{ deleted: number }>('/api/v1/history'),
  feedback: (reportId: string, rating: 'correct' | 'incorrect' | 'unsure', comment: string) =>
    post<{ status: string }>('/api/v1/feedback', { reportId, rating, comment }),

  // Investigations
  cases: () => request<{ items: CaseSummary[] }>('/api/v1/cases'),
  createCase: (title: string, priority = 'medium') =>
    post<CaseDetail>('/api/v1/cases', { title, priority }),
  case: (id: string) => request<CaseDetail>(`/api/v1/cases/${id}`),
  updateCase: (id: string, body: Partial<Pick<CaseDetail, 'title' | 'status' | 'priority'>>) =>
    patch<CaseDetail>(`/api/v1/cases/${id}`, body),
  deleteCase: (id: string) => del<void>(`/api/v1/cases/${id}`),
  addNote: (id: string, text: string) => post<CaseDetail>(`/api/v1/cases/${id}/notes`, { text }),
  attachEvidence: (id: string, reportId: string, label?: string) =>
    post<CaseDetail>(`/api/v1/cases/${id}/evidence`, { reportId, label }),
  removeEvidence: (id: string, evId: string) =>
    del<CaseDetail>(`/api/v1/cases/${id}/evidence/${evId}`),
  runAssistant: (id: string) =>
    post<CaseDetail & { assistant: AssistantResult }>(`/api/v1/cases/${id}/assistant`),
  exportCase: (id: string) => request<string>(`/api/v1/cases/${id}/export`),
  complaint: (id: string) => request<ComplaintPack>(`/api/v1/cases/${id}/complaint`),

  // Intelligence
  intelOverview: () => request<IntelOverview>('/api/v1/intel/overview'),
  intelSearch: (q: string) =>
    request<{ results: { url: string; source: string; fetchedAt: string }[] }>(
      `/api/v1/intel/search?q=${encodeURIComponent(q)}`,
    ),
  similar: (text: string) => post<SimilarResult>('/api/v1/intel/similar', { text }),
  graph: () => request<GraphResult>('/api/v1/intel/graph'),
  campaigns: () => request<CampaignResult>('/api/v1/intel/campaigns'),
  studySubmit: (body: {
    sus: number[];
    helpful: number;
    trust: number;
    tasks: Record<string, 'correct' | 'incorrect'>;
    experience: 'low' | 'medium' | 'high';
    device: 'phone' | 'computer';
  }) => post<{ status: string }>('/api/v1/study/responses', body),
  reputation: (value: string) =>
    request<ReputationResult>(`/api/v1/reputation?value=${encodeURIComponent(value)}`),
  matchCampaign: (text: string) => post<CampaignResult>('/api/v1/intel/campaigns', { text }),
  extractEntities: (text: string) =>
    post<{ entities: { type: string; value: string }[] }>('/api/v1/intel/entities', { text }),
  communityReport: (text: string, category: string, url?: string) =>
    post<{ status: string; message: string }>('/api/v1/community-reports', { text, category, url }),
  domain: (d: string) => request<DomainLookupResult>(`/api/v1/domains/${encodeURIComponent(d)}`),

  // Accounts & developer keys
  login: (email: string, password: string) =>
    post<{ token: string; user: { id: string; email: string; role: string } }>(
      '/api/v1/auth/login',
      { email, password },
    ),
  register: (email: string, password: string) => post('/api/v1/auth/register', { email, password }),
  me: () =>
    request<{
      id: string;
      email: string;
      role: string;
      org: { id: string; name: string } | null;
    }>('/api/v1/auth/me'),
  keys: () => request<{ items: DevKey[] }>('/api/v1/developer/keys'),
  createKey: (name: string, scopes: string[], kind: 'api' | 'extension' = 'api') =>
    post<{ id: string; key: string; prefix: string; scopes: string[] }>('/api/v1/developer/keys', {
      name,
      scopes,
      kind,
    }),
  revokeKey: (id: string) => del<void>(`/api/v1/developer/keys/${id}`),
  setWebhook: (id: string, url: string | null) =>
    post<{ webhookUrl: string | null; webhookSecret: string | null }>(
      `/api/v1/developer/keys/${id}/webhook`,
      { url },
    ),
  openapi: () => request<OpenApiDoc>('/api/v1/openapi.json'),
  pwnedRange: (prefix: string) =>
    post<{ prefix: string; source: string; entries: [string, number][] }>(
      '/api/v1/safety/pwned-range',
      { prefix },
    ),

  // Admin (Detecto Command)
  admin: {
    get: <T = unknown>(path: string) => request<T>(`/api/v1/admin${path}`),
    post: <T = unknown>(path: string, body?: unknown) =>
      post<T>(`/api/v1/admin${path}`, body ?? {}),
    patch: <T = unknown>(path: string, body: unknown) => patch<T>(`/api/v1/admin${path}`, body),
    del: <T = unknown>(path: string) => del<T>(`/api/v1/admin${path}`),
  },
};

export interface ServerHistoryItem {
  reportId: string;
  scanId: string;
  createdAt: string;
  expiresAt: string;
  verdict: string;
  riskScore: number | null;
  category: string;
}

export interface DomainLookupResult {
  domain: string;
  registeredDomain: string;
  lookalike: { brand: string | null; reason: string | null };
  threatIntel: { source: string; matched: string; listedAt: string | null }[];
  feedsAvailable: boolean;
  detectoBlacklist?: { reason: string; reviewedAt: string | null }[];
  intel: Record<string, unknown> | null;
  externalTransmissions: { service: string; what: string }[];
  note: string;
}

export interface IntelOverview {
  feeds: {
    feeds: {
      name: string;
      url: string;
      licence: string;
      entries: number;
      fetchedAt: string | null;
      error: string | null;
    }[];
    topTlds: { tld: string; count: number }[];
  } | null;
  trends: {
    date: string;
    total: number;
    verdicts: Record<string, number>;
    categories: Record<string, number>;
  }[];
  scamDatabaseEntries: number;
  note: string;
}

export interface SimilarResult {
  backend: string;
  corpusSize: number;
  note?: string;
  matches: { id: string; text: string; source: string; similarity: number }[];
}

export interface ReputationResult {
  type: 'upi' | 'phone' | 'email';
  value: string;
  status: 'reported' | 'no_reports';
  blacklisted: { reason: string; reviewedAt: string | null }[];
  scamReports: number;
  categories: Record<string, number>;
  note: string;
}

export interface Campaign {
  id: string;
  size: number;
  entries: string[];
  categories: Record<string, number>;
  sharedEntities: string[];
  topTerms: string[];
  example: string;
  linkedBy: { wording: number; sharedEntity: number };
  firstSeen: string | null;
  lastSeen: string | null;
  lastEightWeeks: number[];
  activeThisWeek: boolean;
  matchedBy?: string;
  similarity?: number;
}

export interface CampaignResult {
  campaigns: Campaign[];
  stats: { entries: number; campaigns: number; inCampaigns: number };
  method: string;
  match?: Campaign | null;
}

export interface GraphResult {
  elements: {
    data: { id: string; label?: string; kind?: string; source?: string; target?: string };
  }[];
  clusters: { entries: string[]; sharedEntities: string[] }[];
  stats: Record<string, number>;
  method?: string;
}

export interface DevKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  revoked: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  webhookUrl: string | null;
  kind: string;
}

export interface OpenApiDoc {
  info: { title: string; version: string; description: string };
  paths: Record<string, Record<string, { summary?: string; tags?: string[] }>>;
}

/** Draft for cybercrime.gov.in built from a case (see gateway services/complaint.ts). */
export interface ComplaintPack {
  portal: string;
  helpline: string;
  suggestedCategory: { category: string; subCategory: string; basis: string };
  fields: { label: string; value: string; needsInput: boolean }[];
  suspects: { type: string; label: string; value: string; masked: boolean; evidence: string[] }[];
  evidence: { ref: string; label: string; verdict: string; summary: string; addedAt: string }[];
  checklist: string[];
  notes: string[];
  text: string;
}
