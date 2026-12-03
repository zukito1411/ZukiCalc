/* This template receives a content hash and an exact asset list during the build. */
const VERSION = '__BUILD_VERSION__';
const PRECACHE_PATHS = '__PRECACHE_MANIFEST__';
const SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = `zukicalc-${encodeURIComponent(SCOPE.pathname)}-`;
const CACHE_NAME = `${CACHE_PREFIX}${VERSION}`;
const INDEX_URL = new URL('index.html', SCOPE).href;
const SHELL_URLS = new Set(PRECACHE_PATHS.map(name => new URL(name, SCOPE).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll([...SHELL_URLS].map(url => new Request(url, { cache: 'reload' })));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
  // Updates wait until the user accepts them. Never interrupt an editing session.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const canonical = new URL(url.pathname, SCOPE.origin).href;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const shell = await cache.match(INDEX_URL);
      if (shell) return shell;
      try { return await fetch(request); }
      catch { return new Response('Open ZukiCalc once while connected to make it available offline.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    })());
    return;
  }
  // Only app assets are cached. Budgets and arbitrary same-origin requests are excluded.
  if (!SHELL_URLS.has(canonical)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(canonical);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') await cache.put(canonical, response.clone());
    return response;
  })());
});
