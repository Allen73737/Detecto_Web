/**
 * Route-chunk preloading. Pages are code-split (see App.tsx); fetching a chunk before the user
 * clicks makes navigation feel instant. Each import is started at most once.
 */
const loaders: Record<string, () => Promise<unknown>> = {
  '/scan': () => import('@/routes/Scan'),
  '/report': () => import('@/routes/Report'),
  '/cases': () => import('@/routes/Cases'),
  '/case': () => import('@/routes/CaseDetail'),
  '/safety': () => import('@/routes/Safety'),
  '/intelligence': () => import('@/routes/Intelligence'),
  '/developers': () => import('@/routes/Developers'),
  '/admin': () => import('@/routes/Admin'),
};

const started = new Map<string, Promise<unknown>>();

export function load(key: keyof typeof loaders): Promise<unknown> {
  let p = started.get(key);
  if (!p) {
    p = loaders[key]!().catch((e) => {
      started.delete(key); // allow a retry after a network blip
      throw e;
    });
    started.set(key, p);
  }
  return p;
}

/** Preload the chunk behind a link target such as "/cases" or "/report/abc". */
export function preloadPath(path: string): void {
  const first = `/${path.split('?')[0]!.split('/')[1] ?? ''}`;
  const key = first === '/cases' && path.split('/').length > 2 ? '/case' : first;
  if (key in loaders) void load(key as keyof typeof loaders).catch(() => undefined);
}

/** After the first paint, quietly fetch what a visitor most likely needs next. */
export function preloadWhenIdle(): void {
  const idle =
    (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ??
    ((cb: () => void) => window.setTimeout(cb, 1500));
  idle(() => {
    // Respect data-saver and slow connections.
    const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (conn?.saveData || /2g/.test(conn?.effectiveType ?? '')) return;
    preloadPath('/scan');
    preloadPath('/report');
  });
}
