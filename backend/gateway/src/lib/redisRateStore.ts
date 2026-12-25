// Shared rate-limit counters in Redis, so several gateway instances enforce ONE limit per client
// (the default in-memory store counts per instance). Used only when REDIS_URL is set.
import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';

/** The three Redis calls the store needs (node-redis v4 client satisfies this). */
export interface RedisLike {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
  decr(key: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

// Atomic: the first hit in a window also sets its expiry, so no counter can live forever.
const INCREMENT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {hits, redis.call('PTTL', KEYS[1])}`;

export class RedisRateStore implements Store {
  windowMs = 60_000;
  localKeys = false; // counts are shared between processes

  constructor(
    private readonly client: RedisLike,
    readonly prefix: string,
  ) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const [hits, ttl] = (await this.client.eval(INCREMENT, {
      keys: [this.prefix + key],
      arguments: [String(this.windowMs)],
    })) as [number, number];
    const left = Number(ttl) > 0 ? Number(ttl) : this.windowMs;
    return { totalHits: Number(hits), resetTime: new Date(Date.now() + left) };
  }

  async decrement(key: string): Promise<void> {
    await this.client.decr(this.prefix + key);
  }

  async resetKey(key: string): Promise<void> {
    await this.client.del(this.prefix + key);
  }
}

let shared: RedisLike | null = null;

/** Called once at start-up when REDIS_URL is set; limiters created afterwards share counts. */
export function useRedisForRateLimits(client: RedisLike | null): void {
  shared = client;
}

/** A Redis store for one limiter, or undefined to keep express-rate-limit's in-memory store. */
export function rateStore(name: string): Store | undefined {
  return shared ? new RedisRateStore(shared, `detecto:rl:${name}:`) : undefined;
}
