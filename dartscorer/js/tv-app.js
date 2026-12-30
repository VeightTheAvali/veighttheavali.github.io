"use strict";

/* ============================================================================
   STANDALONE TV BROADCAST PAGE BOOTSTRAP (tv.html)
   URL params:
     ?layout=clean|stats|hud
     ?bg=dark|stage|chroma|transparent
     ?room=XXXXX
     ?obs=1 (or ?controls=0) -> hides floating controls for OBS Browser Source
   ============================================================================ */
initTVTransport();
if (typeof initTVKeyboardShortcuts === "function") initTVKeyboardShortcuts();

(function bootstrapTVPage() {
  const params = new URLSearchParams(window.location.search || "");
  const hash = window.location.hash || "";

  const rawLayout = params.get("layout") || (hash.startsWith("#tv=") ? hash.slice(4) : "clean");
  const layout = ["clean", "stats", "hud", "tourney"].includes(rawLayout) ? rawLayout : "clean";

  const rawBg = params.get("bg");
  if (rawBg && ["dark", "stage", "chroma", "transparent"].includes(rawBg)) {
    ui.tv.hudBg = rawBg;
  }

  const rawPos = params.get("pos");
  if (rawPos && ["bl", "br", "tl", "tr"].includes(rawPos)) {
    ui.tv.hudPos = rawPos;
  }
  const rawScale = parseFloat(params.get("scale"));
  if (Number.isFinite(rawScale) && rawScale >= 0.8 && rawScale <= 1.3) {
    ui.tv.hudScale = Math.round(rawScale * 10) / 10;
  }

  const cleanObs = params.get("obs") === "1" || params.get("controls") === "0";
  ui.tv.cleanObs = cleanObs;
  if (cleanObs || ui.tv.hudBg === "transparent") {
    ui.tv.hudAdminCollapsed = true;
  }

  ui.tv.isTVMode = true;
  ui.tv.inTabPreview = false;
  ui.tv.layout = layout;

  document.body.classList.add("tv-mode");
  if (cleanObs) document.body.classList.add("tv-clean-obs");
  applyTVBackgroundClasses();

  try {
    const cached = localStorage.getItem(TV_STORAGE_KEY);
    if (cached) ui.tv.payload = JSON.parse(cached);
  } catch (_) {}

  renderTVView();
  if (ui.tv.layout === "hud") scheduleHudAutoDrawer();

  // Request same-device sync (BroadcastChannel / window.opener)
  try { if (ui.tv.channel) ui.tv.channel.postMessage({ type: "TV_REQUEST_SYNC" }); } catch (_) {}
  try { if (window.opener && !window.opener.closed) window.opener.postMessage({ type: "TV_REQUEST_SYNC" }, "*"); } catch (_) {}

  // Keep TV display awake over HTTPS
  updateWakeLockState();

  // Multi-Board TV Wall mode (?wall=1 or ?rooms=CODE1,CODE2)
  const roomsParam = (params.get("rooms") || "").trim();
  const venueParam = (params.get("venue") || "").trim();
  if (params.get("wall") === "1" || roomsParam.includes(",") || (roomsParam.length >= 4 && params.get("wall") !== "0")) {
    const codes = roomsParam ? roomsParam.split(",").map(s => s.trim()).filter(Boolean) : [];
    if (typeof startTVWallMode === "function") {
      startTVWallMode(codes, venueParam);
      return;
    }
  }

  // Auto-join phone-hosted wireless room if ?room=XXXXX is provided
  const roomParam = (params.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (roomParam.length >= 4 && roomParam.length <= 8) {
    connectTVToRoom(roomParam);
  }
})();
