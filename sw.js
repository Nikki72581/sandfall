/* Sandfall service worker: makes the game load and play offline.
 *
 * How updates work: the page itself is fetched from the network first, so a
 * new deploy shows up on the next launch whenever you're online. Everything
 * else (scripts, styles, icons, fonts) is served from the cache straight
 * away and quietly refreshed in the background, so it's fast and current.
 * Bump VERSION to force every file to be fetched fresh.
 *
 * RELEASES: index.html loads style.css and every script with a ?v= number.
 * Raise that number (here and in index.html) whenever those files change, so
 * a new page can never run with an old cached script. A new file must also be
 * added to CORE, or the game won't start offline.
 */
const VERSION = 'v26';
const CACHE = `sandfall-${VERSION}`;
const CORE = [
  '/', '/index.html', '/move-home.js?v=26', '/style.css?v=26',
  '/shared.js?v=26', '/scenes.js?v=26', '/artwork.js?v=26', '/looks.js?v=26', '/runs.js?v=26', '/game.js?v=26', '/more-games.js?v=26', '/more-games.css?v=26', '/pwa.js?v=26',
  '/fonts/ManropeVariable.ttf', '/manifest.webmanifest', '/favicon.svg',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/icon.svg',
  '/icons/games/untangle.svg', '/icons/games/pour.svg', '/icons/games/kindred.svg', '/icons/games/spheresweeper.svg',
  '/assets/classic/paper.webp', '/assets/classic/flower-1.webp', '/assets/classic/flower-2.webp', '/assets/classic/flower-3.webp',
  '/assets/cabin/honey.webp', '/assets/cabin/plank.webp', '/assets/cabin/walnut.webp', '/assets/cabin/grain.webp', '/assets/cabin/roof.webp', '/assets/cabin/maple-shadow.webp',
  '/assets/cabin/leaf-1.webp', '/assets/cabin/leaf-2.webp', '/assets/cabin/leaf-3.webp',
  '/assets/garden/turf.webp', '/assets/garden/oak.webp', '/assets/garden/plank.webp', '/assets/garden/vine-frame.webp', '/assets/garden/vine-top.webp', '/assets/garden/vine-low.webp',
  '/assets/garden/tunnel.webp', '/assets/garden/daisy.webp', '/assets/garden/daisy-2.webp', '/assets/garden/shade-left.webp', '/assets/garden/shade-right.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !isFont) return;

  // The page: network first, fall back to the cached copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put('/index.html', fresh.clone());
        return fresh;
      } catch {
        return (await caches.match('/index.html')) || (await caches.match('/'));
      }
    })());
    return;
  }

  // Everything else: answer from the cache, refresh it in the background.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req);
    const refresh = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    return cached || refresh;
  })());
});
