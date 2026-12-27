const PREFIX = 'nitzanim-vault-01-shell-';
const CACHE = `${PREFIX}v20`;
const ROOT = new URL('./', self.location.href);
const INDEX = new URL('index.html', ROOT).href;
const shell = [
  ROOT.href, INDEX, 'realtime-config.js', 'data/vault-campaign.json',
  'css/tokens.css?v=4', 'css/vault-v4.css?v=4', 'js/vault-v4.js?v=4',
  'css/vault-v5.css?v=5', 'js/vault-campaign-chrome.js', 'css/vault-campaign.css',
  'js/vault-campaign-state.js', 'js/vault-campaign-room.js', 'js/vault-campaign-missions.js', 'js/vault-campaign-ui.js', 'css/fonts/secular-one-hebrew.woff2', 'assets/nitzi.svg', 'css/race-free-entry.css', 'css/fonts/rubik-hebrew-latin.woff2', 'css/race-assist.css', 'js/race-assist.js', 'css/race-practice.css', 'js/race-practice.js', 'js/race-free-entry.js', 'css/nitzanim-official.webp',
  'css/fonts/fira-code-latin-400-normal.woff2', 'assets/route.svg',
  ...['light', 'notes', 'gloves', 'timer', 'tape', 'camera'].map(id => `assets/gear-${id}.svg`),
].map(path => new URL(path, ROOT).href);
const resilientPaths = new Set(shell);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== ROOT.origin || !url.href.startsWith(ROOT.href)) return;
  const nav = event.request.mode === 'navigate' && [ROOT.pathname, new URL(INDEX).pathname].includes(url.pathname);
  if (!nav && !resilientPaths.has(url.href)) return;
  const cache = caches.open(CACHE);
  const key = nav ? ROOT.href : url.href;
  const saved = cache.then(storage => storage.match(key));
  const refresh = async () => {
    const response = await fetch(event.request);
    if (response.ok) await (await cache).put(key, response.clone());
    return response;
  };
  if (nav) {
    event.respondWith((async () => {
      try {
        const online = await refresh();
        return online.ok ? online : (await saved) || online;
      } catch {
        return (await saved) || Response.error();
      }
    })());
  } else if (url.pathname.endsWith('.json')) {
    const refreshed = refresh().catch(() => Response.error());
    event.waitUntil(refreshed.then(() => {}));
    event.respondWith(saved.then(response => response || refreshed));
  } else {
    event.respondWith(saved.then(response => response || refresh()));
  }
});
