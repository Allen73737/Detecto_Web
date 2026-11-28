// The only module that calls the gateway. The browser never calls the AI service.
import type { ErrorResponse, GatewayHealthResponse } from './types';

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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, init);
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
  return (await res.json()) as T;
}

export const api = {
  health: (signal?: AbortSignal) => request<GatewayHealthResponse>('/health', { signal }),
};
