import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { BINS, psi, psiMeaning } from '../lib/monitoring.js';
import { summarise } from '../lib/study.js';
import { ah, newId, nowIso } from '../lib/util.js';
import { audit } from '../services/audit.js';
import { runCleanup } from '../services/cleanup.js';
import { metrics } from '../services/metrics.js';
import type { Role, Scope } from '../types/domain.js';
import { ALL_SCOPES } from './account.js';
import { caseSummary } from './cases.js';
import type { Ctx } from './context.js';

const ReviewBody = z.object({
  decision: z.enum(['accepted', 'rejected']),
  note: z.string().max(500).optional(),
});

export function adminRouter(ctx: Ctx): Router {
  const r = Router();
  const analyst = ctx.auth.requireRole('analyst');
  const admin = ctx.auth.requireRole('admin');
  const { store, ai } = ctx;

  // ---------------------------------------------------------------- overview & monitoring
  r.get(
    '/overview',
    analyst,
    ah(async (_req, res) => {
      const [aiHealth, aggregates, pendingFeedback, pendingReports, proposed, users, keys, cases] =
        await Promise.all([
          ai.checkHealth(),
          store.aggregates.find({}, { limit: 14 }),
          store.feedback.count({ status: 'pending_review' }),
          store.communityReports.count({ status: 'pending_review' }),
          store.blacklist.count({ status: 'proposed' }),
          store.users.count(),
          store.apiKeys.count({ revoked: false }),
          store.cases.count(),
        ]);
      res.json({
        services: {
          gateway: 'up',
          aiService: aiHealth,
          database: store.health(),
          storeKind: store.kind,
        },
        queues: {
          pendingFeedback,
          pendingCommunityReports: pendingReports,
          proposedBlacklist: proposed,
        },
        counts: { users, activeApiKeys: keys, cases },
        trends: aggregates.sort((a, b) => a.date.localeCompare(b.date)),
        metrics: metrics.snapshot(),
      });
    }),
  );

  r.get(
    '/live',
    analyst,
    ah(async (_req, res) => {
      const scans = await store.scans.find({}, { limit: 50 });
      // Content-free monitor: status and stage only, no submitted data.
      res.json({
        items: scans.map((s) => ({
          id: s.id.slice(0, 8),
          createdAt: s.createdAt,
          status: s.status,
          stage: s.stage,
          files: s.inputSummary.files,
          textChars: s.inputSummary.textChars,
          via: s.apiKeyId ? 'api' : 'web',
        })),
      });
    }),
  );

  r.get('/metrics', analyst, (_req, res) => res.json(metrics.snapshot()));
  r.get('/metrics/prometheus', admin, (_req, res) => {
    res.type('text/plain').send(metrics.prometheus());
  });

  // ---------------------------------------------------------------- threat intel
  r.get(
    '/intel',
    analyst,
    ah(async (_req, res) => res.json(await ai.call('GET', '/v1/intel/status'))),
  );
  r.post(
    '/intel/refresh',
    admin,
    ah(async (req, res) => {
      const result = await ai.call('POST', '/v1/intel/refresh', {}, 120_000);
      await audit(store, req, 'intel.refresh', null, { result });
      res.json(result);
    }),
  );

  // ---------------------------------------------------------------- investigations
  r.get(
    '/cases',
    analyst,
    ah(async (_req, res) => {
      res.json({ items: (await store.cases.find({}, { limit: 500 })).map(caseSummary) });
    }),
  );

  // ---------------------------------------------------------------- users
  r.get(
    '/users',
    admin,
    ah(async (_req, res) => {
      const users = await store.users.find({}, { limit: 1000 });
      res.json({
        items: users.map((u) => ({
          id: u.id,
          email: u.email,
          role: u.role,
          disabled: u.disabled,
          orgId: u.orgId ?? null,
          createdAt: u.createdAt,
          lastLoginAt: u.lastLoginAt,
        })),
      });
    }),
  );
  r.post(
    '/users',
    admin,
    ah(async (req, res) => {
      const body = z
        .object({
          email: z.string().email(),
          password: z.string().min(10),
          role: z.enum(['user', 'analyst', 'admin']),
        })
        .parse(req.body);
      const u = await ctx.auth.register(body.email, body.password, body.role);
      await audit(store, req, 'user.create', u.id, { email: u.email, role: u.role });
      res.status(201).json({ id: u.id, email: u.email, role: u.role });
    }),
  );
  r.patch(
    '/users/:id',
    admin,
    ah(async (req, res) => {
      const body = z
        .object({
          role: z.enum(['user', 'analyst', 'admin']).optional(),
          disabled: z.boolean().optional(),
          orgId: z.string().min(1).max(64).nullable().optional(),
        })
        .parse(req.body);
      if (body.orgId && !(await store.orgs.get(body.orgId)))
        throw new AppError(404, 'NOT_FOUND', 'Organisation not found.');
      if (req.params.id === req.user!.id && (body.disabled || (body.role && body.role !== 'admin')))
        throw new AppError(409, 'SELF_LOCKOUT', 'You cannot demote or disable your own account.');
      const u = await store.users.update(
        req.params.id!,
        body as { role?: Role; disabled?: boolean; orgId?: string | null },
      );
      if (!u) throw new AppError(404, 'NOT_FOUND', 'User not found.');
      await audit(store, req, 'user.update', u.id, body);
      res.json({
        id: u.id,
        email: u.email,
        role: u.role,
        disabled: u.disabled,
        orgId: u.orgId ?? null,
      });
    }),
  );

  // ---------------------------------------------------------------- organisations
  r.get(
    '/orgs',
    admin,
    ah(async (_req, res) => {
      const orgs = await store.orgs.find({}, { limit: 500 });
      const items = await Promise.all(
        orgs.map(async (o) => ({
          id: o.id,
          name: o.name,
          createdAt: o.createdAt,
          members: await store.users.count({ orgId: o.id }),
          sharedCases: await store.cases.count({ ownerOrgId: o.id }),
        })),
      );
      res.json({ items });
    }),
  );
  r.post(
    '/orgs',
    admin,
    ah(async (req, res) => {
      const { name } = z.object({ name: z.string().trim().min(2).max(80) }).parse(req.body);
      const existing = await store.orgs.find({}, { limit: 500 });
      if (existing.some((o) => o.name.toLowerCase() === name.toLowerCase()))
        throw new AppError(409, 'CONFLICT', 'An organisation with that name already exists.');
      const org = await store.orgs.insert({
        id: newId(),
        createdAt: nowIso(),
        name,
        createdBy: req.user!.id,
      });
      await audit(store, req, 'org.create', org.id, { name });
      res.status(201).json({ id: org.id, name: org.name, createdAt: org.createdAt });
    }),
  );
  r.delete(
    '/orgs/:id',
    admin,
    ah(async (req, res) => {
      const org = await store.orgs.get(req.params.id!);
      if (!org) throw new AppError(404, 'NOT_FOUND', 'Organisation not found.');
      // Members leave the organisation; shared cases go back to their creators only.
      for (const u of await store.users.find({ orgId: org.id }, { limit: 10_000 }))
        await store.users.update(u.id, { orgId: null });
      for (const c of await store.cases.find({ ownerOrgId: org.id }, { limit: 10_000 }))
        await store.cases.update(c.id, { ownerOrgId: null });
      await store.orgs.delete(org.id);
      await audit(store, req, 'org.delete', org.id, { name: org.name });
      res.status(204).end();
    }),
  );

  // ---------------------------------------------------------------- review queues
  r.get(
    '/feedback',
    analyst,
    ah(async (req, res) => {
      const status = z
        .enum(['pending_review', 'accepted', 'rejected'])
        .default('pending_review')
        .parse(req.query.status);
      res.json({ items: await store.feedback.find({ status }, { limit: 500 }) });
    }),
  );
  r.post(
    '/feedback/:id/review',
    analyst,
    ah(async (req, res) => {
      const { decision } = ReviewBody.parse(req.body);
      const f = await store.feedback.update(req.params.id!, {
        status: decision,
        reviewedBy: req.user!.email,
      });
      if (!f) throw new AppError(404, 'NOT_FOUND', 'Feedback not found.');
      await audit(store, req, 'feedback.review', f.id, { decision });
      res.json(f);
    }),
  );
  // Export of REVIEWED feedback as a retraining candidate set (never automatic retraining).
  r.get(
    '/feedback/export',
    admin,
    ah(async (req, res) => {
      const rows = await store.feedback.find({ status: 'accepted' }, { limit: 10_000 });
      await audit(store, req, 'feedback.export', null, { rows: rows.length });
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="reviewed-feedback.csv"');
      const esc = (s: string | null) => `"${(s ?? '').replace(/"/g, '""')}"`;
      res.send(
        ['reportId,rating,reportVerdict,reportCategory,comment,reviewedBy']
          .concat(
            rows.map((f) =>
              [f.reportId, f.rating, f.reportVerdict, f.reportCategory, f.comment, f.reviewedBy]
                .map(esc)
                .join(','),
            ),
          )
          .join('\n'),
      );
    }),
  );

  r.get(
    '/community-reports',
    analyst,
    ah(async (req, res) => {
      const status = z
        .enum(['pending_review', 'accepted', 'rejected'])
        .default('pending_review')
        .parse(req.query.status);
      res.json({ items: await store.communityReports.find({ status }, { limit: 500 }) });
    }),
  );
  r.post(
    '/community-reports/:id/review',
    analyst,
    ah(async (req, res) => {
      const { decision, note } = ReviewBody.parse(req.body);
      const cr = await store.communityReports.get(req.params.id!);
      if (!cr) throw new AppError(404, 'NOT_FOUND', 'Report not found.');
      if (cr.status !== 'pending_review')
        throw new AppError(409, 'ALREADY_REVIEWED', 'Already reviewed.');
      await store.communityReports.update(cr.id, {
        status: decision,
        reviewedBy: req.user!.email,
        reviewNote: note ?? null,
      });
      let entryId: string | null = null;
      if (decision === 'accepted') {
        const text = [cr.text, cr.url].filter(Boolean).join('\n');
        const { entities } = await ai.call<{ entities: { type: string; value: string }[] }>(
          'POST',
          '/v1/entities',
          { text },
        );
        entryId = newId();
        await store.scamEntries.insert({
          id: entryId,
          createdAt: nowIso(),
          text,
          category: cr.category,
          source: 'community_report',
          sourceId: cr.id,
          approvedBy: req.user!.email,
          entities,
        });
      }
      await audit(store, req, 'community_report.review', cr.id, { decision, entryId });
      res.json({ status: decision, scamEntryId: entryId });
    }),
  );

  // ---------------------------------------------------------------- scam database
  r.get(
    '/scam-entries',
    analyst,
    ah(async (_req, res) => res.json({ items: await store.scamEntries.find({}, { limit: 2000 }) })),
  );
  r.delete(
    '/scam-entries/:id',
    analyst,
    ah(async (req, res) => {
      if (!(await store.scamEntries.delete(req.params.id!)))
        throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
      await audit(store, req, 'scam_entry.delete', req.params.id!);
      res.status(204).end();
    }),
  );

  // ---------------------------------------------------------------- blacklist (two-person review)
  r.get(
    '/blacklist',
    analyst,
    ah(async (req, res) => {
      const status = z.enum(['proposed', 'active', 'rejected']).optional().parse(req.query.status);
      res.json({ items: await store.blacklist.find(status ? { status } : {}, { limit: 5000 }) });
    }),
  );
  r.post(
    '/blacklist',
    analyst,
    ah(async (req, res) => {
      const body = z
        .object({
          type: z.enum(['domain', 'url', 'upi', 'phone', 'email']),
          value: z
            .string()
            .trim()
            .min(3)
            .max(500)
            .transform((v) => v.toLowerCase()),
          reason: z.string().trim().min(5).max(500),
        })
        .parse(req.body);
      const doc = {
        id: newId(),
        createdAt: nowIso(),
        ...body,
        status: 'proposed' as const,
        proposedBy: req.user!.email,
        reviewedBy: null,
        reviewedAt: null,
      };
      await store.blacklist.insert(doc);
      await audit(store, req, 'blacklist.propose', doc.id, body);
      res.status(201).json(doc);
    }),
  );
  r.post(
    '/blacklist/:id/review',
    analyst,
    ah(async (req, res) => {
      const { decision } = ReviewBody.parse(req.body);
      const entry = await store.blacklist.get(req.params.id!);
      if (!entry) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
      if (entry.proposedBy === req.user!.email)
        throw new AppError(409, 'SELF_REVIEW', 'A different reviewer must approve this entry.');
      const updated = await store.blacklist.update(entry.id, {
        status: decision === 'accepted' ? 'active' : 'rejected',
        reviewedBy: req.user!.email,
        reviewedAt: nowIso(),
      });
      await audit(store, req, 'blacklist.review', entry.id, { decision });
      res.json(updated);
    }),
  );
  r.delete(
    '/blacklist/:id',
    admin,
    ah(async (req, res) => {
      if (!(await store.blacklist.delete(req.params.id!)))
        throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
      await audit(store, req, 'blacklist.delete', req.params.id!);
      res.status(204).end();
    }),
  );

  // ---------------------------------------------------------------- usability study results
  r.get(
    '/study',
    analyst,
    ah(async (_req, res) => {
      const items = await store.studyResponses.find({}, { limit: 5000 });
      res.json({
        ...summarise(
          items.map((i) => ({ ...i, tasks: i.tasks as Record<string, 'correct' | 'incorrect'> })),
        ),
        devices: items.reduce<Record<string, number>>(
          (a, i) => ((a[i.device] = (a[i.device] ?? 0) + 1), a),
          {},
        ),
        responses: items.map(({ sus, helpful, trust, tasks, experience, device }) => ({
          sus,
          helpful,
          trust,
          tasks,
          experience,
          device,
        })),
      });
    }),
  );

  // ---------------------------------------------------------------- model monitoring (drift)
  r.get(
    '/monitoring',
    analyst,
    ah(async (_req, res) => {
      const [aggs, models] = await Promise.all([
        store.aggregates.find({}, { limit: 30 }),
        ai.call<{
          fraudModel: { version: string; test?: { calibration_curve?: { n: number }[] } } | null;
        }>('GET', '/v1/models'),
      ]);
      const reference = (models.fraudModel?.test?.calibration_curve ?? []).map((b) => b.n);
      const current = Array<number>(BINS).fill(0);
      for (const a of aggs) a.fraudHistogram?.forEach((n, i) => (current[i]! += n));
      const scored = current.reduce((s, v) => s + v, 0);
      const value = reference.length === BINS && scored > 0 ? psi(reference, current) : null;
      res.json({
        model: models.fraudModel?.version ?? null,
        days: aggs.length,
        scored,
        reference,
        current,
        psi: value === null ? null : Math.round(value * 1000) / 1000,
        meaning: value === null ? null : psiMeaning(value),
        uncertainShare: scored
          ? Math.round(((current[4]! + current[5]!) / scored) * 1000) / 1000
          : null,
        note:
          scored < 100
            ? 'Fewer than 100 scored messages: the comparison is not yet meaningful.'
            : 'PSI below 0.1 is stable, 0.1 to 0.25 a moderate shift, above 0.25 a large shift that calls for checking recent reports and retraining.',
      });
    }),
  );

  // ---------------------------------------------------------------- models / evaluation / datasets
  r.get(
    '/models',
    analyst,
    ah(async (_req, res) => res.json(await ai.call('GET', '/v1/models'))),
  );
  r.post(
    '/models/evaluate',
    analyst,
    ah(async (req, res) => {
      const result = await ai.call('POST', '/v1/models/evaluate', {}, 120_000);
      await audit(store, req, 'model.evaluate', null, {});
      res.json(result);
    }),
  );
  r.get(
    '/datasets',
    analyst,
    ah(async (_req, res) => res.json(await ai.call('GET', '/v1/datasets'))),
  );
  r.get(
    '/experiments',
    analyst,
    ah(async (_req, res) => res.json(await ai.call('GET', '/v1/experiments'))),
  );
  r.get(
    '/fusion',
    analyst,
    ah(async (_req, res) => res.json(await ai.call('GET', '/v1/fusion/config'))),
  );

  // ---------------------------------------------------------------- API & extension keys
  r.get(
    '/api-keys',
    admin,
    ah(async (_req, res) => {
      const keys = await store.apiKeys.find({}, { limit: 2000 });
      res.json({
        items: keys.map(({ hash: _h, webhookSecret: _s, ...k }) => ({
          ...k,
          hasWebhook: !!k.webhookUrl,
        })),
      });
    }),
  );
  r.patch(
    '/api-keys/:id',
    admin,
    ah(async (req, res) => {
      const body = z
        .object({
          revoked: z.boolean().optional(),
          rateLimitPerMin: z.number().int().min(1).max(600).optional(),
          scopes: z.array(z.enum(ALL_SCOPES as [Scope, ...Scope[]])).optional(),
        })
        .parse(req.body);
      const k = await store.apiKeys.update(req.params.id!, body);
      if (!k) throw new AppError(404, 'NOT_FOUND', 'Key not found.');
      await audit(store, req, 'api_key.update', k.id, body);
      res.json({
        id: k.id,
        revoked: k.revoked,
        rateLimitPerMin: k.rateLimitPerMin,
        scopes: k.scopes,
      });
    }),
  );

  // ---------------------------------------------------------------- privacy center
  r.get('/privacy', admin, (_req, res) =>
    res.json({
      retention: {
        scansAndReportsHours: ctx.env.RETENTION_HOURS,
        casesDays: ctx.env.CASE_RETENTION_DAYS,
        uploads: 'deleted immediately after processing (+15 min orphan sweep)',
        feedbackDays: 90,
        communityReportsDays: 60,
        auditLogDays: 365,
      },
      storage: ctx.store.kind,
      externalServices: [
        'Target websites (only the submitted URL, when live checks are enabled)',
        'DNS resolver and rdap.org (domain names)',
        'Optional, key-gated: Google Safe Browsing, VirusTotal, AbuseIPDB, Spamhaus DBL',
        'Optional LLM explainer (redacted findings only), off by default',
      ],
    }),
  );
  r.post(
    '/privacy/purge-expired',
    admin,
    ah(async (req, res) => {
      const result = await runCleanup(store, ctx.env.UPLOAD_DIR, ctx.logger);
      await audit(store, req, 'privacy.purge_expired', null, result);
      res.json(result);
    }),
  );
  r.delete(
    '/privacy/reports/:id',
    admin,
    ah(async (req, res) => {
      const rep = await store.reports.get(req.params.id!);
      if (rep) await store.scans.delete(rep.scanId);
      const deleted = await store.reports.delete(req.params.id!);
      await audit(store, req, 'privacy.delete_report', req.params.id!, { deleted });
      res.json({ deleted });
    }),
  );

  // ---------------------------------------------------------------- audit log
  r.get(
    '/audit',
    admin,
    ah(async (_req, res) => res.json({ items: await store.auditLogs.find({}, { limit: 1000 }) })),
  );

  return r;
}
