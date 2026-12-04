/** Content shared into the installed app (Android share sheet) or passed as /share?text=… */
export interface SharedContent {
  text: string;
  files: File[];
}

const SHARE_CACHE = 'detecto-share';
const MAX_AGE_MS = 10 * 60 * 1000;

/** Join title, text and url without repeating the url when apps also put it in the text. */
export function joinShared(title: string, text: string, url: string): string {
  const parts = [title.trim(), text.trim()].filter(Boolean);
  const u = url.trim();
  if (u && !parts.some((p) => p.includes(u))) parts.push(u);
  return [...new Set(parts)].join('\n');
}

/** Read GET parameters (browsers without a service worker, or a plain link). */
export function sharedFromQuery(search: string): SharedContent | null {
  const q = new URLSearchParams(search);
  const text = joinShared(q.get('title') ?? '', q.get('text') ?? '', q.get('url') ?? '');
  return text ? { text, files: [] } : null;
}

/**
 * Take (and delete) what the service worker stored from a POST share. Returns null when there is
 * nothing, or when it is older than ten minutes (stale shares are discarded, never analysed).
 */
export async function takeSharedFromCache(): Promise<SharedContent | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(SHARE_CACHE);
  const metaRes = await cache.match('/__share/meta');
  if (!metaRes) return null;
  const meta = (await metaRes.json()) as {
    at: number;
    title: string;
    text: string;
    url: string;
    files: { key: string; name: string; type: string }[];
  };
  const files: File[] = [];
  for (const f of meta.files) {
    const res = await cache.match(f.key);
    if (res) files.push(new File([await res.blob()], f.name || 'shared-file', { type: f.type }));
  }
  await caches.delete(SHARE_CACHE);
  if (Date.now() - meta.at > MAX_AGE_MS) return null;
  const text = joinShared(meta.title, meta.text, meta.url);
  return text || files.length ? { text, files } : null;
}
