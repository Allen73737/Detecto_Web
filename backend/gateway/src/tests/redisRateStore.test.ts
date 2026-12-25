import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createClient } from 'redis';
import {
  RedisRateStore,
  rateStore,
  useRedisForRateLimits,
  type RedisLike,
} from '../lib/redisRateStore.js';

/** Enough of Redis for the store: INCR + PEXPIRE + PTTL script, DECR, DEL. */
function fakeRedis(): RedisLike {
  const data = new Map<string, { n: number; until: number }>();
  const live = (k: string) => {
    const v = data.get(k);
    if (v && v.until <= Date.now()) data.delete(k);
    return data.get(k);
  };
  return {
    async eval(_script, { keys, arguments: args }) {
      const k = keys[0]!;
      const v = live(k) ?? { n: 0, until: Date.now() + Number(args[0]) };
      v.n += 1;
      data.set(k, v);
      return [v.n, v.until - Date.now()];
    },
    async decr(k) {
      const v = live(k);
      if (v) v.n -= 1;
      return v?.n ?? 0;
    },
    async del(k) {
      return data.delete(k) ? 1 : 0;
    },
  };
}

function instance(store: RedisRateStore) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(rateLimit({ windowMs: 60_000, limit: 3, store, standardHeaders: 'draft-7' }));
  app.get('/', (_req, res) => res.send('ok'));
  return app;
}

async function sharedLimitHolds(client: RedisLike, prefix: string) {
  const a = instance(new RedisRateStore(client, prefix));
  const b = instance(new RedisRateStore(client, prefix));
  const hit = (app: express.Express) =>
    request(app)
      .get('/')
      .set('X-Forwarded-For', '203.0.113.7')
      .then((r) => r.status);
  // Three requests spread over two instances use up the one shared budget of 3
  expect([await hit(a), await hit(b), await hit(a)]).toEqual([200, 200, 200]);
  expect(await hit(b)).toBe(429);
}

afterEach(() => useRedisForRateLimits(null));

describe('shared rate limits', () => {
  it('two gateway instances enforce one limit through the shared store', async () => {
    await sharedLimitHolds(fakeRedis(), 'test:');
  });

  it('falls back to the in-memory store when no Redis is configured', () => {
    expect(rateStore('fair')).toBeUndefined();
    useRedisForRateLimits(fakeRedis());
    expect(rateStore('fair')?.prefix).toBe('detecto:rl:fair:');
  });

  it.skipIf(!process.env.DETECTO_TEST_REDIS_URL)('works against a real Redis server', async () => {
    const client = createClient({ url: process.env.DETECTO_TEST_REDIS_URL });
    await client.connect();
    try {
      await sharedLimitHolds(client, `ci:${Date.now()}:`);
    } finally {
      await client.quit();
    }
  });
});
