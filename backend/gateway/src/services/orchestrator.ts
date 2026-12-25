import { createHmac } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Env } from '../config/env.js';
import type { Logger } from '../config/logger.js';
import { BINS, binOf } from '../lib/monitoring.js';
import { addHours, newId, nowIso } from '../lib/util.js';
import { safePostJson } from '../lib/ssrfGuard.js';
import type { Store } from '../store/store.js';
import type { Report } from '../types/contract.js';
import type { ScanDoc } from '../types/domain.js';
import type { AiClient, UploadRef } from './aiClient.js';
import { metrics } from './metrics.js';

export interface StartScanInput {
  text?: string;
  files: UploadRef[];
  sessionHash: string | null;
  apiKeyId: string | null;
  requestId?: string;
}

const POLL_MS = 200;
const FIRST_POLL_MS = 60;
const MAX_POLL_ERRORS = 5;

export interface Orchestrator {
  start(input: StartScanInput): Promise<ScanDoc>;
  waitFor(scanId: string, timeoutMs: number): Promise<ScanDoc | null>;
  idle(): Promise<void>;
}

export function createOrchestrator(deps: {
  env: Env;
  logger: Logger;
  ai: AiClient;
  store: Store;
}): Orchestrator {
  const { env, logger, ai, store } = deps;
  const running = new Set<Promise<void>>();

  async function deleteUploads(files: UploadRef[]) {
    await Promise.all(files.map((f) => rm(f.path, { force: true })));
  }

  async function bumpAggregates(report: Report) {
    const date = report.createdAt.slice(0, 10);
    const existing = await store.aggregates.get(date);
    const agg = existing ?? {
      id: date,
      date,
      createdAt: nowIso(),
      total: 0,
      verdicts: {},
      categories: {},
      kinds: {},
    };
    agg.total += 1;
    agg.verdicts[report.verdict] = (agg.verdicts[report.verdict] ?? 0) + 1;
    agg.categories[report.category.primary] = (agg.categories[report.category.primary] ?? 0) + 1;
    for (const i of report.inputs) agg.kinds[i.kind] = (agg.kinds[i.kind] ?? 0) + 1;
    if (report.fraudProbability !== null) {
      agg.fraudHistogram ??= Array<number>(BINS).fill(0);
      agg.fraudHistogram[binOf(report.fraudProbability)]! += 1;
    }
    if (existing) await store.aggregates.update(date, agg);
    else await store.aggregates.insert(agg);
  }

  async function sendWebhook(apiKeyId: string, scan: ScanDoc, report: Report | null) {
    if (!env.WEBHOOKS_ENABLED) return;
    const key = await store.apiKeys.get(apiKeyId);
    if (!key?.webhookUrl || !key.webhookSecret || key.revoked) return;
    const body = JSON.stringify({
      event: scan.status === 'done' ? 'scan.completed' : 'scan.failed',
      scanId: scan.id,
      reportId: scan.reportId,
      verdict: report?.verdict ?? null,
      riskScore: report?.riskScore ?? null,
      at: nowIso(),
    });
    const sig = createHmac('sha256', key.webhookSecret).update(body).digest('hex');
    const res = await safePostJson(key.webhookUrl, body, {
      'X-Detecto-Signature': `sha256=${sig}`,
    });
    metrics.inc(res.status && res.status < 300 ? 'webhook_ok' : 'webhook_failed');
  }

  async function process(scan: ScanDoc, input: StartScanInput) {
    const started = Date.now();
    let jobId: string | null = null;
    try {
      const blocklist = (await store.blacklist.find({ status: 'active' }, { limit: 5000 })).map(
        (b) => ({ type: b.type, value: b.value, reviewedAt: b.reviewedAt ?? undefined }),
      );
      jobId = await ai.createJob(
        { text: input.text, files: input.files, blocklist, retentionHours: env.RETENTION_HOURS },
        input.requestId,
      );
      let lastSeen = '';
      let pollErrors = 0;
      for (;;) {
        if (Date.now() - started > env.SCAN_TIMEOUT_MS) throw new Error('scan timed out');
        // First check comes quickly: repeat submissions are answered from the AI result cache.
        const wait =
          lastSeen === '' && pollErrors === 0 ? FIRST_POLL_MS : POLL_MS * (1 + pollErrors);
        await new Promise((r) => setTimeout(r, wait));
        let job: Awaited<ReturnType<AiClient['getJob']>>;
        try {
          job = await ai.getJob(jobId);
          pollErrors = 0;
        } catch (e) {
          // Tolerate transient failures (busy worker, free-tier cold start); a missing job is final.
          if ((e as { status?: number }).status === 404 || ++pollErrors > MAX_POLL_ERRORS) throw e;
          metrics.inc('poll_retry');
          continue;
        }
        // Persist any visible change (stage, progress or step note) so the UI stays live.
        const seen = `${job.stage}|${job.progress.toFixed(2)}|${job.detail ?? ''}`;
        if (seen !== lastSeen) {
          lastSeen = seen;
          await store.scans.update(scan.id, {
            status: job.status === 'done' ? 'reporting' : job.status,
            stage: job.stage === 'done' ? 'reporting' : job.stage,
            progress: job.progress,
            detail: job.detail ? job.detail.slice(0, 120) : null,
          });
        }
        if (job.status === 'failed') throw new Error(job.error ?? 'analysis failed');
        if (job.status === 'done' && job.report) {
          const report = job.report;
          await store.reports.insert({
            id: report.id,
            createdAt: report.createdAt,
            expiresAt: report.expiresAt,
            scanId: scan.id,
            sessionHash: scan.sessionHash,
            apiKeyId: scan.apiKeyId,
            report,
          });
          const done = await store.scans.update(scan.id, {
            status: 'done',
            stage: 'done',
            progress: 1,
            detail: null,
            reportId: report.id,
          });
          await bumpAggregates(report);
          metrics.inc('scans_done');
          metrics.observe('scan_ms', Date.now() - started);
          if (scan.apiKeyId && done) await sendWebhook(scan.apiKeyId, done, report);
          return;
        }
      }
    } catch (err) {
      metrics.inc('scans_failed');
      logger.warn(
        { scanId: scan.id, errName: (err as Error).name, errMsg: (err as Error).message },
        'scan failed',
      ); // our own messages only, never content
      const failed = await store.scans.update(scan.id, {
        status: 'failed',
        stage: 'failed',
        error:
          (err as Error).message === 'scan timed out'
            ? 'The analysis took too long and was stopped.'
            : 'The analysis could not be completed. Please try again.',
      });
      if (scan.apiKeyId && failed) await sendWebhook(scan.apiKeyId, failed, null);
    } finally {
      // Uploaded files are deleted as soon as processing ends, success or failure.
      await deleteUploads(input.files);
      if (jobId) await ai.deleteJob(jobId).catch(() => undefined);
    }
  }

  return {
    async start(input) {
      const scan: ScanDoc = {
        id: newId(),
        createdAt: nowIso(),
        expiresAt: addHours(env.RETENTION_HOURS),
        status: 'queued',
        stage: 'queued',
        progress: 0,
        reportId: null,
        error: null,
        sessionHash: input.sessionHash,
        apiKeyId: input.apiKeyId,
        inputSummary: { textChars: input.text?.length ?? 0, files: input.files.length },
      };
      await store.scans.insert(scan);
      metrics.inc('scans_started');
      const p = process(scan, input).finally(() => running.delete(p));
      running.add(p);
      return scan;
    },

    async waitFor(scanId, timeoutMs) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const scan = await store.scans.get(scanId);
        if (!scan || scan.status === 'done' || scan.status === 'failed') return scan;
        await new Promise((r) => setTimeout(r, 250));
      }
      return store.scans.get(scanId);
    },

    async idle() {
      await Promise.all([...running]);
    },
  };
}
