import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { rateStore } from '../lib/redisRateStore.js';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { validateTargetUrl } from '../lib/ssrfGuard.js';
import { ah, randomToken } from '../lib/util.js';
import type { Scope } from '../types/domain.js';
import type { Ctx } from './context.js';

const Credentials = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(200),
});
export const ALL_SCOPES: Scope[] = [
  'analyze',
  'reports:read',
  'history:read',
  'investigations',
  'domains:read',
  'feedback:write',
];

export function accountRouter(ctx: Ctx): Router {
  const r = Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: rateStore('login'),
    passOnStoreError: true,
  });

  r.post(
    '/auth/register',
    loginLimiter,
    ah(async (req, res) => {
      if (!ctx.env.ALLOW_REGISTRATION)
        throw new AppError(403, 'REGISTRATION_CLOSED', 'Registration is disabled on this server.');
      const { email, password } = Credentials.parse(req.body);
      const user = await ctx.auth.register(email, password, 'user');
      res.status(201).json({ id: user.id, email: user.email, role: user.role });
    }),
  );

  r.post(
    '/auth/login',
    loginLimiter,
    ah(async (req, res) => {
      const { email, password } = z
        .object({ email: z.string(), password: z.string() })
        .parse(req.body);
      res.json(await ctx.auth.login(email, password));
    }),
  );

  r.get(
    '/auth/me',
    ctx.auth.requireRole('user'),
    ah(async (req, res) => {
      const org = req.user!.orgId ? await ctx.store.orgs.get(req.user!.orgId) : null;
      res.json({ ...req.user, org: org ? { id: org.id, name: org.name } : null });
    }),
  );

  // Developer self-service API keys (Detecto API, Phase 8)
  r.get(
    '/developer/keys',
    ctx.auth.requireRole('user'),
    ah(async (req, res) => {
      const keys = await ctx.store.apiKeys.find({ ownerUserId: req.user!.id });
      res.json({
        items: keys.map((k) => ({
          id: k.id,
          name: k.name,
          prefix: k.prefix,
          scopes: k.scopes,
          rateLimitPerMin: k.rateLimitPerMin,
          revoked: k.revoked,
          createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt,
          webhookUrl: k.webhookUrl,
          kind: k.kind,
        })),
      });
    }),
  );

  r.post(
    '/developer/keys',
    ctx.auth.requireRole('user'),
    ah(async (req, res) => {
      const body = z
        .object({
          name: z.string().trim().min(1).max(60),
          scopes: z
            .array(z.enum(ALL_SCOPES as [Scope, ...Scope[]]))
            .min(1)
            .default(['analyze', 'reports:read']),
          kind: z.enum(['api', 'extension']).default('api'),
        })
        .parse(req.body);
      const active = (await ctx.store.apiKeys.find({ ownerUserId: req.user!.id, revoked: false }))
        .length;
      if (active >= 10) throw new AppError(409, 'KEY_LIMIT', 'At most 10 active keys per account.');
      const { key, doc } = await ctx.auth.createApiKey(
        req.user!.id,
        body.name,
        body.scopes,
        30,
        body.kind,
      );
      // The full key is shown exactly once; only its SHA-256 hash is stored.
      res.status(201).json({
        id: doc.id,
        key,
        prefix: doc.prefix,
        scopes: doc.scopes,
        rateLimitPerMin: doc.rateLimitPerMin,
      });
    }),
  );

  r.post(
    '/developer/keys/:id/webhook',
    ctx.auth.requireRole('user'),
    ah(async (req, res) => {
      const key = await ctx.store.apiKeys.get(req.params.id!);
      if (!key || key.ownerUserId !== req.user!.id)
        throw new AppError(404, 'NOT_FOUND', 'Key not found.');
      const { url } = z.object({ url: z.string().url().max(2000).nullable() }).parse(req.body);
      if (url) {
        try {
          validateTargetUrl(url);
        } catch (e) {
          throw new AppError(
            422,
            'WEBHOOK_URL_REJECTED',
            `Webhook URL rejected: ${(e as Error).message}.`,
          );
        }
      }
      const secret = url ? randomToken(24) : null;
      await ctx.store.apiKeys.update(key.id, { webhookUrl: url, webhookSecret: secret });
      res.json({
        webhookUrl: url,
        webhookSecret: secret,
        note: 'Verify X-Detecto-Signature: sha256=HMAC(secret, body).',
      });
    }),
  );

  r.delete(
    '/developer/keys/:id',
    ctx.auth.requireRole('user'),
    ah(async (req, res) => {
      const key = await ctx.store.apiKeys.get(req.params.id!);
      if (!key || key.ownerUserId !== req.user!.id)
        throw new AppError(404, 'NOT_FOUND', 'Key not found.');
      await ctx.store.apiKeys.update(key.id, { revoked: true });
      res.status(204).end();
    }),
  );

  return r;
}
