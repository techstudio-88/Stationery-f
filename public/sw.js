/* KalamKosh service worker — app shell cache so the app opens without network.
   Data always comes from Supabase; only the shell is cached. */
const CACHE = 'kk-shell-v3';
const SHELL = ['/', '/icon.svg', '/manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache Supabase / third parties
  if (url.pathname.startsWith('/_next/static') || url.pathname === '/icon.svg' || url.pathname === '/manifest.json') {
    // Hashed build assets change on every deploy, so try the network first and
    // only fall back to the cache when offline — a stale chunk must never be
    // served for a fresh page (that is what used to white-screen after a deploy).
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error()))
    );
    return;
  }
  // navigations: network first, fall back to the cached shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => undefined);
          return res;
        })
        .catch(async () => {
          const hit = (await caches.match('/')) || (await caches.match(req));
          return hit || new Response('<h1>Offline</h1>', { status: 503, headers: { 'content-type': 'text/html' } });
        })
    );
  }
});