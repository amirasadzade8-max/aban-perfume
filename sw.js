/* گالری عطر آبان — offline-first service worker
   v11: split & optimized WebP images (cache-first — downloaded once, instant forever)
   + stale-while-revalidate HTML (repeat visitors paint the cached page instantly while a
   fresh copy is fetched in the background and stored for the next visit).
   Precache is only ./index.html, ./manifest.webmanifest and the two icons — NEVER the
   catalog photos (they load lazily as the customer scrolls and are cached on first use).
   Cross-origin requests (e.g. the Apps Script publicCatalog JSONP) are never intercepted or cached. */
const CACHE = 'aban-perfume-v11';
const INDEX_URL = './index.html';
const ASSETS = [
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

function isHtmlRequest(req) {
  if (req.mode === 'navigate') return true;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return false;
  return url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  /* Cross-origin (Apps Script JSONP, etc.): let the browser handle it directly — never intercept/cache. */
  if (new URL(req.url).origin !== self.location.origin) return;

  /* HTML: stale-while-revalidate.
     - Repeat visit: the cached page is returned immediately (no re-download wait); a fresh copy
       is requested in the background (cache: 'no-cache' → ETag revalidation) and saved for the
       next visit.
     - First visit / cache miss: wait for the network, storing what comes back; fall back to the
       cache if the network fails (offline). */
  if (isHtmlRequest(req)) {
    const network = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        return caches.open(CACHE)
          .then((cache) => cache.put(INDEX_URL, copy))
          .then(() => res);
      }
      return res;
    });
    event.respondWith(
      caches.match(INDEX_URL).then((hit) => {
        if (hit) {
          event.waitUntil(network.then(() => {}, () => {}));
          return hit;
        }
        return network.catch(() =>
          caches.match(INDEX_URL).then((cached) => cached || Response.error())
        );
      })
    );
    return;
  }

  /* Static assets (./images/*.webp, icons, manifest): cache-first; then network and store. */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;

      return fetch(req).then((res) => {
        if (res && res.ok && new URL(req.url).origin === self.location.origin) {
          const copy = res.clone();
          event.waitUntil(
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {})
          );
        }
        return res;
      });
    })
  );
});
