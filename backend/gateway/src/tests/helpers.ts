import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import type { AiClient, JobInput } from '../services/aiClient.js';
import { createMemoryStore } from '../store/memoryStore.js';
import type { Store } from '../store/store.js';
import type { Report } from '../types/contract.js';
import type { DependencyHealth } from '../types/api.js';

const here = dirname(fileURLToPath(import.meta.url));
/** A real report produced by the Python pipeline (contract fixture). */
export const fixtureReport = JSON.parse(
  readFileSync(join(here, 'fixtures', 'report.json'), 'utf8'),
) as Report;

export interface FakeAi extends AiClient {
  jobs: JobInput[];
  calls: { method: string; path: string; body?: unknown }[];
}

export function fakeAi(
  opts: { health?: DependencyHealth; fail?: boolean; flaky?: number } = {},
): FakeAi {
  const jobs: JobInput[] = [];
  let flaky = opts.flaky ?? 0;
  const calls: FakeAi['calls'] = [];
  return {
    jobs,
    calls,
    checkHealth: async () => opts.health ?? { status: 'up', latencyMs: 1 },
    createJob: async (input) => {
      jobs.push(input);
      return randomUUID();
    },
    getJob: async (jobId) => {
      if (flaky-- > 0) throw new Error('transient');
      return opts.fail
        ? { jobId, status: 'failed', stage: 'failed', progress: 0.5, error: 'boom', report: null }
        : {
            jobId,
            status: 'done',
            stage: 'done',
            progress: 1,
            // Fresh timestamps: the captured fixture's own expiresAt is in the past.
            report: {
              ...fixtureReport,
              id: randomUUID(),
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
            },
          };
    },
    deleteJob: async () => undefined,
    call: async <T>(method: string, path: string, body?: unknown) => {
      calls.push({ method, path, body });
      if (path === '/v1/investigate')
        return {
          verifiedFacts: [],
          inferences: [{ statement: 'x', basis: 'y', strength: 'weak' }],
          unresolved: [],
          toolCalls: [],
        } as T;
      if (path === '/v1/entities') return { entities: [{ type: 'upi', value: 'scam@ybl' }] } as T;
      if (path === '/v1/graph') return { elements: [], clusters: [], stats: {} } as T;
      return {} as T;
    },
  };
}

export function buildTestApp(
  opts: { ai?: FakeAi; env?: NodeJS.ProcessEnv; store?: Store; db?: DependencyHealth } = {},
) {
  const uploadDir = mkdtempSync(join(tmpdir(), 'detecto-test-'));
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    UPLOAD_DIR: uploadDir,
    BCRYPT_ROUNDS: '4',
    ...opts.env,
  });
  const ai = opts.ai ?? fakeAi();
  const store = opts.store ?? createMemoryStore();
  if (opts.db) store.health = () => opts.db!;
  const app = createApp({ env, logger: createLogger('silent'), ai, store });
  return Object.assign(app, { ai, store, uploadDir, env });
}

export async function waitForScan(app: Parameters<typeof request>[0], scanId: string) {
  for (let i = 0; i < 50; i++) {
    const res = await request(app).get(`/api/v1/scans/${scanId}`);
    if (res.body.status === 'done' || res.body.status === 'failed') return res.body;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('scan did not finish');
}

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
export const SESSION = 'test-session-token-aaaaaaaaaaaa';

/** Builds a ZIP whose central directory declares the given sizes (no real data needed). */
export function fakeZip(compressed: number, uncompressed: number, name = 'x.txt'): Buffer {
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0);
  nameBuf.copy(local, 30);
  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt32LE(compressed, 20);
  cd.writeUInt32LE(uncompressed, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  nameBuf.copy(cd, 46);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, cd, eocd]);
}
