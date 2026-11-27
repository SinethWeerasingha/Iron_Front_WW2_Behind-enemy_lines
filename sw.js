/* IRON FRONT: WW2 — service worker.
 * Precaches the game so it runs offline after the first successful load. Cache-first for same-origin GETs.
 * Bump VERSION whenever you deploy changed files: the old cache is deleted on activation, and the page shows
 * an "Update now" prompt instead of switching versions mid-mission.
 * All URLs are relative, so this works from a GitHub Pages project path such as /REPOSITORY/. */
const VERSION = 'ironfront-v1.0.0';
const CORE = [
  './', './index.html', './style.css', './manifest.json',
  './js/utils.js', './js/save.js', './js/audio.js', './js/input.js', './js/mobile.js', './js/camera.js', './js/particles.js',
  './js/collision.js', './js/map.js', './js/sprites.js', './js/weapons.js', './js/bullets.js', './js/player.js', './js/enemy.js',
  './js/missions.js', './js/world.js', './js/hud.js', './js/ui.js', './js/game.js', './js/main.js',
  './assets/images/ui/icon-192.png', './assets/images/ui/icon-512.png', './assets/images/ui/icon-maskable-512.png', './assets/images/ui/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(CORE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ironfront-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page asks for activation only when the player chooses "Update now".
self.addEventListener('message', (event) => { if (event.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
