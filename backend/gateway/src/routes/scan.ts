import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { uploadMiddleware } from '../middleware/uploadValidation.js';
import { addHours, ah, newId, nowIso, redactText } from '../lib/util.js';
import { renderReportPdf } from '../services/pdfReport.js';
import type { ReportDoc, ScanDoc } from '../types/domain.js';
import type { Ctx } from './context.js';

export function scanView(s: ScanDoc) {
  return {
    id: s.id,
    status: s.status,
    stage: s.stage,
    progress: s.progress,
    detail: s.detail ?? null,
    reportId: s.reportId,
    error: s.error,
    createdAt: s.createdAt,
  };
}

export function readAnalyzeInput(ctx: Ctx, req: Request) {
  const raw = typeof req.body?.text === 'string' ? (req.body.text as string) : '';
  const url = typeof req.body?.url === 'string' ? (req.body.url as string) : '';
  const text = [raw, url]
    .filter((s) => s.trim())
    .join('\n')
    .trim();
  if (text.length > ctx.env.MAX_TEXT_CHARS)
    throw new AppError(
      413,
      'TEXT_TOO_LONG',
      `Text must be at most ${ctx.env.MAX_TEXT_CHARS.toLocaleString('en')} characters.`,
    );
  const files = req.validatedFiles ?? [];
  if (!text && files.length === 0)
    throw new AppError(422, 'NOTHING_TO_ANALYZE', 'Paste some text or a link, or add a file.');
  return { text: text || undefined, files: files.map((f) => ({ name: f.name, path: f.path })) };
}

export async function getReportFor(ctx: Ctx, id: string): Promise<ReportDoc> {
  const doc = await ctx.store.reports.get(id);
  if (!doc) throw new AppError(404, 'NOT_FOUND', 'Report not found or expired.');
  return doc;
}

const FeedbackBody = z.object({
  reportId: z.string().uuid(),
  rating: z.enum(['correct', 'incorrect', 'unsure']),
  comment: z.string().max(1000).optional().default(''),
});

function formatReportText(doc: ReportDoc): string {
  const r = doc.report;
  const lines = [
    `Detecto Analysis Report ${doc.id.slice(0, 8)}`,
    `Created: ${r.createdAt}`,
    `Expires: ${r.expiresAt}`,
    `Verdict: ${r.verdict}`,
    `Risk score: ${r.riskScore === null ? 'n/a' : `${Math.round(r.riskScore)} / 100`} (heuristic, not a probability)`,
    `Fraud probability: ${r.fraudProbability === null ? 'not available' : `${Math.round(r.fraudProbability * 100)}%`}`,
    `Category: ${r.category.primary}`,
    '',
    'Summary:',
    r.executiveSummary,
    '',
    `Findings (${r.findings.length}):`,
    ...r.findings.map((f) => `- [${f.severity}] ${f.title}: ${f.description}`),
    '',
    `Recommended actions (${r.recommendedActions.length}):`,
    ...r.recommendedActions.map((a, i) => `${i + 1}. [${a.priority}] ${a.action}`),
  ];
  return lines.join('\n');
}

export function scanRouter(ctx: Ctx, analyzeLimiter: import('express').RequestHandler): Router {
  const r = Router();

  // The user never selects a content type: Detecto recognises it.
  r.post(
    '/analyze',
    analyzeLimiter,
    ...uploadMiddleware(ctx.env),
    ah(async (req, res) => {
      const input = readAnalyzeInput(ctx, req);
      const scan = await ctx.orch.start({
        ...input,
        sessionHash: req.sessionHash ?? null,
        apiKeyId: null,
        requestId: req.id,
      });
      res.status(202).json({ scanId: scan.id });
    }),
  );

  r.get(
    '/scans/:id',
    ah(async (req, res) => {
      const scan = await ctx.store.scans.get(req.params.id!);
      if (!scan) throw new AppError(404, 'NOT_FOUND', 'Scan not found or expired.');
      res.setHeader('Cache-Control', 'no-store');
      res.json(scanView(scan));
    }),
  );

  // Report IDs are random UUIDs acting as capability links (no account needed).
  r.get(
    '/reports/:id',
    ah(async (req, res) => {
      const doc = await getReportFor(ctx, req.params.id!);
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(doc.report);
    }),
  );

  r.get(
    '/reports/:id/pdf',
    ah(async (req, res) => {
      const doc = await getReportFor(ctx, req.params.id!);
      const pdf = await renderReportPdf(doc.report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="detecto-report-${doc.id.slice(0, 8)}.pdf"`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdf);
    }),
  );

  r.get(
    '/reports/:id/export',
    ah(async (req, res) => {
      const format = z.enum(['json', 'txt']).default('json').parse(req.query.format);
      const doc = await getReportFor(ctx, req.params.id!);
      const shortId = doc.id.slice(0, 8);
      res.setHeader('Cache-Control', 'private, no-store');
      if (format === 'txt') {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="detecto-report-${shortId}.txt"`,
        );
        res.send(formatReportText(doc));
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="detecto-report-${shortId}.json"`);
      res.send(JSON.stringify(doc.report, null, 2));
    }),
  );

  r.delete(
    '/reports/:id',
    ah(async (req, res) => {
      const doc = await getReportFor(ctx, req.params.id!);
      const owner =
        (req.sessionHash && doc.sessionHash === req.sessionHash) ||
        (req.apiKey && doc.apiKeyId === req.apiKey.id);
      if (!owner)
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only the session that created this report can delete it.',
        );
      await ctx.store.reports.delete(doc.id);
      await ctx.store.scans.delete(doc.scanId);
      res.status(204).end();
    }),
  );

  // Feedback goes to a human review queue only; never straight into training data.
  r.post(
    '/feedback',
    ah(async (req, res) => {
      const body = FeedbackBody.parse(req.body);
      const rep = await ctx.store.reports.get(body.reportId);
      await ctx.store.feedback.insert({
        id: newId(),
        createdAt: nowIso(),
        expiresAt: addHours(24 * 90),
        reportId: body.reportId,
        rating: body.rating,
        comment: redactText(body.comment),
        status: 'pending_review',
        reviewedBy: null,
        reportVerdict: rep?.report.verdict ?? null,
        reportCategory: rep?.report.category.primary ?? null,
      });
      res.status(201).json({ status: 'pending_review' });
    }),
  );

  // Server-side history for the anonymous session (the UI merges this with localStorage).
  r.get(
    '/history',
    ah(async (req, res) => {
      if (!req.sessionHash)
        throw new AppError(400, 'SESSION_REQUIRED', 'Missing X-Detecto-Session header.');
      const reports = await ctx.store.reports.find(
        { sessionHash: req.sessionHash },
        { limit: 100 },
      );
      res.json({
        items: reports.map((d) => ({
          reportId: d.id,
          scanId: d.scanId,
          createdAt: d.createdAt,
          expiresAt: d.expiresAt,
          verdict: d.report.verdict,
          riskScore: d.report.riskScore,
          category: d.report.category.primary,
        })),
      });
    }),
  );

  // Lets the user wipe all server-side reports/scans owned by this anonymous session.
  r.delete(
    '/history',
    ah(async (req, res) => {
      if (!req.sessionHash)
        throw new AppError(400, 'SESSION_REQUIRED', 'Missing X-Detecto-Session header.');
      // Every report and scan of this session (scans include ones that never produced a report)
      const deleted = await ctx.store.reports.deleteWhere({ sessionHash: req.sessionHash });
      await ctx.store.scans.deleteWhere({ sessionHash: req.sessionHash });
      res.json({ deleted });
    }),
  );

  return r;
}
