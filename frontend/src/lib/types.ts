// Mirrors of the shared contract. Source of truth: backend/ai-service/app/schemas/.
// The gateway's health shape is mirrored from backend/gateway/src/types/api.ts.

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
  dependencies: {
    aiService: DependencyHealth;
    database: DependencyHealth;
  };
}
