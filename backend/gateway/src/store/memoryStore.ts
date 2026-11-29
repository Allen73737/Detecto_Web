import type { BaseDoc } from '../types/domain.js';
import { COLLECTIONS, type Collection, type FindOptions, type Store } from './store.js';

function matches<T extends BaseDoc>(doc: T, filter: Partial<T>): boolean {
  return Object.entries(filter).every(([k, v]) => (doc as Record<string, unknown>)[k] === v);
}

function expired(doc: BaseDoc, now = new Date()): boolean {
  return !!doc.expiresAt && new Date(doc.expiresAt).getTime() <= now.getTime();
}

/** In-memory collection with TTL semantics (expired docs are invisible and purged). */
export class MemoryCollection<T extends BaseDoc> implements Collection<T> {
  private docs = new Map<string, T>();

  async insert(doc: T): Promise<T> {
    this.docs.set(doc.id, structuredClone(doc));
    return doc;
  }

  async get(id: string): Promise<T | null> {
    const doc = this.docs.get(id);
    if (!doc || expired(doc)) return null;
    return structuredClone(doc);
  }

  async update(id: string, patch: Partial<T>): Promise<T | null> {
    const doc = this.docs.get(id);
    if (!doc || expired(doc)) return null;
    const next = { ...doc, ...structuredClone(patch) };
    this.docs.set(id, next);
    return structuredClone(next);
  }

  async find(filter: Partial<T> = {}, opts: FindOptions = {}): Promise<T[]> {
    const sorted = [...this.docs.values()]
      .filter((d) => !expired(d) && matches(d, filter))
      .sort((a, b) =>
        opts.sort === 'asc'
          ? a.createdAt.localeCompare(b.createdAt)
          : b.createdAt.localeCompare(a.createdAt),
      );
    return structuredClone(sorted.slice(0, opts.limit ?? 1000));
  }

  async count(filter: Partial<T> = {}): Promise<number> {
    return [...this.docs.values()].filter((d) => !expired(d) && matches(d, filter)).length;
  }

  async delete(id: string): Promise<boolean> {
    return this.docs.delete(id);
  }

  async deleteWhere(filter: Partial<T>): Promise<number> {
    let n = 0;
    for (const [id, d] of this.docs) {
      if (matches(d, filter)) {
        this.docs.delete(id);
        n++;
      }
    }
    return n;
  }

  async deleteExpired(now = new Date()): Promise<number> {
    let n = 0;
    for (const [id, d] of this.docs) {
      if (expired(d, now)) {
        this.docs.delete(id);
        n++;
      }
    }
    return n;
  }
}

export function createMemoryStore(): Store {
  const cols = Object.fromEntries(COLLECTIONS.map((c) => [c, new MemoryCollection()]));
  return {
    kind: 'memory',
    ...(cols as unknown as Omit<Store, 'kind' | 'health' | 'close'>),
    health: () => ({ status: 'disabled', detail: 'in-memory store (MONGODB_URI not set)' }),
    close: async () => {},
  };
}
