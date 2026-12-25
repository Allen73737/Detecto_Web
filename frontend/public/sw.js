/* Detecto service worker (hand-written, no dependencies).
 *
 * 1. Share target: Android "Share to Detecto" POSTs to /share. The worker stores the shared text
 *    and files in a private cache for a few minutes and redirects to /share, where the page
 *    loads them into the scanner. Nothing is sent anywhere until the user presses Analyze.
 * 2. Speed: hashed build assets are cache-first (they never change); page navigations are
 *    network-first with the cached app shell as an offline fallback.
 * API calls (/api/...) are never cached: reports must always be fresh and are private.
 */
const VERSION = 'detecto-v1';
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const SHARE = 'detecto-share';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(['/', '/manifest.webmanifest', '/favicon.svg']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('detecto-') && !k.startsWith(VERSION) && k !== SHARE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function receiveShare(request) {
  const form = await request.formData();
  const cache = await caches.open(SHARE);
  const files = form.getAll('files').filter((f) => typeof f === 'object' && f.size > 0);
  const meta = {
    at: Date.now(),
    title: String(form.get('title') || ''),
    text: String(form.get('text') || ''),
    url: String(form.get('url') || ''),
    files: files
      .slice(0, 5)
      .map((f, i) => ({ key: `/__share/file/${i}`, name: f.name, type: f.type })),
  };
  await Promise.all(
    files.slice(0, 5).map((f, i) => cache.put(`/__share/file/${i}`, new Response(f))),
  );
  await cache.put('/__share/meta', new Response(JSON.stringify(meta)));
  return Response.redirect('/share?received=1', 303);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === 'POST' && url.pathname === '/share') {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) return;

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) await cache.put(request, res.clone());
        return res;
      }),
    );
    return;
  }

  // The on-device model: network first so updates arrive, cached copy so it works offline.
  if (url.pathname.startsWith('/models/')) {
    event.respondWith(
      fetch(request)
        .then(async (res) => {
          if (res.ok) await (await caches.open(ASSETS)).put(request, res.clone());
          return res;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone(); // clone before the page consumes the body
            caches.open(SHELL).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(async () => (await caches.match('/')) || Response.error()),
    );
  }
});
