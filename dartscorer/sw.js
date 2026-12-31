"use strict";

const APP_VERSION = "2.13.1";
const CACHE_NAME = "ochepro-offline-v" + APP_VERSION;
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
  "./js/tv-wall.js",
  "./js/account-cloud.js",
  "./js/profiles.js",
  "./js/admin-panel.js",
  "./js/match-engine.js",
  "./js/elo.js",
  "./js/cricket.js",
  "./js/party-games.js",
  "./js/bull-up.js",
  "./js/practice-engine.js",
  "./js/tournaments.js",
  "./js/koth.js",
  "./js/coach-engine.js",
  "./js/leg-worm.js",
  "./js/venue.js",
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

  // Network-first for all local assets so deploys land immediately, falling back to cache offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
