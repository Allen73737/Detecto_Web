import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { uploadMiddleware } from '../middleware/uploadValidation.js';
import { rateStore } from '../lib/redisRateStore.js';
import { addHours, ah, newId, nowIso, redactText } from '../lib/util.js';
import type { ErrorResponse } from '../types/api.js';
import { casesRouter } from './cases.js';
import type { Ctx } from './context.js';
import { lookupDomain } from './intel.js';
import { getReportFor, readAnalyzeInput, scanView } from './scan.js';

/**
 * Detecto API (key-authenticated). Kind-specific endpoints exist for developer convenience;
 * the engine still recognises content itself, so a mislabelled upload is handled correctly.
 */
export function developerApiRouter(ctx: Ctx): Router {
  const r = Router();
  const { auth, store } = ctx;

  // Per-key rate limit, using each key's configured limit.
  const perKey: RequestHandler = rateLimit({
    windowMs: 60_000,
    limit: (req) => req.apiKey?.rateLimitPerMin ?? 10,
    keyGenerator: (req) => `key:${req.apiKey?.id ?? req.ip}`,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: rateStore('apikey'),
    passOnStoreError: true,
    handler(req, res) {
      const body: ErrorResponse = {
        error: {
          code: 'RATE_LIMITED',
          message: 'API key rate limit exceeded.',
          requestId: req.id ?? null,
        },
      };
      res.status(429).json(body);
    },
  });

  const analyze = ah(async (req, res) => {
    const input = readAnalyzeInput(ctx, req);
    const scan = await ctx.orch.start({
      ...input,
      sessionHash: null,
      apiKeyId: req.apiKey!.id,
      requestId: req.id,
    });
    if (req.query.wait === 'true') {
      const done = await ctx.orch.waitFor(scan.id, 25_000);
      if (done?.status === 'done' && done.reportId) {
        const rep = await store.reports.get(done.reportId);
        return res.status(200).json({ scan: scanView(done), report: rep?.report ?? null });
      }
      return res.status(202).json({ scan: done ? scanView(done) : scanView(scan) });
    }
    res.status(202).json({ scanId: scan.id });
  });

  for (const kind of ['text', 'url', 'image', 'qr', 'email', 'document']) {
    r.post(
      `/analyze/${kind}`,
      auth.requireApiKey('analyze'),
      perKey,
      ...uploadMiddleware(ctx.env),
      analyze,
    );
  }

  r.get(
    '/api/scans/:id',
    auth.requireApiKey('reports:read'),
    perKey,
    ah(async (req, res) => {
      const scan = await store.scans.get(req.params.id!);
      if (!scan || scan.apiKeyId !== req.apiKey!.id)
        throw new AppError(404, 'NOT_FOUND', 'Scan not found.');
      res.json(scanView(scan));
    }),
  );

  r.get(
    '/api/reports/:id',
    auth.requireApiKey('reports:read'),
    perKey,
    ah(async (req, res) => {
      const doc = await getReportFor(ctx, req.params.id!);
      if (doc.apiKeyId !== req.apiKey!.id)
        throw new AppError(404, 'NOT_FOUND', 'Report not found.');
      res.json(doc.report);
    }),
  );

  r.get(
    '/api/history',
    auth.requireApiKey('history:read'),
    perKey,
    ah(async (req, res) => {
      const docs = await store.reports.find({ apiKeyId: req.apiKey!.id }, { limit: 200 });
      res.json({
        items: docs.map((d) => ({
          reportId: d.id,
          scanId: d.scanId,
          createdAt: d.createdAt,
          verdict: d.report.verdict,
          riskScore: d.report.riskScore,
          category: d.report.category.primary,
        })),
      });
    }),
  );

  r.post(
    '/api/feedback',
    auth.requireApiKey('feedback:write'),
    perKey,
    ah(async (req, res) => {
      const body = z
        .object({
          reportId: z.string().uuid(),
          rating: z.enum(['correct', 'incorrect', 'unsure']),
          comment: z.string().max(1000).default(''),
        })
        .parse(req.body);
      await store.feedback.insert({
        id: newId(),
        createdAt: nowIso(),
        expiresAt: addHours(24 * 90),
        ...body,
        comment: redactText(body.comment),
        status: 'pending_review',
        reviewedBy: null,
        reportVerdict: null,
        reportCategory: null,
      });
      res.status(201).json({ status: 'pending_review' });
    }),
  );

  r.get(
    '/api/domains/:domain',
    auth.requireApiKey('domains:read'),
    perKey,
    ah(async (req, res) => res.json(await lookupDomain(ctx, req.params.domain!))),
  );

  // Investigations: the same case engine, owned by the API key.
  const cases = casesRouter(ctx);
  r.use(
    '/investigations',
    auth.requireApiKey('investigations'),
    perKey,
    (req, _res, next) => {
      req.url = `/cases${req.url === '/' ? '' : req.url}`;
      next();
    },
    cases,
  );

  return r;
}
