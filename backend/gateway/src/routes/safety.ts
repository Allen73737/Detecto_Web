import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { ah } from '../lib/util.js';
import type { Ctx } from './context.js';

// Only the first 5 hex characters of a SHA-1 hash are accepted (k-anonymity). The browser hashes
// the password locally; neither the password nor its full hash ever reaches the gateway.
const RangeBody = z.object({ prefix: z.string().regex(/^[0-9a-f]{5}$/i) });

/**
 * Proxy for the free, keyless Have I Been Pwned "Pwned Passwords" range API. POST keeps the
 * prefix out of URLs and therefore out of access logs. Padding entries (count 0) are dropped.
 */
export function safetyRouter(ctx: Ctx): Router {
  const r = Router();

  r.post(
    '/safety/pwned-range',
    ah(async (req, res) => {
      if (!ctx.env.PWNED_PASSWORDS_ENABLED)
        throw new AppError(
          503,
          'FEATURE_DISABLED',
          'Breached-password checking is turned off on this instance.',
        );
      const parsed = RangeBody.safeParse(req.body);
      if (!parsed.success)
        throw new AppError(
          422,
          'INVALID_PREFIX',
          'Send the first 5 hex characters of a SHA-1 hash.',
        );
      const prefix = parsed.data.prefix.toUpperCase();
      let upstream: Response;
      try {
        upstream = await fetch(
          `${ctx.env.PWNED_PASSWORDS_URL.replace(/\/+$/, '')}/range/${prefix}`,
          {
            headers: { 'Add-Padding': 'true', 'User-Agent': 'Detecto-gateway' },
            signal: AbortSignal.timeout(6000),
          },
        );
      } catch {
        throw new AppError(
          502,
          'UPSTREAM_UNAVAILABLE',
          'The breach database could not be reached.',
        );
      }
      if (!upstream.ok)
        throw new AppError(
          502,
          'UPSTREAM_UNAVAILABLE',
          'The breach database could not be reached.',
        );
      const body = await upstream.text();
      const entries: [string, number][] = [];
      for (const line of body.split(/\r?\n/)) {
        const [suffix, count] = line.trim().split(':');
        const n = Number(count);
        if (suffix && /^[0-9A-F]{35}$/i.test(suffix) && n > 0)
          entries.push([suffix.toUpperCase(), n]);
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ prefix, source: 'Have I Been Pwned — Pwned Passwords', entries });
    }),
  );

  return r;
}
