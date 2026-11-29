import rateLimit from 'express-rate-limit';
import type { Request, RequestHandler } from 'express';
import { metrics } from '../services/metrics.js';
import type { ErrorResponse } from '../types/api.js';

function limiter(
  windowMs: number,
  max: number,
  message: string,
  skip?: (req: Request) => boolean,
): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip,
    handler(req, res) {
      metrics.inc('rate_limited');
      const body: ErrorResponse = {
        error: { code: 'RATE_LIMITED', message, requestId: req.id ?? null },
      };
      res.status(429).json(body);
    },
  });
}

/** Scan-status polling (cheap reads) has its own, more generous budget. */
const isStatusPoll = (req: Request) =>
  req.method === 'GET' && /^\/api\/v1\/scans\/[^/]+$/.test(req.originalUrl.split('?')[0]!);

/** Fair-use limit per client IP on all /api routes (in-memory store; see docs/security.md). */
export function fairUseLimiter(windowMs: number, max: number): RequestHandler {
  return limiter(
    windowMs,
    max,
    'Too many requests. Please wait a moment and try again.',
    isStatusPoll,
  );
}

/** Limit for scan-status polling: a scan is polled roughly every 0.7 s by the UI. */
export function pollLimiter(windowMs: number, max = 600): RequestHandler {
  return limiter(
    windowMs,
    max,
    'Too many status requests. Please wait a moment.',
    (req) => !isStatusPoll(req),
  );
}

/** Stricter per-IP limit for starting scans (the expensive operation). */
export function analyzeLimiter(windowMs: number, max: number): RequestHandler {
  return limiter(
    windowMs,
    max,
    `Fair-use limit reached (${max} scans per minute). Please wait a moment and try again.`,
  );
}
