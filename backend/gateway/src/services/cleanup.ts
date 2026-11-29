import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Logger } from '../config/logger.js';
import type { Store } from '../store/store.js';
import { COLLECTIONS } from '../store/store.js';

const ORPHAN_UPLOAD_MS = 15 * 60_000;

/** Removes expired records and any orphaned upload files (safety net for crashed scans). */
export async function runCleanup(store: Store, uploadDir: string, logger: Logger) {
  let records = 0;
  for (const c of COLLECTIONS) records += await store[c].deleteExpired();
  let files = 0;
  try {
    for (const name of await readdir(uploadDir)) {
      const p = join(uploadDir, name);
      const s = await stat(p).catch(() => null);
      if (s && Date.now() - s.mtimeMs > ORPHAN_UPLOAD_MS) {
        await rm(p, { force: true });
        files++;
      }
    }
  } catch {
    /* upload dir may not exist yet */
  }
  if (records || files) logger.info({ records, files }, 'cleanup removed expired data');
  return { records, files };
}

export function scheduleCleanup(
  store: Store,
  uploadDir: string,
  logger: Logger,
  everyMs = 5 * 60_000,
) {
  const t = setInterval(() => void runCleanup(store, uploadDir, logger), everyMs);
  t.unref();
  return t;
}
