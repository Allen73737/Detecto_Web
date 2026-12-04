import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { addHours, ah, newId, nowIso, redactText } from '../lib/util.js';
import { buildComplaint } from '../services/complaint.js';
import type { CaseDoc } from '../types/domain.js';
import type { Ctx } from './context.js';

const STATUSES = ['new', 'in_progress', 'needs_review', 'resolved', 'archived'] as const;
const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

const CreateBody = z.object({
  title: z.string().trim().min(1).max(140),
  priority: z.enum(PRIORITIES).default('medium'),
});
const PatchBody = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
});

function isStaff(req: Request) {
  return req.user?.role === 'analyst' || req.user?.role === 'admin';
}

export function canAccess(req: Request, c: CaseDoc): boolean {
  return (
    isStaff(req) ||
    (!!req.sessionHash && c.ownerSessionHash === req.sessionHash) ||
    (!!req.user && c.ownerUserId === req.user.id) ||
    (!!req.user?.orgId && c.ownerOrgId === req.user.orgId) ||
    (!!req.apiKey && c.ownerApiKeyId === req.apiKey.id)
  );
}

export function caseSummary(c: CaseDoc) {
  return {
    id: c.id,
    title: c.title,
    status: c.status,
    priority: c.priority,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    expiresAt: c.expiresAt,
    evidenceCount: c.evidence.length,
    shared: !!c.ownerOrgId,
  };
}

function entitiesOf(c: CaseDoc) {
  const map = new Map<string, { type: string; value: string; evidence: string[] }>();
  c.evidence.forEach((ev, i) => {
    for (const e of ev.report.entities) {
      const key = `${e.type}:${e.value.toLowerCase()}`;
      const entry = map.get(key) ?? { type: e.type, value: e.value, evidence: [] };
      if (!entry.evidence.includes(`E${i + 1}`)) entry.evidence.push(`E${i + 1}`);
      map.set(key, entry);
    }
  });
  return [...map.values()];
}

export function caseDetail(c: CaseDoc) {
  return {
    ...caseSummary(c),
    notes: c.notes,
    timeline: c.timeline,
    assistant: c.assistant,
    entities: entitiesOf(c),
    evidence: c.evidence.map((e, i) => ({
      id: e.id,
      ref: `E${i + 1}`,
      reportId: e.reportId,
      label: e.label,
      addedAt: e.addedAt,
      verdict: e.report.verdict,
      riskScore: e.report.riskScore,
      category: e.report.category.primary,
      summary: e.report.executiveSummary,
      inputs: e.report.inputs.map((x) => ({ kind: x.kind, name: x.name, status: x.status })),
    })),
  };
}

export function exportMarkdown(c: CaseDoc): string {
  const d = caseDetail(c);
  const a = c.assistant as {
    verifiedFacts?: { statement: string; source: string }[];
    inferences?: { statement: string; basis: string }[];
    unresolved?: { question: string; why: string }[];
    generatedAt?: string;
  } | null;
  const lines = [
    `# Detecto case: ${c.title}`,
    '',
    `Case ID: ${c.id} | Status: ${c.status} | Priority: ${c.priority} | Created: ${c.createdAt}`,
    '',
    '## Evidence',
    ...d.evidence.map(
      (e) =>
        `- **${e.ref}** ${e.label} - verdict ${e.verdict}, risk ${e.riskScore ?? 'n/a'}/100 (not a probability): ${e.summary}`,
    ),
    '',
    '## Entities',
    ...d.entities.map((e) => `- ${e.type}: \`${e.value}\` (${e.evidence.join(', ')})`),
    '',
  ];
  if (a) {
    lines.push(`## Assistant analysis (${a.generatedAt})`, '', '### Verified facts');
    lines.push(...(a.verifiedFacts ?? []).map((f) => `- ${f.statement} _(source: ${f.source})_`));
    lines.push('', '### Model inferences (not findings of fact)');
    lines.push(...(a.inferences ?? []).map((f) => `- ${f.statement} _(basis: ${f.basis})_`));
    lines.push('', '### Unresolved questions');
    lines.push(...(a.unresolved ?? []).map((f) => `- ${f.question} - ${f.why}`));
    lines.push('');
  }
  lines.push('## Notes', ...c.notes.map((n) => `- ${n.at}: ${n.text}`), '', '## Timeline');
  lines.push(...c.timeline.map((t) => `- ${t.at} [${t.type}] ${t.text}`));
  lines.push(
    '',
    '_Detecto does not determine whether any person or organisation committed fraud._',
  );
  return lines.join('\n');
}

export function casesRouter(ctx: Ctx): Router {
  const r = Router();

  async function load(req: Request): Promise<CaseDoc> {
    const c = await ctx.store.cases.get(req.params.id!);
    if (!c || !canAccess(req, c)) throw new AppError(404, 'NOT_FOUND', 'Case not found.');
    return c;
  }

  async function save(c: CaseDoc, event?: { type: string; text: string }) {
    const at = nowIso();
    if (event) c.timeline.push({ at, ...event });
    c.updatedAt = at;
    await ctx.store.cases.update(c.id, c);
    return c;
  }

  r.post(
    '/cases',
    ah(async (req, res) => {
      const body = CreateBody.parse(req.body);
      if (!req.sessionHash && !req.user && !req.apiKey)
        throw new AppError(400, 'SESSION_REQUIRED', 'A session, account or API key is required.');
      const now = nowIso();
      const c: CaseDoc = {
        id: newId(),
        createdAt: now,
        updatedAt: now,
        expiresAt: addHours(ctx.env.CASE_RETENTION_DAYS * 24),
        title: redactText(body.title),
        status: 'new',
        priority: body.priority,
        ownerSessionHash: req.user || req.apiKey ? null : (req.sessionHash ?? null),
        ownerUserId: req.user?.id ?? null,
        ownerApiKeyId: req.apiKey?.id ?? null,
        ownerOrgId: req.user?.orgId ?? null,
        notes: [],
        evidence: [],
        timeline: [{ at: now, type: 'created', text: 'Case created' }],
        assistant: null,
      };
      await ctx.store.cases.insert(c);
      res.status(201).json(caseDetail(c));
    }),
  );

  r.get(
    '/cases',
    ah(async (req, res) => {
      const all = isStaff(req) && req.query.scope === 'all';
      const filter = all
        ? {}
        : req.user
          ? { ownerUserId: req.user.id }
          : req.apiKey
            ? { ownerApiKeyId: req.apiKey.id }
            : req.sessionHash
              ? { ownerSessionHash: req.sessionHash }
              : null;
      if (!filter) return res.json({ items: [] });
      const items = await ctx.store.cases.find(filter, { limit: 200 });
      if (!all && req.user?.orgId) {
        // Organisation members also see cases their teammates created.
        const team = await ctx.store.cases.find({ ownerOrgId: req.user.orgId }, { limit: 200 });
        const seen = new Set(items.map((c) => c.id));
        items.push(...team.filter((c) => !seen.has(c.id)));
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      res.json({ items: items.map(caseSummary) });
    }),
  );

  r.get(
    '/cases/:id',
    ah(async (req, res) => res.json(caseDetail(await load(req)))),
  );

  r.patch(
    '/cases/:id',
    ah(async (req, res) => {
      const c = await load(req);
      const body = PatchBody.parse(req.body);
      const changes = Object.entries(body).filter(([, v]) => v !== undefined);
      Object.assign(c, body.title ? { ...body, title: redactText(body.title) } : body);
      await save(c, { type: 'updated', text: changes.map(([k, v]) => `${k} -> ${v}`).join(', ') });
      res.json(caseDetail(c));
    }),
  );

  r.delete(
    '/cases/:id',
    ah(async (req, res) => {
      const c = await load(req);
      await ctx.store.cases.delete(c.id);
      res.status(204).end();
    }),
  );

  r.post(
    '/cases/:id/notes',
    ah(async (req, res) => {
      const c = await load(req);
      const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body);
      c.notes.push({ id: newId(), text: redactText(text), at: nowIso() });
      await save(c, { type: 'note', text: 'Note added' });
      res.status(201).json(caseDetail(c));
    }),
  );

  // Attaching snapshots the report so case evidence outlives the 24 h report TTL.
  r.post(
    '/cases/:id/evidence',
    ah(async (req, res) => {
      const c = await load(req);
      const body = z
        .object({ reportId: z.string().uuid(), label: z.string().trim().max(120).optional() })
        .parse(req.body);
      const rep = await ctx.store.reports.get(body.reportId);
      if (!rep) throw new AppError(404, 'NOT_FOUND', 'Report not found or expired.');
      if (c.evidence.some((e) => e.reportId === body.reportId))
        throw new AppError(409, 'ALREADY_ATTACHED', 'This report is already attached.');
      if (c.evidence.length >= 50)
        throw new AppError(413, 'TOO_MUCH_EVIDENCE', 'At most 50 items per case.');
      const label =
        body.label ||
        rep.report.inputs
          .map((i) => i.name ?? i.kind)
          .join(', ')
          .slice(0, 120) ||
        'Evidence';
      c.evidence.push({
        id: newId(),
        reportId: rep.id,
        label: redactText(label),
        addedAt: nowIso(),
        report: rep.report,
      });
      await save(c, {
        type: 'evidence',
        text: `Evidence attached: ${label} (verdict ${rep.report.verdict})`,
      });
      res.status(201).json(caseDetail(c));
    }),
  );

  r.delete(
    '/cases/:id/evidence/:evId',
    ah(async (req, res) => {
      const c = await load(req);
      const before = c.evidence.length;
      c.evidence = c.evidence.filter((e) => e.id !== req.params.evId);
      if (c.evidence.length === before) throw new AppError(404, 'NOT_FOUND', 'Evidence not found.');
      await save(c, { type: 'evidence', text: 'Evidence removed' });
      res.json(caseDetail(c));
    }),
  );

  r.post(
    '/cases/:id/assistant',
    ah(async (req, res) => {
      const c = await load(req);
      const result = await ctx.ai.call<Record<string, unknown>>(
        'POST',
        '/v1/investigate',
        {
          case: { id: c.id, title: c.title },
          evidence: c.evidence.map((e) => ({ label: e.label, report: e.report })),
        },
        90_000,
      );
      c.assistant = result;
      await save(c, { type: 'assistant', text: 'Investigation assistant run' });
      res.json(caseDetail(c));
    }),
  );

  r.get(
    '/cases/:id/complaint',
    ah(async (req, res) => {
      const c = await load(req);
      if (!c.evidence.length)
        throw new AppError(
          409,
          'NO_EVIDENCE',
          'Add evidence to the case before preparing a complaint.',
        );
      const pack = buildComplaint(c);
      if (req.query.format === 'txt') {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="cybercrime-complaint-${c.id.slice(0, 8)}.txt"`,
        );
        return res.send(pack.text);
      }
      res.json(pack);
    }),
  );

  r.get(
    '/cases/:id/export',
    ah(async (req, res) => {
      const c = await load(req);
      if (req.query.format === 'json') return res.json(caseDetail(c));
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="detecto-case-${c.id.slice(0, 8)}.md"`,
      );
      res.send(exportMarkdown(c));
    }),
  );

  return r;
}
