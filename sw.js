const CACHE = 'nitzanim-vault-01-shell-v2';
const ROOT = new URL('./', self.location.href).href;
const INDEX = new URL('index.html', ROOT).href;
const CONFIG = new URL('realtime-config.js', ROOT).href;
const CONTENT = new URL('data/sync-vault.json', ROOT).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([ROOT, INDEX, CONFIG, CONTENT])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('nitzanim-vault-01-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(ROOT) || event.request.method !== 'GET') return;
  const nav = event.request.mode === 'navigate';
  const key = nav ? ROOT : url.href;
  if (!nav && key !== CONFIG && key !== CONTENT) return;
  // Keep Pages usable if a device has no network or gets a transient outage response.
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (!response.ok) return (await caches.match(key)) || response;
      const cache = await caches.open(CACHE);
      await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const cached = await caches.match(key);
      if (cached) return cached;
      throw error;
    }
  })());
});
