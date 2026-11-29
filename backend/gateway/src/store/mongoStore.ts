import mongoose, { type Model } from 'mongoose';
import type { Logger } from '../config/logger.js';
import { buildModels } from '../models/index.js';
import type { BaseDoc } from '../types/domain.js';
import { COLLECTIONS, type Collection, type FindOptions, type Store } from './store.js';

type Raw = Record<string, unknown> & { _id: string };

function toDoc<T extends BaseDoc>(raw: Raw | null): T | null {
  if (!raw) return null;
  const { _id, __v: _v, ...rest } = raw;
  void _v;
  const doc = { id: _id, ...rest } as Record<string, unknown>;
  for (const k of ['createdAt', 'expiresAt', 'updatedAt'] as const) {
    if (doc[k] instanceof Date) doc[k] = (doc[k] as Date).toISOString();
  }
  return doc as unknown as T;
}

function toRaw<T extends BaseDoc>(doc: Partial<T>): Record<string, unknown> {
  const { id, ...rest } = doc as Record<string, unknown>;
  const raw: Record<string, unknown> = { ...rest };
  if (id) raw._id = id;
  // Dates must be real Date objects for the TTL index to work.
  for (const k of ['createdAt', 'expiresAt'] as const) {
    if (typeof raw[k] === 'string') raw[k] = new Date(raw[k] as string);
  }
  return raw;
}

export class MongoCollection<T extends BaseDoc> implements Collection<T> {
  constructor(private model: Model<Record<string, unknown>>) {}

  private notExpired(): Record<string, unknown> {
    return {
      $or: [
        { expiresAt: null },
        { expiresAt: { $exists: false } },
        { expiresAt: { $gt: new Date() } },
      ],
    };
  }

  async insert(doc: T): Promise<T> {
    await this.model.create(toRaw(doc));
    return doc;
  }

  async get(id: string): Promise<T | null> {
    const raw = await this.model.findOne({ _id: id, ...this.notExpired() }).lean<Raw>();
    return toDoc<T>(raw);
  }

  async update(id: string, patch: Partial<T>): Promise<T | null> {
    const raw = await this.model
      .findOneAndUpdate({ _id: id, ...this.notExpired() }, { $set: toRaw(patch) }, { new: true })
      .lean<Raw>();
    return toDoc<T>(raw);
  }

  async find(filter: Partial<T> = {}, opts: FindOptions = {}): Promise<T[]> {
    const rows = await this.model
      .find({ ...toRaw(filter), ...this.notExpired() })
      .sort({ createdAt: opts.sort === 'asc' ? 1 : -1 })
      .limit(opts.limit ?? 1000)
      .lean<Raw[]>();
    return rows.map((r) => toDoc<T>(r) as T);
  }

  async count(filter: Partial<T> = {}): Promise<number> {
    return this.model.countDocuments({ ...toRaw(filter), ...this.notExpired() });
  }

  async delete(id: string): Promise<boolean> {
    return (await this.model.deleteOne({ _id: id })).deletedCount === 1;
  }

  async deleteWhere(filter: Partial<T>): Promise<number> {
    return (await this.model.deleteMany(toRaw(filter))).deletedCount;
  }

  async deleteExpired(now = new Date()): Promise<number> {
    // MongoDB's TTL monitor also removes these (about once a minute); this makes it immediate.
    return (await this.model.deleteMany({ expiresAt: { $lte: now } })).deletedCount;
  }
}

export async function createMongoStore(uri: string, logger: Logger): Promise<Store> {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  const models = buildModels(conn);
  await Promise.all(Object.values(models).map((m) => m.syncIndexes()));
  logger.info('mongodb connected; TTL indexes synced');
  const cols = Object.fromEntries(
    COLLECTIONS.map((c) => [c, new MongoCollection(models[c] as Model<Record<string, unknown>>)]),
  );
  return {
    kind: 'mongo',
    ...(cols as unknown as Omit<Store, 'kind' | 'health' | 'close'>),
    health: () =>
      conn.readyState === 1 ? { status: 'up' } : { status: 'down', detail: 'not connected' },
    close: () => conn.close(),
  };
}
