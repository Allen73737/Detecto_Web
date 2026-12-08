import cors from 'cors';
import helmet from 'helmet';
import type { RequestHandler } from 'express';

export function securityHeaders(): RequestHandler {
  return helmet();
}

/** Strict allow-list CORS. Requests without an Origin header (curl, health probes) are allowed. */
export function strictCors(allowedOrigins: string[]): RequestHandler {
  return cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.includes(origin));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'X-Request-Id',
      'X-Detecto-Session',
      'Authorization',
      'X-API-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    maxAge: 600,
  });
}
