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
const VERSION = 'v39';
const CACHE = `sandfall-${VERSION}`;
const CORE = [
  '/', '/index.html', '/move-home.js?v=39', '/web-limit.js?v=39', '/web-limit.css?v=39', '/badges/app-store.svg', '/badges/google-play.png', '/style.css?v=39',
  '/shared.js?v=39', '/scenes.js?v=39', '/artwork.js?v=39', '/looks.js?v=39', '/runs.js?v=39', '/game.js?v=39', '/menu.js?v=39', '/menu.css?v=39', '/more-games.js?v=39', '/more-games.css?v=39', '/pwa.js?v=39',
  '/fonts/ManropeVariable.ttf', '/manifest.webmanifest', '/favicon.svg',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/icon-round-512.png', '/icons/icon.webp', '/icons/favicon.png', '/icons/games/cozy-hill.webp',
  '/icons/games/untangle.webp', '/icons/games/pour.webp', '/icons/games/kindred.webp', '/icons/games/spheresweeper.webp',
  '/assets/classic/paper.webp', '/assets/classic/flower-1.webp', '/assets/classic/flower-2.webp', '/assets/classic/flower-3.webp',
  '/assets/previews/classic-light.webp', '/assets/previews/classic-dark.webp', '/assets/previews/garden-light.webp', '/assets/previews/garden-dark.webp', '/assets/previews/candy-light.webp', '/assets/previews/candy-dark.webp', '/assets/previews/cabin-light.webp', '/assets/previews/cabin-dark.webp',
  '/assets/previews/winter-light.webp', '/assets/previews/winter-dark.webp', '/assets/previews/zen-light.webp', '/assets/previews/zen-dark.webp', '/assets/previews/neon-light.webp', '/assets/previews/neon-dark.webp',
  '/assets/neon/metal.webp', '/assets/neon/tunnel.webp', '/assets/neon/star-1.webp', '/assets/neon/star-2.webp', '/assets/neon/star-3.webp',
  '/assets/zen/stone.webp', '/assets/zen/basalt.webp', '/assets/zen/skin.webp', '/assets/zen/rake.webp', '/assets/zen/rings.webp', '/assets/zen/pebbles.webp', '/assets/zen/rock.webp',
  '/assets/zen/bamboo.webp', '/assets/zen/tunnel.webp', '/assets/zen/lotus-1.webp', '/assets/zen/lotus-2.webp', '/assets/zen/lotus-3.webp', '/assets/zen/ripples.webp', '/assets/zen/bamboo-shadow.webp',
  '/assets/candy/icing.webp', '/assets/candy/twist.webp', '/assets/candy/twist-up.webp', '/assets/candy/cane.webp', '/assets/candy/drops.webp', '/assets/candy/tunnel.webp',
  '/assets/candy/swirl-1.webp', '/assets/candy/swirl-2.webp', '/assets/candy/wrapped.webp',
  '/assets/winter/ice.webp', '/assets/winter/frost.webp', '/assets/winter/bank.webp', '/assets/winter/bank-up.webp', '/assets/winter/mound.webp', '/assets/winter/tunnel.webp', '/assets/winter/snowflakes.webp',
  '/assets/winter/cap-1.webp', '/assets/winter/cap-2.webp', '/assets/winter/cap-3.webp', '/assets/winter/flake-1.webp', '/assets/winter/flake-2.webp', '/assets/winter/flake-3.webp',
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
  if (sameOrigin && url.pathname === '/app-region.json') return; // where the player is now (web-limit.js): never an old answer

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
