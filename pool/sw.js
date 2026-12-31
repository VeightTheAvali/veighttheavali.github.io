const POOL_CACHE = "veight-pool-v2";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-maskable.svg",
  "./css/base.css",
  "./css/components.css",
  "./css/scoreboard.css",
  "./js/firebase-config.js",
  "./js/elo.js",
  "./js/snooker-engine.js",
  "./js/killer-engine.js",
  "./js/tournament-engine.js",
  "./js/state.js",
  "./js/cloud-sync.js",
  "./js/ui-helpers.js",
  "./js/views/leaderboard.js",
  "./js/views/feed.js",
  "./js/views/play.js",
  "./js/views/snooker-board.js",
  "./js/views/killer-board.js",
  "./js/views/h2h.js",
  "./js/views/profile.js",
  "./js/app.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(POOL_CACHE).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== POOL_CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      const networkFetch = fetch(event.request).then(res => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(POOL_CACHE).then(cache => cache.put(event.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
