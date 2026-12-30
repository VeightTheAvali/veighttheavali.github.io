"use strict";

const CACHE_NAME = "ochepro-offline-v18";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./tv.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon.svg",
  "./icons/icon-maskable.svg",
  "./css/base.css",
  "./css/components.css",
  "./css/match.css",
  "./css/overlays.css",
  "./css/tv.css",
  "./js/state.js",
  "./js/checkout.js",
  "./js/ui-feedback.js",
  "./js/dartboard.js",
  "./js/tv-broadcast.js",
  "./js/tv-extras.js",
  "./js/firebase-config.js",
  "./js/tv-cloud.js",
  "./js/account-cloud.js",
  "./js/profiles.js",
  "./js/admin-panel.js",
  "./js/match-engine.js",
  "./js/elo.js",
  "./js/cricket.js",
  "./js/bull-up.js",
  "./js/practice-engine.js",
  "./js/tournaments.js",
  "./js/koth.js",
  "./js/pro-analytics.js",
  "./js/online-match.js",
  "./js/players-data.js",
  "./js/router.js",
  "./js/views/play.js",
  "./js/views/match.js",
  "./js/views/live-stats.js",
  "./js/views/practice.js",
  "./js/views/tourneys.js",
  "./js/views/stats.js",
  "./js/views/players.js",
  "./js/app.js",
  "./js/tv-app.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Never intercept cross-origin Firebase / API / CDN live requests; let them go to network
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first for HTML navigations so updates land cleanly, falling back to cache offline
  if (req.mode === "navigate" || req.destination === "document") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
    );
    return;
  }

  // Stale-while-revalidate for local static assets (CSS/JS/icons)
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => null);
      return cached || fetchPromise;
    })
  );
});
