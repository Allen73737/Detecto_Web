import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { metrics } from '../services/metrics.js';
import type { ErrorResponse } from '../types/api.js';

function limiter(windowMs: number, max: number, message: string): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(req, res) {
      metrics.inc('rate_limited');
      const body: ErrorResponse = {
        error: { code: 'RATE_LIMITED', message, requestId: req.id ?? null },
      };
      res.status(429).json(body);
    },
  });
}

/** Fair-use limit per client IP on all /api routes (in-memory store; see docs/security.md). */
export function fairUseLimiter(windowMs: number, max: number): RequestHandler {
  return limiter(windowMs, max, 'Too many requests. Please wait a moment and try again.');
}

/** Stricter per-IP limit for starting scans (the expensive operation). */
export function analyzeLimiter(windowMs: number, max: number): RequestHandler {
  return limiter(
    windowMs,
    max,
    `Fair-use limit reached (${max} scans per minute). Please wait a moment and try again.`,
  );
}
