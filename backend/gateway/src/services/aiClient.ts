import type { DependencyHealth } from '../types/api.js';

export interface AiClient {
  checkHealth(requestId?: string): Promise<DependencyHealth>;
}

/** HTTP client for the internal AI service. The browser never calls the AI service directly. */
export function createAiClient(baseUrl: string, timeoutMs: number): AiClient {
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
  };
}
