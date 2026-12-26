import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { addHours, ah, newId, nowIso, redactText } from '../lib/util.js';
import { parseIdentifier, sameIdentifier } from '../lib/reputation.js';
import type { Ctx } from './context.js';

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export async function lookupDomain(ctx: Ctx, domain: string) {
  if (!DOMAIN_RE.test(domain))
    throw new AppError(422, 'INVALID_DOMAIN', 'That is not a valid domain name.');
  const active = await ctx.store.blacklist.find(
    { status: 'active', value: domain.toLowerCase() },
    { limit: 1 },
  );
  const result = await ctx.ai.call<Record<string, unknown>>(
    'GET',
    `/v1/domains/${encodeURIComponent(domain)}`,
    undefined,
    30_000,
  );
  return {
    ...result,
    detectoBlacklist: active.map((b) => ({ reason: b.reason, reviewedAt: b.reviewedAt })),
  };
}

export function intelRouter(ctx: Ctx): Router {
  const r = Router();

  r.get(
    '/intel/overview',
    ah(async (_req, res) => {
      const [feeds, aggregates, scamCount] = await Promise.all([
        ctx.ai.call<Record<string, unknown>>('GET', '/v1/intel/status').catch(() => null),
        ctx.store.aggregates.find({}, { limit: 30 }),
        ctx.store.scamEntries.count(),
      ]);
      res.json({
        feeds,
        trends: aggregates
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((a) => ({
            date: a.date,
            total: a.total,
            verdicts: a.verdicts,
            categories: a.categories,
          })),
        scamDatabaseEntries: scamCount,
        note: 'Trends count scans processed by this Detecto instance (no content is stored in aggregates).',
      });
    }),
  );

  r.get(
    '/intel/search',
    ah(async (req, res) => {
      const q = z.string().trim().min(3).max(200).parse(req.query.q);
      res.json(await ctx.ai.call('GET', `/v1/intel/search?q=${encodeURIComponent(q)}`));
    }),
  );

  r.post(
    '/intel/similar',
    ah(async (req, res) => {
      const { text } = z.object({ text: z.string().trim().min(10).max(5000) }).parse(req.body);
      const entries = await ctx.store.scamEntries.find({}, { limit: 3000 });
      res.json(
        await ctx.ai.call('POST', '/v1/similar', {
          text,
          k: 8,
          entries: entries.map((e) => ({
            id: e.id,
            text: e.text,
            source: `Detecto scam database (${e.category})`,
          })),
        }),
      );
    }),
  );

  // Fraud graph: ONLY human-approved scam database entries, linked by shared entities.
  r.get(
    '/intel/graph',
    ah(async (_req, res) => {
      const entries = await ctx.store.scamEntries.find({}, { limit: 2000 });
      res.json(
        await ctx.ai.call('POST', '/v1/graph', {
          entries: entries.map((e) => ({
            id: e.id,
            label: e.category,
            category: e.category,
            entities: e.entities,
          })),
        }),
      );
    }),
  );

  // Scam campaigns: human-approved entries grouped by similar wording or shared entities;
  // with ?text= (POST body) a message is also matched to its campaign.
  const campaigns = ah(async (req, res) => {
    const { text } = z
      .object({ text: z.string().trim().min(10).max(5000).optional() })
      .parse(req.method === 'POST' ? req.body : {});
    const entries = await ctx.store.scamEntries.find({}, { limit: 3000 });
    res.json(
      await ctx.ai.call('POST', '/v1/campaigns', {
        text,
        entries: entries.map((e) => ({
          id: e.id,
          text: e.text,
          category: e.category,
          entities: e.entities,
          createdAt: e.createdAt,
        })),
      }),
    );
  });
  r.get('/intel/campaigns', campaigns);
  r.post('/intel/campaigns', campaigns);

  // Reputation of a UPI ID / phone / e-mail: only human-reviewed blacklist and scam database.
  r.get(
    '/reputation',
    ah(async (req, res) => {
      const raw = z.string().trim().min(3).max(300).parse(req.query.value);
      const id = parseIdentifier(raw);
      if (!id)
        throw new AppError(
          422,
          'INVALID_IDENTIFIER',
          'Enter a UPI ID (name@bank), a phone number or an e-mail address.',
        );
      const [listed, entries] = await Promise.all([
        ctx.store.blacklist.find({ status: 'active', type: id.type }, { limit: 5000 }),
        ctx.store.scamEntries.find({}, { limit: 5000 }),
      ]);
      const blacklisted = listed.filter((b) => sameIdentifier(id.type, b.value, id.value));
      const reports = entries.filter((e) =>
        e.entities.some((x) => x.type === id.type && sameIdentifier(id.type, x.value, id.value)),
      );
      const categories: Record<string, number> = {};
      for (const e of reports) categories[e.category] = (categories[e.category] ?? 0) + 1;
      res.json({
        type: id.type,
        value: id.value,
        status: blacklisted.length || reports.length ? 'reported' : 'no_reports',
        blacklisted: blacklisted.map((b) => ({ reason: b.reason, reviewedAt: b.reviewedAt })),
        scamReports: reports.length,
        categories,
        note:
          id.type === 'phone'
            ? 'Phone numbers in scam reports are stored masked for privacy, so only the reviewed blacklist is checked for numbers. No reports does not mean the number is safe.'
            : 'Only human-reviewed reports are counted. No reports does not mean it is safe.',
      });
    }),
  );

  r.post(
    '/intel/entities',
    ah(async (req, res) => {
      const { text } = z.object({ text: z.string().trim().min(1).max(10_000) }).parse(req.body);
      res.json(await ctx.ai.call('POST', '/v1/entities', { text }));
    }),
  );

  // Community reports wait for human verification before entering the scam database.
  r.post(
    '/community-reports',
    ah(async (req, res) => {
      const body = z
        .object({
          text: z.string().trim().min(10).max(5000),
          url: z.string().url().max(2000).optional(),
          category: z.string().trim().min(2).max(60),
        })
        .parse(req.body);
      await ctx.store.communityReports.insert({
        id: newId(),
        createdAt: nowIso(),
        expiresAt: addHours(24 * 60),
        text: redactText(body.text),
        url: body.url ?? null,
        category: body.category,
        status: 'pending_review',
        reviewedBy: null,
        reviewNote: null,
      });
      res.status(201).json({
        status: 'pending_review',
        message: 'Thank you. A reviewer will check this report.',
      });
    }),
  );

  r.get(
    '/domains/:domain',
    ah(async (req, res) => res.json(await lookupDomain(ctx, req.params.domain!))),
  );

  return r;
}
