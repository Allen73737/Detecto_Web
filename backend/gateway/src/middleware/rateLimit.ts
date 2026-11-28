import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';
import type { ErrorResponse } from '../types/api.js';

/** Fair-use limit per client IP (in-memory store; documented in docs/security.md). */
export function fairUseLimiter(windowMs: number, max: number): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(req, res) {
      const body: ErrorResponse = {
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
          requestId: req.id ?? null,
        },
      };
      res.status(429).json(body);
    },
  });
}
