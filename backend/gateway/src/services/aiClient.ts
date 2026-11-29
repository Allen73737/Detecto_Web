import { readFile } from 'node:fs/promises';
import type { JobStatus } from '../types/contract.js';
import type { DependencyHealth } from '../types/api.js';
import { AppError } from '../middleware/errorHandler.js';

export interface UploadRef {
  name: string;
  path: string;
}

export interface JobInput {
  text?: string;
  files: UploadRef[];
  blocklist: { type: string; value: string; reviewedAt?: string }[];
  retentionHours: number;
}

export interface AiClient {
  checkHealth(requestId?: string): Promise<DependencyHealth>;
  createJob(input: JobInput, requestId?: string): Promise<string>;
  getJob(jobId: string): Promise<JobStatus>;
  deleteJob(jobId: string): Promise<void>;
  call<T = unknown>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    timeoutMs?: number,
  ): Promise<T>;
}

/** HTTP client for the internal AI service. The browser never calls the AI service directly. */
export function createAiClient(baseUrl: string, timeoutMs: number, internalToken = ''): AiClient {
  const auth: Record<string, string> = internalToken ? { 'X-Internal-Token': internalToken } : {};

  async function call<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    callTimeout = 30_000,
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(new URL(path, baseUrl), {
        method,
        headers: { ...auth, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(callTimeout),
      });
    } catch {
      throw new AppError(503, 'ANALYSIS_UNAVAILABLE', 'The analysis engine is unavailable.');
    }
    if (res.status === 404) throw new AppError(404, 'NOT_FOUND', 'Not found in analysis engine.');
    if (!res.ok)
      throw new AppError(502, 'ANALYSIS_ERROR', 'The analysis engine returned an error.');
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  return {
    async checkHealth(requestId) {
      const started = Date.now();
      try {
        const res = await fetch(new URL('/health', baseUrl), {
          headers: requestId ? { 'X-Request-Id': requestId } : {},
          signal: AbortSignal.timeout(timeoutMs),
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) return { status: 'down', latencyMs, detail: `HTTP ${res.status}` };
        const body = (await res.json()) as { status?: unknown };
        if (body.status !== 'ok') return { status: 'down', latencyMs, detail: 'unexpected body' };
        return { status: 'up', latencyMs };
      } catch (err) {
        const detail =
          err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'unreachable';
        return { status: 'down', latencyMs: Date.now() - started, detail };
      }
    },

    async createJob(input, requestId) {
      const form = new FormData();
      form.set(
        'payload',
        JSON.stringify({
          text: input.text,
          blocklist: input.blocklist,
          retentionHours: input.retentionHours,
        }),
      );
      for (const f of input.files) {
        form.append('files', new Blob([await readFile(f.path)]), f.name);
      }
      let res: Response;
      try {
        res = await fetch(new URL('/v1/jobs', baseUrl), {
          method: 'POST',
          headers: { ...auth, ...(requestId ? { 'X-Request-Id': requestId } : {}) },
          body: form,
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        throw new AppError(503, 'ANALYSIS_UNAVAILABLE', 'The analysis engine is unavailable.');
      }
      if (!res.ok)
        throw new AppError(502, 'ANALYSIS_ERROR', 'The analysis engine rejected the job.');
      return ((await res.json()) as { jobId: string }).jobId;
    },

    getJob: (jobId) =>
      call<JobStatus>('GET', `/v1/jobs/${encodeURIComponent(jobId)}`, undefined, 15_000),
    deleteJob: (jobId) => call<void>('DELETE', `/v1/jobs/${encodeURIComponent(jobId)}`),
    call: (method, path, body, t) => call(method, path, body, t),
  };
}
