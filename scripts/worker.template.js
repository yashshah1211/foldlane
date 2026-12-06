/* Replaced by the static-export postbuild. */
const prefix = 'foldlane-shell-';
const cacheName = prefix + '__BUILD__';
const assets = /* ASSET_URLS */ [];
// Next can request an escaped segment such as %5Bdirection%5D.
const paths = new Map(assets.map(url => [decodeURIComponent(url), url]));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map(url => new Request(url, { cache: 'reload' })));
  })());
});
// Default waiting lifecycle keeps old clients on their matching build until all close.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return;
  }
  const key = paths.get(pathname) ?? (request.mode === 'navigate' ? paths.get(pathname + '/') : undefined);
  if (!key) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(key)) || fetch(request);
  })());
});
