/* گالری عطر آبان — offline-first service worker
   v10: require admin approval before customer purchase stamps count; HTML navigations are network-first (fresh fixes when online), assets cache-first.
   Cross-origin requests (e.g. the Apps Script publicCatalog JSONP) are never intercepted or cached. */
const CACHE = 'aban-perfume-v10';
const ASSETS = [
  './',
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

  /* HTML: network-first, so customers scanning the QR always get the latest page
     when online; fall back to the cached page when offline. */
  if (isHtmlRequest(req)) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok && new URL(req.url).origin === self.location.origin) {
            const copyForReq = res.clone();
            const copyForIndex = req.mode === 'navigate' ? res.clone() : null;
            caches.open(CACHE).then((cache) => {
              cache.put(req, copyForReq);
              if (copyForIndex) cache.put('./index.html', copyForIndex);
            });
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true })
          .then((hit) => hit || caches.match('./index.html'))
          .then((hit) => hit || caches.match('./')))
    );
    return;
  }

  /* Static assets: cache-first, then network and update cache. */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;

      return fetch(req).then((res) => {
        if (res && res.ok && new URL(req.url).origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
