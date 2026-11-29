import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLogger } from '../config/logger.js';
import { createMongoStore } from '../store/mongoStore.js';
import type { Store } from '../store/store.js';

/**
 * Runs the repository against a real mongod (mongodb-memory-server). Skips with a message when
 * the MongoDB binary cannot be downloaded/started in this environment.
 */
let server: { getUri(): string; stop(): Promise<boolean> } | null = null;
let store: Store | null = null;
let skipReason = '';

beforeAll(async () => {
  try {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    server = await MongoMemoryServer.create();
    store = await createMongoStore(server.getUri() + 'detecto-test', createLogger('silent'));
  } catch (e) {
    skipReason = `mongod unavailable: ${(e as Error).message}`;
  }
}, 600_000);

afterAll(async () => {
  await store?.close();
  await server?.stop();
});

describe('MongoDB store', () => {
  it('supports insert/get/update/find/delete and TTL semantics', async (t) => {
    if (!store) {
      process.stderr.write(`${skipReason}\n`);
      return t.skip();
    }
    const now = new Date().toISOString();
    await store.feedback.insert({
      id: 'f1',
      createdAt: now,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      reportId: 'r',
      rating: 'correct',
      comment: '',
      status: 'pending_review',
      reviewedBy: null,
      reportVerdict: null,
      reportCategory: null,
    });
    expect((await store.feedback.get('f1'))?.rating).toBe('correct');
    await store.feedback.update('f1', { status: 'accepted' });
    expect(await store.feedback.count({ status: 'accepted' })).toBe(1);
    await store.feedback.update('f1', { expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(await store.feedback.get('f1')).toBeNull(); // expired => invisible
    expect(await store.feedback.deleteExpired()).toBe(1);
  });

  it('creates TTL indexes on expiring collections', async (t) => {
    if (!store) {
      process.stderr.write(`${skipReason}\n`);
      return t.skip();
    }
    const mongoose = await import('mongoose');
    const conn = mongoose.default.createConnection(server!.getUri() + 'detecto-test');
    await conn.asPromise();
    const idx = await conn.db!.collection('reports').indexes();
    await conn.close();
    expect(idx.some((i) => i.key.expiresAt === 1 && i.expireAfterSeconds === 0)).toBe(true);
  });
});
