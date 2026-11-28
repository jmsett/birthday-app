// Increment the release name whenever any app-shell asset changes.
const CACHE_PREFIX = 'dayglow-shell-';
const CACHE = `${CACHE_PREFIX}v6`;
const ASSETS = ['./', './index.html', './styles.css', './app.js', './core.js', './manifest.webmanifest?v=birthdays-install-2', './assets/icon.svg?v=synthwave-1', './assets/icon-192.png?v=synthwave-1', './assets/icon-512.png?v=synthwave-1', './assets/icon-maskable-512.png?v=synthwave-1', './assets/apple-touch-icon.png?v=synthwave-1'];
self.addEventListener('install', event => {
  // Leave updates waiting until all old app windows close: never mix shell versions.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    // Revalidate installation metadata independently of the cached app shell.
    if (url.pathname.endsWith('/manifest.webmanifest')) {
      try {
        const response = await fetch(event.request, { cache: 'no-cache' });
        if (response.ok) { await cache.put(event.request, response.clone()); return response; }
      } catch { /* Fall back to cached metadata offline. */ }
    }
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch { if (event.request.mode === 'navigate') return cache.match('./index.html'); return Response.error(); }
  }));
});
