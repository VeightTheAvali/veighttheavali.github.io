"use strict";

/* ============================================================================
   5. TV BROADCAST SYNC ENGINE, FIREBASE LINK & 16:9 RENDERER
   ============================================================================ */
function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < TV_ROOM_CODE_LEN; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function applyTVBackgroundClasses() {
  const root = document.getElementById("tv-root");
  const isTransparent = ui.tv.isTVMode && ui.tv.layout === "hud" && ui.tv.hudBg === "transparent";
  document.documentElement.classList.toggle("tv-bg-transparent", isTransparent);
  document.body.classList.toggle("tv-bg-transparent", isTransparent);
  if (root) {
    root.dataset.hudPos = ui.tv.hudPos || "br";
    root.classList.toggle("tv-is-hud", ui.tv.layout === "hud");
    root.classList.remove("hud-bg-dark", "hud-bg-chroma", "hud-bg-stage", "hud-bg-transparent");
    if (ui.tv.layout === "hud") {
      root.classList.add("hud-bg-" + (ui.tv.hudBg || "dark"));
    }
  }
}

function requestWakeLock() {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator) || !navigator.wakeLock?.request) return;
  if (document.visibilityState && document.visibilityState !== "visible") return;
  if (ui.tv.wakeLock && !ui.tv.wakeLock.released) return;
  navigator.wakeLock.request("screen").then(lock => {
    ui.tv.wakeLock = lock;
    lock.addEventListener("release", () => {
      if (ui.tv.wakeLock === lock) ui.tv.wakeLock = null;
    });
  }).catch(() => {});
}

function releaseWakeLock() {
  const lock = ui.tv.wakeLock;
  ui.tv.wakeLock = null;
  if (lock) {
    try { lock.release().catch(() => {}); } catch (_) {}
  }
}

function updateWakeLockState() {
  if (typeof ui !== "undefined" && ui.settings && ui.settings.keepScreenAwake === false) {
    releaseWakeLock();
    return;
  }
  const shouldHold =
    ui.tv.isTVMode ||
    !!getActiveMatch() ||
    !!ui.bullUp ||
    !!ui.practice.active ||
    !!ui.partyActive ||
    (ui.tv.wireless.role === "phone" && !ui.tv.wireless.manualDisconnect && ["hosting", "connected", "connecting", "reconnecting"].includes(ui.tv.wireless.status));
  if (shouldHold) requestWakeLock();
  else releaseWakeLock();
}

function buildTVShareUrl(layout = "clean", bg = null, obs = false, roomCode = "") {
  const url = new URL("tv.html", window.location.href);
  url.hash = "";
  url.searchParams.set("layout", ["clean", "stats", "hud", "tourney"].includes(layout) ? layout : "clean");
  if (bg && ["dark", "stage", "chroma", "transparent"].includes(bg) && (bg !== "dark" || layout === "hud")) {
    if (bg !== "dark") url.searchParams.set("bg", bg);
  }
  if (obs) url.searchParams.set("obs", "1");
  if (roomCode) url.searchParams.set("room", roomCode);
  if (layout === "hud") {
    if (ui.tv.hudPos && ui.tv.hudPos !== "br") url.searchParams.set("pos", ui.tv.hudPos);
    if (ui.tv.hudScale && ui.tv.hudScale !== 1) url.searchParams.set("scale", String(ui.tv.hudScale));
  }
  return url.toString();
}

function copyTVShareUrl(inputId = "tv-share-url") {
  const el = document.getElementById(inputId);
  const text = el ? el.value : "";
  if (!text) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      toast("Link copied", "em");
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
}

function fallbackCopyText(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand("copy");
    ta.remove();
    toast("Link copied", "em");
  } catch (_) {
    toast("Copy failed. Long-press link to copy", "am");
  }
}

function renderTVQRCodeHTML(url) {
  if (typeof qrcode !== "function" || !url) {
    return `<div class="muted text-xs" style="text-align:center;padding:8px 0;">Copy the link below or enter the room code on the TV.</div>`;
  }
  try {
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    return `<div class="tv-qr-box" title="Scan on TV, tablet, or laptop">${qr.createSvgTag({ scalable: true, margin: 2 })}</div>`;
  } catch (_) {
    return `<div class="muted text-xs" style="text-align:center;padding:8px 0;">Copy the link below or enter the room code on the TV.</div>`;
  }
}

function setShareLayout(mode) {
  if (!["clean", "stats", "hud", "obs"].includes(mode)) return;
  ui.tv.shareLayout = mode;
  refreshTVSheetIfOpen();
}

function refreshTVSheetIfOpen(force = false) {
  const sheetEl = document.querySelector && document.querySelector("[data-tv-sheet='1']");
  if (!sheetEl) {
    lastTVSheetSig = "";
    return;
  }
  const sig = getTVSheetSignature();
  if (!force && sig === lastTVSheetSig) return;
  lastTVSheetSig = sig;
  openTVSheet();
}

function syncViewerRoomParam(roomCode) {
  if (!ui.tv.isTVMode || ui.tv.inTabPreview || window.location.protocol === "about:") return;
  try {
    const url = new URL(window.location.href);
    if (roomCode) url.searchParams.set("room", roomCode);
    else url.searchParams.delete("room");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch (_) {}
}

let lastTVSheetSig = "";

function getTVSheetSignature() {
  const w = ui.tv.wireless;
  return [ui.tv.shareLayout, w.status, w.roomCode, w.viewerCount, w.errorMsg].join("|");
}

function toggleTaleOfTape(forceVal = null) {
  ui.tv.taleOfTape = forceVal !== null ? !!forceVal : !ui.tv.taleOfTape;
  if (ui.tv.isTVMode && !ui.tv.inTabPreview) {
    renderTVView();
  } else {
    broadcastTVState();
    if (ui.tv.isTVMode) renderTVView();
  }
}

function setHudLowerThird(tag, title, sub = "", accent = "#38bdf8") {
  ui.tv.lowerThird = { tag, title, sub, accent };
  if (ui.tv.isTVMode && !ui.tv.inTabPreview) renderTVView();
  else {
    broadcastTVState();
    if (ui.tv.isTVMode) renderTVView();
  }
}

function clearHudLowerThird() {
  ui.tv.lowerThird = null;
  if (ui.tv.isTVMode && !ui.tv.inTabPreview) renderTVView();
  else {
    broadcastTVState();
    if (ui.tv.isTVMode) renderTVView();
  }
}

function applyCustomLowerThird() {
  const tag = (document.getElementById("lt-tag")?.value || "LIVE UPDATE").trim();
  const title = (document.getElementById("lt-title")?.value || "").trim();
  const sub = (document.getElementById("lt-sub")?.value || "").trim();
  if (!title) { toast("Enter a banner title", "am"); return; }
  setHudLowerThird(tag, title, sub, "#71e3ed");
}

function triggerManualCallout(kind) {
  const p = ui.tv.payload;
  const actName = p?.match?.players?.[p.match.currentTurnIndex]?.name || "PLAYER";
  let co = null;
  if (kind === "180") co = makeCallout("180", "180", actName, "#e0b94d", "rgba(224,185,77,0.35)");
  else if (kind === "break") co = makeCallout("break", "BREAK OF THROW", `${actName} breaks throw`, "#e0b94d", "rgba(224,185,77,0.35)");
  else if (kind === "checkout") co = makeCallout("checkout", "GAME SHOT", `${actName} checks out`, "#71e3ed", "rgba(113,227,237,0.35)");
  else if (kind === "9dart") co = makeCallout("180", "9-DART FINISH", actName, "#e0b94d", "rgba(224,185,77,0.35)");
  if (!co) return;
  if (ui.tv.isTVMode && !ui.tv.inTabPreview) {
    handleIncomingTVPayload({ ...(ui.tv.payload || {}), callout: co });
  } else {
    broadcastTVState(co);
  }
}

function initTVTransport() {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      ui.tv.channel = new BroadcastChannel(TV_CHANNEL_NAME);
      ui.tv.channel.onmessage = (e) => {
        if (!e.data) return;
        if (e.data.type === "TV_STATE") handleIncomingTVPayload(e.data.payload);
        else if (e.data.type === "TV_REQUEST_SYNC" && !ui.tv.isTVMode) broadcastTVState(null, null, null, true);
      };
    }
  } catch (_) {}

  window.addEventListener("storage", (e) => {
    if (e.key === TV_STORAGE_KEY && e.newValue && ui.tv.isTVMode) {
      try { handleIncomingTVPayload(JSON.parse(e.newValue)); } catch (_) {}
    }
  });

  window.addEventListener("message", (e) => {
    if (!e.data) return;
    if (e.data.type === "TV_STATE" && ui.tv.isTVMode) handleIncomingTVPayload(e.data.payload);
    else if (e.data.type === "TV_REQUEST_SYNC" && !ui.tv.isTVMode) broadcastTVState(null, null, null, true);
  });

  let tvResizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(tvResizeTimer);
    tvResizeTimer = setTimeout(() => {
      if (ui.tv.isTVMode) renderTVView();
      else if (getActiveMatch() && ui.inputMode === "board" && typeof renderActiveMatch === "function") renderActiveMatch();
      else if (typeof getActiveCricket === "function" && getActiveCricket() && ui.cricketInputMode === "board" && typeof renderActiveCricket === "function") renderActiveCricket();
      else if (ui.partyActive && ui.partyActive.inputMode === "board" && typeof renderActivePartyGame === "function") renderActivePartyGame();
      else if (ui.practice.active && ui.practice.inputMode === "board" && typeof renderActivePractice === "function") renderActivePractice();
    }, 150);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") handleTVVisibilityOrNetwork();
  });

  window.addEventListener("online", () => {
    handleTVVisibilityOrNetwork();
  });
}

function makeCallout(type, title, subtitle, accent, glow) {
  return { id: uid("co"), type, title, subtitle, accent, glow, ts: Date.now() };
}

function wouldWinLegSet(m, playerIdx) {
  const target = legsNeededToWin(m.config);
  const nextLegs = m.players[playerIdx].legsWon + 1;
  if (nextLegs < target) return false;
  if (!m.config.twoClearLegs || m.players.length < 2) return true;
  const maxOther = Math.max(...m.players.filter((_, i) => i !== playerIdx).map(p => p.legsWon));
  if (nextLegs - maxOther >= 2) return true;
  if (m.config.suddenDeathCap > 0 && nextLegs >= target + m.config.suddenDeathCap) return true;
  return false;
}

function getMatchPressureState(m) {
  const target = legsNeededToWin(m.config);
  const setsTarget = setsNeededToWin(m.config);
  const isDecidingSet = m.config.setsTarget > 1 && m.players.every(p => p.setsWon === setsTarget - 1);
  const maxLegs = Math.max(...m.players.map(p => p.legsWon));
  const minLegs = Math.min(...m.players.map(p => p.legsWon));

  if (m.config.twoClearLegs && m.players.length >= 2) {
    if (m.config.suddenDeathCap > 0) {
      const sdLevel = target + m.config.suddenDeathCap - 1;
      if (maxLegs >= sdLevel && maxLegs === minLegs) {
        return { type: "sudden-death", label: "SUDDEN-DEATH LEG" };
      }
    }
    if ((maxLegs >= target && Math.abs(maxLegs - minLegs) <= 1) || (maxLegs === target - 1 && minLegs === target - 1)) {
      return { type: "tie-break", label: "TIE-BREAK · 2 CLEAR" };
    }
  } else if (m.players.length === 2 && m.players[0].legsWon === target - 1 && m.players[1].legsWon === target - 1) {
    if (isDecidingSet) return { type: "sudden-death", label: "DECIDING SET · LAST LEG" };
    if (m.config.setsTarget === 1 && target > 1) return { type: "tie-break", label: "DECIDING LEG" };
  }
  if (isDecidingSet) return { type: "deciding-set", label: "DECIDING SET" };
  return null;
}

function getNineDartState(m, score, legDartsLive) {
  if (m.config.startScore !== 501) return null;
  if (legDartsLive < 6 || legDartsLive >= 9) return null;
  const dartsToNine = 9 - legDartsLive;
  const route = getCheckout(score, dartsToNine, m.config.outMode);
  if (!route) return null;
  return { dartsToNine, route };
}

function buildTVPayload(callout = null, finishedMatch = null, visitFlash = null, legRecap = null) {
  const getTourneyName = (meta) => {
    if (!meta || !meta.tourneyId) return null;
    const t = state.tournaments.find(x => x.id === meta.tourneyId);
    return t ? t.name : null;
  };
  const sharedMeta = {
    branding: ui.tv.branding || { eventName: "", logoUrl: "", accent: "" },
    tourneyBoard: typeof buildTVTourneySnapshot === "function" ? buildTVTourneySnapshot() : null,
    idle: typeof buildTVIdleSnapshot === "function" ? buildTVIdleSnapshot() : null
  };

  const buildTotData = (playersArr) => {
    if (!playersArr || playersArr.length < 2) return null;
    const p1 = playersArr[0].id, p2 = playersArr[1].id;
    return {
      c1: computeCareerPlayerStats(p1),
      c2: computeCareerPlayerStats(p2),
      e1: typeof getPlayerElo === "function" ? getPlayerElo(p1) : null,
      e2: typeof getPlayerElo === "function" ? getPlayerElo(p2) : null,
      h2h: computeH2H(p1, p2)
    };
  };

  if (finishedMatch) {
    const stats = computeMatchStats(finishedMatch);
    return {
      ...sharedMeta,
      ts: Date.now(),
      status: "finished",
      layoutHint: ui.tv.layout,
      callout,
      visitFlash,
      legRecap,
      taleOfTape: false,
      lowerThird: ui.tv.lowerThird,
      winner: getPlayer(finishedMatch.winnerId),
      match: {
        id: finishedMatch.id,
        tourneyName: getTourneyName(finishedMatch.meta),
        config: finishedMatch.config,
        setNumber: finishedMatch.setNumber || 1,
        legNumber: finishedMatch.legNumber || (finishedMatch.legHistory?.length || 1),
        currentTurnIndex: 0,
        legStarterIndex: 0,
        legHistory: finishedMatch.legHistory || [],
        pressure: null,
        tot: buildTotData(finishedMatch.players),
        players: finishedMatch.players.map(pl => {
          const info = getPlayer(pl.id);
          return {
            ...pl,
            liveScore: 0,
            name: info.name,
            color: info.color,
            flag: info.flag || "",
            seed: info.seed || "",
            checkout: null,
            matchDart: false,
            setDart: false,
            nineDart: null
          };
        }),
        visitDarts: [],
        inputMode: ui.inputMode,
        keypadBuf: "",
        stats
      }
    };
  }

  const m = getActiveMatch();
  if (m) {
    const live = computeLiveState(m);
    const stats = computeMatchStats(m);
    const setsTarget = setsNeededToWin(m.config);
    return {
      ...sharedMeta,
      ts: Date.now(),
      status: "active",
      layoutHint: ui.tv.layout,
      callout,
      visitFlash,
      legRecap,
      taleOfTape: ui.tv.taleOfTape,
      lowerThird: ui.tv.lowerThird,
      match: {
        id: m.id,
        tourneyName: getTourneyName(m.meta),
        config: m.config,
        setNumber: m.setNumber,
        legNumber: m.legNumber,
        currentTurnIndex: m.currentTurnIndex,
        legStarterIndex: m.legStarterIndex,
        legHistory: m.legHistory,
        pressure: getMatchPressureState(m),
        tot: buildTotData(m.players),
        players: m.players.map((pl, idx) => {
          const info = getPlayer(pl.id);
          const act = idx === m.currentTurnIndex;
          const sc = act ? live.score : pl.score;
          const dl = act ? live.dartsLeft : 3;
          const co = act && live.startedIn ? getCheckout(sc, dl, m.config.outMode, info) : null;
          const legDartsLive = stats[pl.id].legDarts + (act ? ui.visitDarts.length : 0);
          const canWinLeg = act && !!co && wouldWinLegSet(m, idx);
          const matchDart = canWinLeg && (pl.setsWon + 1 >= setsTarget);
          const setDart = canWinLeg && !matchDart && m.config.setsTarget > 1;
          const nineDart = act && live.startedIn ? getNineDartState(m, sc, legDartsLive) : null;
          const oneDartFinish = act && live.startedIn && !!getCheckout(sc, 1, m.config.outMode, info);
          const dartsAtDouble = oneDartFinish ? dl : 0;
          const throwerName = pl.memberIds && pl.memberIds.length
            ? getPlayer(pl.memberIds[(pl.memberCursor || 0) % pl.memberIds.length]).name
            : "";
          const eloRec = typeof getPlayerElo === "function" && !info.isBot && !info.isTeam ? getPlayerElo(pl.id) : null;
          return {
            ...pl,
            liveScore: sc,
            name: info.name,
            color: info.color,
            flag: info.flag || "",
            seed: info.seed || "",
            throwerName,
            elo: eloRec ? eloRec.rating : 1000,
            checkout: co,
            dartsAtDouble,
            legDartsLive,
            matchDart,
            setDart,
            nineDart
          };
        }),
        visitDarts: ui.visitDarts,
        inputMode: ui.inputMode,
        keypadBuf: ui.keypadBuf,
        stats
      }
    };
  }

  const crk = typeof getActiveCricket === "function" ? getActiveCricket() : null;
  if (crk && typeof buildTVCricketSnapshot === "function") {
    return {
      ...sharedMeta,
      ts: Date.now(),
      status: "cricket",
      layoutHint: ui.tv.layout,
      callout,
      taleOfTape: false,
      lowerThird: ui.tv.lowerThird,
      cricket: buildTVCricketSnapshot(crk)
    };
  }

  if (ui.bullUp) {
    return {
      ...sharedMeta,
      ts: Date.now(),
      status: "bullup",
      layoutHint: ui.tv.layout,
      callout,
      taleOfTape: false,
      lowerThird: ui.tv.lowerThird,
      bullUp: {
        players: ui.bullUp.players.map(pid => getPlayer(pid)),
        throws: ui.bullUp.throws.map(t => ({ ...t, player: getPlayer(t.playerId) })),
        nextPlayer: ui.bullUp.ordered ? null : getPlayer(ui.bullUp.pool[ui.bullUp.throws.length]),
        ordered: ui.bullUp.ordered ? ui.bullUp.ordered.map(pid => getPlayer(pid)) : null
      }
    };
  }

  return { ...sharedMeta, ts: Date.now(), status: "idle", layoutHint: ui.tv.layout, callout, taleOfTape: false, lowerThird: ui.tv.lowerThird };
}

function broadcastTVState(callout = null, finishedMatch = null, visitFlash = null, _force = false, legRecap = null) {
  if (ui.tv.isTVMode && !ui.tv.inTabPreview) return;
  const payload = buildTVPayload(callout, finishedMatch, visitFlash, legRecap);
  ui.tv.payload = payload;

  try { localStorage.setItem(TV_STORAGE_KEY, JSON.stringify(payload)); } catch (_) {}
  try { if (ui.tv.channel) ui.tv.channel.postMessage({ type: "TV_STATE", payload }); } catch (_) {}
  try {
    if (ui.tv.winRef && !ui.tv.winRef.closed) {
      ui.tv.winRef.postMessage({ type: "TV_STATE", payload }, "*");
    }
  } catch (_) {}
  pushCloudState(payload);

  if (ui.tv.isTVMode) handleIncomingTVPayload(payload);
}

function scheduleHudAutoDrawer() {
  clearTimeout(ui.tv.hudAutoTimer);
  clearTimeout(ui.tv.hudCloseTimer);
  if (!ui.tv.isTVMode || ui.tv.layout !== "hud" || ui.tv.hudDrawerMode !== "auto") return;
  const m = ui.tv.payload && ui.tv.payload.match;
  if (!m || ui.tv.payload.status !== "active") return;
  const actPl = m.players[m.currentTurnIndex];
  // Hide drawer immediately when player is mid-visit, on a checkout, or on a 9-dart alert
  if ((m.visitDarts && m.visitDarts.length > 0) || (actPl && (actPl.checkout || actPl.nineDart))) {
    if (ui.tv.hudDrawerOpen) {
      ui.tv.hudDrawerOpen = false;
      renderTVView();
    }
    return;
  }
  // Open drawer gently during pause between visits
  ui.tv.hudAutoTimer = setTimeout(() => {
    if (!ui.tv.isTVMode || ui.tv.layout !== "hud" || ui.tv.hudDrawerMode !== "auto") return;
    ui.tv.hudDrawerIndex = (ui.tv.hudDrawerIndex + 1) % HUD_STAT_CARDS.length;
    ui.tv.hudDrawerOpen = true;
    renderTVView();
    ui.tv.hudCloseTimer = setTimeout(() => {
      if (ui.tv.hudDrawerMode === "auto") {
        ui.tv.hudDrawerOpen = false;
        renderTVView();
        scheduleHudAutoDrawer();
      }
    }, 5200);
  }, 3600);
}

function handleIncomingTVPayload(payload) {
  if (!payload) return;
  ui.tv.payload = payload;
  ui.tv.lastSyncAt = Date.now();
  if (typeof payload.taleOfTape === "boolean") ui.tv.taleOfTape = payload.taleOfTape;
  if (payload.legRecap && payload.legRecap.id !== ui.tv.lastLegRecapId) {
    ui.tv.lastLegRecapId = payload.legRecap.id;
    ui.tv.legRecap = payload.legRecap;
    clearTimeout(ui.tv.legRecapTimer);
    ui.tv.legRecapTimer = setTimeout(() => {
      ui.tv.legRecap = null;
      if (ui.tv.isTVMode) renderTVView();
    }, 4200);
  }
  // Apply the phone's banner only when it changes, so a banner set on this screen stays
  if (payload.lowerThird !== undefined) {
    const sent = JSON.stringify(payload.lowerThird);
    if (sent !== ui.tv.lastSentLowerThird) {
      ui.tv.lastSentLowerThird = sent;
      ui.tv.lowerThird = payload.lowerThird;
    }
  }
  if (payload.callout && payload.callout.id !== ui.tv.lastCalloutId) {
    ui.tv.lastCalloutId = payload.callout.id;
    ui.tv.activeCallout = payload.callout;
    clearTimeout(ui.tv.calloutTimer);
    ui.tv.calloutTimer = setTimeout(() => {
      ui.tv.activeCallout = null;
      if (ui.tv.isTVMode) renderTVView();
    }, 2800);
  }
  if (payload.visitFlash && payload.visitFlash.id !== ui.tv.lastVisitFlashId) {
    ui.tv.lastVisitFlashId = payload.visitFlash.id;
    ui.tv.visitFlash = payload.visitFlash;
    clearTimeout(ui.tv.visitFlashTimer);
    ui.tv.visitFlashTimer = setTimeout(() => {
      ui.tv.visitFlash = null;
      if (ui.tv.isTVMode) renderTVView();
    }, 2400);
  }
  if (ui.tv.isTVMode) {
    renderTVView();
    if (ui.tv.layout === "hud") scheduleHudAutoDrawer();
  }
}

function openTVWindow(layout = "clean") {
  ui.tv.layout = layout;
  broadcastTVState();

  const proto = window.location.protocol;
  const canOpenUrl = proto === "http:" || proto === "https:" || proto === "file:";
  let win = null;

  try {
    if (canOpenUrl) {
      const targetUrl = buildTVShareUrl(layout, layout === "hud" ? ui.tv.hudBg : null, false);
      win = window.open(targetUrl, "ochepro_tv_window", "width=1280,height=720");
    } else {
      win = window.open("", "ochepro_tv_window", "width=1280,height=720");
      if (win && win.document) {
        const injectTag = "<scr" + "ipt>window.__OCHEPRO_TV_INIT=\"" + layout + "\";</scr" + "ipt>\n</head>";
        const html = "<!DOCTYPE html>\n" + document.documentElement.outerHTML.replace("</head>", injectTag);
        win.document.open();
        win.document.write(html);
        win.document.close();
      }
    }
  } catch (_) {
    win = null;
  }

  if (win) {
    ui.tv.winRef = win;
    setTimeout(() => broadcastTVState(), 350);
    setTimeout(() => broadcastTVState(), 1000);
    const lbl = layout === "clean" ? "Clean Broadcast" : layout === "stats" ? "Stats + Board" : "PDC Scorebug HUD";
    toast(`TV Window opened (${lbl})`, "em");
  } else {
    toast("Popup blocked. Opening TV mode here", "am");
    enterInTabTVMode(layout);
  }
}

function enterInTabTVMode(layout = "clean") {
  ui.tv.layout = layout;
  ui.tv.isTVMode = true;
  ui.tv.inTabPreview = true;
  ui.tv.payload = buildTVPayload();
  document.body.classList.add("tv-mode");
  document.getElementById("tv-root").classList.remove("hidden");
  applyTVBackgroundClasses();
  updateWakeLockState();
  renderTVView();
  if (layout === "hud") scheduleHudAutoDrawer();
}

function exitInTabTVMode() {
  clearTimeout(ui.tv.hudAutoTimer);
  clearTimeout(ui.tv.hudCloseTimer);
  ui.tv.isTVMode = false;
  ui.tv.inTabPreview = false;
  document.body.classList.remove("tv-mode");
  document.getElementById("tv-root").classList.add("hidden");
  applyTVBackgroundClasses();
  updateWakeLockState();
  if (typeof render === "function") render();
}

function setTVLayout(layout) {
  ui.tv.layout = layout;
  if (ui.tv.isTVMode) {
    if (!ui.tv.inTabPreview && window.location.protocol !== "about:") {
      try {
        const url = new URL(window.location.href);
        if (url.pathname.endsWith("/tv.html") || url.pathname === "tv.html" || url.searchParams.has("layout")) {
          url.searchParams.set("layout", layout);
          history.replaceState(null, "", url.pathname + url.search + url.hash);
        } else {
          history.replaceState(null, "", "#tv=" + layout);
        }
      } catch (_) {}
    }
    applyTVBackgroundClasses();
    renderTVView();
    if (layout === "hud") scheduleHudAutoDrawer();
  } else {
    broadcastTVState();
  }
}

function cycleHudBg() {
  const order = ["dark", "stage", "chroma", "transparent"];
  ui.tv.hudBg = order[(order.indexOf(ui.tv.hudBg) + 1) % order.length];
  if (ui.tv.isTVMode && !ui.tv.inTabPreview && window.location.protocol !== "about:") {
    try {
      const url = new URL(window.location.href);
      if (url.pathname.endsWith("/tv.html") || url.pathname === "tv.html" || url.searchParams.has("bg")) {
        if (ui.tv.hudBg === "dark") url.searchParams.delete("bg");
        else url.searchParams.set("bg", ui.tv.hudBg);
        history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    } catch (_) {}
  }
  applyTVBackgroundClasses();
  renderTVView();
}

function toggleHudDrawerControl() {
  if (ui.tv.hudDrawerMode === "auto") {
    ui.tv.hudDrawerMode = "pinned";
    ui.tv.hudDrawerOpen = true;
  } else if (ui.tv.hudDrawerMode === "pinned") {
    ui.tv.hudDrawerIndex = (ui.tv.hudDrawerIndex + 1) % HUD_STAT_CARDS.length;
    if (ui.tv.hudDrawerIndex === 0) {
      ui.tv.hudDrawerMode = "off";
      ui.tv.hudDrawerOpen = false;
    }
  } else {
    ui.tv.hudDrawerMode = "auto";
    ui.tv.hudDrawerOpen = false;
    scheduleHudAutoDrawer();
  }
  renderTVView();
}

function selectHudStat(index) {
  clearTimeout(ui.tv.hudAutoTimer);
  clearTimeout(ui.tv.hudCloseTimer);
  const idx = ((index % HUD_STAT_CARDS.length) + HUD_STAT_CARDS.length) % HUD_STAT_CARDS.length;
  if (ui.tv.hudDrawerMode === "pinned" && ui.tv.hudDrawerOpen && ui.tv.hudDrawerIndex === idx) {
    ui.tv.hudDrawerMode = "off";
    ui.tv.hudDrawerOpen = false;
  } else {
    ui.tv.hudDrawerIndex = idx;
    ui.tv.hudDrawerMode = "pinned";
    ui.tv.hudDrawerOpen = true;
  }
  renderTVView();
}

function setHudDrawerMode(mode) {
  clearTimeout(ui.tv.hudAutoTimer);
  clearTimeout(ui.tv.hudCloseTimer);
  ui.tv.hudDrawerMode = mode;
  if (mode === "pinned") {
    ui.tv.hudDrawerOpen = true;
  } else if (mode === "off") {
    ui.tv.hudDrawerOpen = false;
  } else {
    ui.tv.hudDrawerOpen = true;
    ui.tv.hudCloseTimer = setTimeout(() => {
      if (ui.tv.hudDrawerMode === "auto") {
        ui.tv.hudDrawerOpen = false;
        renderTVView();
        scheduleHudAutoDrawer();
      }
    }, 4500);
  }
  renderTVView();
}

function stepHudStat(delta) {
  const next = (ui.tv.hudDrawerIndex + delta + HUD_STAT_CARDS.length) % HUD_STAT_CARDS.length;
  selectHudStat(next);
}

function toggleHudAdminCollapsed() {
  ui.tv.hudAdminCollapsed = !ui.tv.hudAdminCollapsed;
  renderTVView();
}

function toggleTVFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement) {
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  } else {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }
}

function openTVSheet() {
  const activeWin = ui.tv.winRef && !ui.tv.winRef.closed;
  const w = ui.tv.wireless;
  const isHosting = w.role === "phone" && ["hosting", "connected", "connecting", "reconnecting"].includes(w.status);
  const shareMode = ui.tv.shareLayout || "clean";
  const shareUrl = isHosting && w.roomCode
    ? (shareMode === "obs"
        ? buildTVShareUrl("hud", "transparent", true, w.roomCode)
        : buildTVShareUrl(shareMode, null, false, w.roomCode))
    : "";

  const statusPill = w.status === "connected"
    ? `<span class="pill pill-em">● ${w.viewerCount} screen${w.viewerCount === 1 ? "" : "s"} live</span>`
    : w.status === "hosting"
      ? `<span class="pill pill-am">● Waiting (${esc(w.roomCode)})</span>`
      : w.status === "reconnecting"
        ? `<span class="pill pill-am">Reconnecting...</span>`
        : w.status === "connecting"
          ? `<span class="pill pill-am">Starting...</span>`
          : w.status === "error"
            ? `<span class="pill pill-cr">Error</span>`
            : `<span class="pill">Off</span>`;

  const html = `
    <div class="sheet-title"><span>${uiIcon("tv", 15)} TV Display</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>

    <div class="card" style="padding:10px; border-color:${w.status === "connected" ? "var(--emerald)" : isHosting ? "var(--amber)" : "var(--border-strong)"};">
      <div class="card-title">
        <span>${uiIcon("radio", 13)} Remote Screens</span>
        ${statusPill}
      </div>
      ${isHosting ? `
        <div class="text-xs muted mb-2">Open on a TV, laptop, or OBS Browser Source.</div>
        <div class="tv-share-links">
          <button class="btn btn-xs ${shareMode === "clean" ? "btn-primary" : "btn-ghost"}" onclick="setShareLayout('clean')">Clean</button>
          <button class="btn btn-xs ${shareMode === "stats" ? "btn-primary" : "btn-ghost"}" onclick="setShareLayout('stats')">Stats</button>
          <button class="btn btn-xs ${shareMode === "hud" ? "btn-primary" : "btn-ghost"}" onclick="setShareLayout('hud')">HUD</button>
          <button class="btn btn-xs ${shareMode === "obs" ? "btn-amber" : "btn-ghost"}" onclick="setShareLayout('obs')">OBS</button>
        </div>
        ${renderTVQRCodeHTML(shareUrl)}
        <div class="row-between mb-1" style="gap:6px;">
          <span class="text-xs muted fw-bold">ROOM</span>
          <span class="num" style="font-size:16px;font-weight:800;letter-spacing:0.18em;color:var(--emerald-text);">${esc(w.roomCode)}</span>
        </div>
        <div class="tv-url-row mb-2">
          <input class="input num" id="tv-share-url" readonly value="${esc(shareUrl)}" onclick="this.select()">
          <button class="btn btn-sm btn-primary" onclick="copyTVShareUrl('tv-share-url')">Copy</button>
        </div>
        ${shareMode === "obs" ? `<div class="text-xs muted mb-2">Transparent background, controls hidden.</div>` : ""}
        <button class="btn btn-xs btn-danger btn-block" onclick="disconnectWirelessTV(); openTVSheet();">Stop Sharing (${esc(w.roomCode)})</button>
      ` : `
        <div class="text-xs muted mb-2">Creates a shareable <strong>tv.html</strong> link and QR code for other devices.</div>
        ${w.errorMsg ? `<div class="text-xs mb-2" style="color:var(--crimson-text);">${esc(w.errorMsg)}</div>` : ""}
        <button class="btn btn-sm btn-primary btn-block" onclick="startPhoneTVHost()">${uiIcon("radio", 14)} Start Live Link</button>
      `}
    </div>

    ${getActiveMatch() ? `
      <div class="card" style="padding:10px;">
        <div class="row-between">
          <div>
            <div class="fw-bold text-sm">Tale of the Tape</div>
            <div class="text-xs muted">Career averages and head-to-head overlay</div>
          </div>
          <div class="switch ${ui.tv.taleOfTape ? "on" : ""}" onclick="toggleTaleOfTape(); openTVSheet();"></div>
        </div>
      </div>
    ` : ""}

    <div class="card" style="padding:10px;">
      <div class="row-between">
        <div>
          <div class="fw-bold text-sm">Event &amp; Sponsor Branding</div>
          <div class="text-xs muted">${ui.tv.branding?.eventName ? esc(ui.tv.branding.eventName) : "Add event name, logo, or accent color"}</div>
        </div>
        <button class="btn btn-xs btn-ghost" onclick="openTVBrandingSheet()">Edit</button>
      </div>
    </div>

    <div class="card" style="padding:10px; border-color:${ui.tv.layout === "clean" ? "var(--emerald)" : "var(--border)"};">
      <div class="fw-bold text-sm">Clean Scoreboard</div>
      <div class="text-xs muted mb-2">Scores, legs, sets, checkout route, and visit strip.</div>
      <div class="grid-2">
        <button class="btn btn-sm btn-primary" onclick="closeSheet(); openTVWindow('clean');">Open Window</button>
        <button class="btn btn-sm" onclick="closeSheet(); enterInTabTVMode('clean');">Preview</button>
      </div>
    </div>
    <div class="card" style="padding:10px; border-color:${ui.tv.layout === "stats" ? "var(--emerald)" : "var(--border)"};">
      <div class="fw-bold text-sm">Stats + Board</div>
      <div class="text-xs muted mb-2">Match comparison bars and live dartboard.</div>
      <div class="grid-2">
        <button class="btn btn-sm btn-primary" onclick="closeSheet(); openTVWindow('stats');">Open Window</button>
        <button class="btn btn-sm" onclick="closeSheet(); enterInTabTVMode('stats');">Preview</button>
      </div>
    </div>
    <div class="card" style="padding:10px; border-color:${ui.tv.layout === "hud" ? "var(--emerald)" : "var(--border)"};">
      <div class="fw-bold text-sm">Scorebug HUD</div>
      <div class="text-xs muted mb-2">Corner scorebug with stat drawer, chroma key, and transparent OBS mode.</div>
      <div class="grid-2">
        <button class="btn btn-sm btn-primary" onclick="closeSheet(); openTVWindow('hud');">Open Window</button>
        <button class="btn btn-sm" onclick="closeSheet(); enterInTabTVMode('hud');">Preview</button>
      </div>
    </div>
    <div class="card" style="padding:10px; border-color:rgba(156,133,255,0.4);">
      <div class="row-between">
        <div class="fw-bold text-sm">📺 Multi-Board TV Wall</div>
        <span class="pill pill-am">2–4 Boards</span>
      </div>
      <div class="text-xs muted mt-1 mb-2">Split-screen TV view for bars &amp; tournaments showing up to 4 live dartboards at once.</div>
      <button class="btn btn-sm btn-primary btn-block" onclick="closeSheet(); openTVWallWindow();">Open TV Wall</button>
    </div>
    ${activeWin ? `<div class="pill pill-em" style="width:100%;justify-content:center;padding:6px;">Window connected</div>` : ""}
  `;

  // Already open: swap only the inner content, keep sheet and scroll position
  const box = document.querySelector("[data-tv-sheet='1']");
  if (box) {
    const sheet = box.closest(".sheet");
    const top = sheet ? sheet.scrollTop : 0;
    box.innerHTML = html;
    if (sheet) sheet.scrollTop = top;
    return;
  }
  openSheet(`<div data-tv-sheet="1">${html}</div>`);
}

function openJoinTVSheet() {
  const w = ui.tv.wireless;
  openSheet(`
    <div class="sheet-title"><span>Join Room</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="text-xs muted mb-2">Enter the 5-character code from <strong>TV &rarr; Start Live Link</strong> on the scorer device.</div>
    <div class="row" style="gap:8px;">
      <input class="input num" id="tv-sheet-room-input" maxlength="8" placeholder="ROOM CODE" value="${esc(w.lastRoomCode || "")}" onkeydown="if(event.key==='Enter'){connectTVToRoom(this.value); closeSheet();}" style="text-transform:uppercase;letter-spacing:0.18em;font-weight:800;text-align:center;font-size:18px;">
      <button class="btn btn-primary" onclick="connectTVToRoom(document.getElementById('tv-sheet-room-input').value); closeSheet();">Join</button>
    </div>
    ${w.role === "tv" && w.roomCode ? `<button class="btn btn-xs btn-danger btn-block mt-2" onclick="disconnectWirelessTV(); closeSheet();">Disconnect (${esc(w.roomCode)})</button>` : ""}
  `);
}

function renderTaleOfTapeHTML(m) {
  if (!ui.tv.taleOfTape || !m || !m.players || m.players.length < 2) return "";
  const p1 = m.players[0], p2 = m.players[1];
  const tot = m.tot || { c1: computeCareerPlayerStats(p1.id), c2: computeCareerPlayerStats(p2.id), h2h: computeH2H(p1.id, p2.id) };
  const c1 = tot.c1, c2 = tot.c2, h2h = tot.h2h;
  const hasSets = m.config.setsTarget > 1;
  const fmtStr = hasSets
    ? `${m.config.formatType === "bestOf" ? "BEST OF" : "FIRST TO"} ${m.config.setsTarget} SETS (${m.config.legsTarget} LEGS)`
    : `${m.config.formatType === "bestOf" ? "BEST OF" : "FIRST TO"} ${m.config.legsTarget} LEGS`;

  const row = (lbl, v1, v2) => `
    <div class="tv-tot-row num">
      <span style="color:${p1.color};">${v1}</span>
      <span class="mid">${lbl}</span>
      <span class="rv" style="color:${p2.color};">${v2}</span>
    </div>
  `;

  return `
    <div class="tv-tot-overlay" onclick="if(event.target===this) toggleTaleOfTape(false);">
      <div class="tv-tot-card">
        <div class="tv-tot-banner">
          <div style="font-size:13px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:var(--text);">TALE OF THE TAPE · ${esc(m.tourneyName || "MATCH PREVIEW")}</div>
          <div class="row" style="gap:8px;">
            <span class="pill pill-am num">${m.config.startScore} · ${fmtStr}</span>
            <button class="btn btn-xs btn-ghost" onclick="toggleTaleOfTape(false)">${uiIcon("close", 13)}</button>
          </div>
        </div>
        <div class="tv-tot-players">
          <div class="tv-tot-pcol">
            <div class="tv-tot-pname" style="color:${p1.color};">${p1.flag ? esc(p1.flag) + " " : ""}${esc(p1.name)}</div>
            <div class="text-xs muted fw-bold">${p1.seed ? "SEED #" + esc(p1.seed) + " · " : ""}${c1.matches} MATCHES PLAYED</div>
          </div>
          <div class="tv-tot-vs">VS</div>
          <div class="tv-tot-pcol right">
            <div class="tv-tot-pname" style="color:${p2.color};">${esc(p2.name)}${p2.flag ? " " + esc(p2.flag) : ""}</div>
            <div class="text-xs muted fw-bold">${p2.seed ? "SEED #" + esc(p2.seed) + " · " : ""}${c2.matches} MATCHES PLAYED</div>
          </div>
        </div>
        <div class="tv-tot-rows">
          ${tot.e1 && tot.e2 && !String(p1.id).startsWith("bot_") && !String(p2.id).startsWith("bot_") ? row("ELO RATING", formatEloShort(tot.e1), formatEloShort(tot.e2)) : ""}
          ${row("HEAD-TO-HEAD WINS", h2h.p1Wins, h2h.p2Wins)}
          ${row("CAREER 3-DART AVG", c1.avg3.toFixed(1), c2.avg3.toFixed(1))}
          ${row("FIRST 9-DART AVG", c1.first9.toFixed(1), c2.first9.toFixed(1))}
          ${row("CHECKOUT %", c1.coPct.toFixed(1) + "%", c2.coPct.toFixed(1) + "%")}
          ${row("HIGHEST FINISH", c1.highCo || "—", c2.highCo || "—")}
          ${row("BEST LEG (DARTS)", c1.bestLeg ? c1.bestLeg + "d" : "—", c2.bestLeg ? c2.bestLeg + "d" : "—")}
          ${row("CAREER 180s", c1.c180, c2.c180)}
        </div>
      </div>
    </div>
  `;
}

function renderLowerThirdHTML() {
  const lt = ui.tv.lowerThird;
  if (!lt) return "";
  return `
    <div class="hud-lower-third" style="--lt-accent:${esc(lt.accent || "#d69f3a")};">
      <div class="hud-lt-tag">${esc(lt.tag || "LIVE")}</div>
      <div class="hud-lt-title">${esc(lt.title)}</div>
      ${lt.sub ? `<div class="hud-lt-sub">${esc(lt.sub)}</div>` : ""}
    </div>
  `;
}

function renderTVHudView(root, p) {
  applyTVBackgroundClasses();

  const m = p && p.match ? p.match : null;
  const co = ui.tv.activeCallout;
  const vf = ui.tv.visitFlash;
  const w = ui.tv.wireless;
  const bgLbl = ui.tv.hudBg === "transparent" ? "Clear" : ui.tv.hudBg === "chroma" ? "Green" : ui.tv.hudBg === "stage" ? "Arena" : "Dark";
  const dIdx = ui.tv.hudDrawerIndex % HUD_STAT_CARDS.length;
  const drawerOpen = ui.tv.hudDrawerMode === "pinned" || (ui.tv.hudDrawerMode === "auto" && ui.tv.hudDrawerOpen);

  const wirelessBtnHTML = w.role === "tv" && w.status === "connected"
    ? `<button class="btn btn-xs pill-em" onclick="disconnectWirelessTV()" title="Disconnect">${uiIcon("radio", 12)} ${esc(w.roomCode)}</button>`
    : w.role === "tv" && (w.status === "connecting" || w.status === "reconnecting")
      ? `<button class="btn btn-xs pill-am" onclick="disconnectWirelessTV()" title="Cancel">${uiIcon("radio", 12)} ${esc(w.roomCode)}...</button>`
      : w.role === "phone" && w.roomCode
        ? `<span class="pill ${w.viewerCount > 0 ? "pill-em" : "pill-am"}" style="font-size:10px;">${uiIcon("radio", 11)} ${esc(w.roomCode)} (${w.viewerCount})</span>`
        : `<button class="btn btn-xs btn-ghost" onclick="openJoinTVSheet()" title="Join room">${uiIcon("radio", 12)} Join</button>`;

  const adminPanelHTML = ui.tv.hudAdminCollapsed ? `
    <div class="hud-float-bar">
      <button class="btn btn-xs btn-primary" onclick="toggleHudAdminCollapsed()">${uiIcon("sliders", 12)} Controls</button>
      <button class="btn btn-xs btn-ghost" onclick="toggleHudDrawerControl()">${ui.tv.hudDrawerMode === "off" ? "Stats Off" : HUD_STAT_CARDS[dIdx].label}</button>
      <button class="btn btn-xs btn-ghost" onclick="cycleHudBg()">${bgLbl}</button>
      ${wirelessBtnHTML}
      <button class="icon-btn" style="width:28px;height:28px;" onclick="toggleTVFullscreen()" title="Fullscreen">${uiIcon("expand", 13)}</button>
      ${ui.tv.inTabPreview ? `<button class="btn btn-xs btn-danger" onclick="exitInTabTVMode()">Back</button>` : ""}
    </div>
  ` : `
    <div class="hud-admin-dock">
      <div class="hud-admin-hdr">
        <div class="hud-admin-title"><span class="tv-live-dot" style="width:7px;height:7px;"></span>HUD Controls</div>
        <div class="row" style="gap:4px;">
          ${wirelessBtnHTML}
          <button class="btn btn-xs btn-ghost" onclick="toggleHudAdminCollapsed()" title="Collapse">Hide</button>
          <button class="icon-btn" style="width:26px;height:26px;" onclick="toggleTVFullscreen()" title="Fullscreen">${uiIcon("expand", 12)}</button>
          ${ui.tv.inTabPreview ? `<button class="btn btn-xs btn-danger" onclick="exitInTabTVMode()">Back</button>` : ""}
        </div>
      </div>

      <div class="row-between" style="gap:6px;">
        <div class="seg" style="padding:2px;flex:1;">
          <button class="seg-btn" style="padding:4px 6px;font-size:11px;" onclick="setTVLayout('clean')">Clean</button>
          <button class="seg-btn" style="padding:4px 6px;font-size:11px;" onclick="setTVLayout('stats')">Stats</button>
          <button class="seg-btn active-em" style="padding:4px 6px;font-size:11px;" onclick="setTVLayout('hud')">HUD</button>
        </div>
        <button class="btn btn-xs btn-ghost" onclick="cycleHudBg()" title="Background">${bgLbl}</button>
      </div>

      <div class="hud-admin-sub">
        <span>Stat Drawer</span>
        <span class="num">${drawerOpen ? HUD_STAT_CARDS[dIdx].label : "Hidden"}</span>
      </div>
      <div class="row" style="gap:5px;">
        <div class="seg" style="padding:2px;flex:1;">
          <button class="seg-btn ${ui.tv.hudDrawerMode === "auto" ? "active-em" : ""}" style="padding:4px 6px;font-size:11px;" onclick="setHudDrawerMode('auto')">Auto</button>
          <button class="seg-btn ${ui.tv.hudDrawerMode === "pinned" ? "active-em" : ""}" style="padding:4px 6px;font-size:11px;" onclick="setHudDrawerMode('pinned')">Pin</button>
          <button class="seg-btn ${ui.tv.hudDrawerMode === "off" ? "active-am" : ""}" style="padding:4px 6px;font-size:11px;" onclick="setHudDrawerMode('off')">Off</button>
        </div>
        <button class="icon-btn" style="width:28px;height:28px;" onclick="stepHudStat(-1)" title="Previous">${uiIcon("prev", 13)}</button>
        <button class="icon-btn" style="width:28px;height:28px;" onclick="stepHudStat(1)" title="Next">${uiIcon("next", 13)}</button>
      </div>

      <div class="hud-admin-sub">
        <span>Cards (${HUD_STAT_CARDS.length})</span>
      </div>
      <div class="hud-stat-grid">
        ${HUD_STAT_CARDS.map((card, i) => {
          const isCur = drawerOpen && dIdx === i;
          const cls = isCur ? (ui.tv.hudDrawerMode === "pinned" ? "pinned" : "live") : "";
          return `<button class="hud-stat-btn ${cls}" onclick="selectHudStat(${i})">${uiIcon(card.icon, 13)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${card.label}</span></button>`;
        }).join("")}
      </div>

      <div class="hud-admin-sub" style="margin-top:2px;">
        <span>Graphics</span>
        ${ui.tv.lowerThird ? `<button class="btn btn-xs btn-danger" style="padding:2px 6px;font-size:10px;" onclick="clearHudLowerThird()">Clear</button>` : ""}
      </div>
      <div class="grid-2" style="gap:5px;">
        <button class="hud-stat-btn ${ui.tv.taleOfTape ? "pinned" : ""}" onclick="toggleTaleOfTape()"><span>Tale of Tape</span></button>
        <button class="hud-stat-btn" onclick="setHudLowerThird('INTERMISSION','MATCH BREAK','Resuming shortly','#d69f3a')"><span>Break</span></button>
        <button class="hud-stat-btn" onclick="setHudLowerThird('UP NEXT','NEXT MATCH','Starting soon','#7ea3c4')"><span>Up Next</span></button>
        <button class="hud-stat-btn" onclick="setHudLowerThird('FINAL LEG','DECIDER','Last leg decides','#c7423a')"><span>Decider</span></button>
      </div>
      <div class="grid-4" style="gap:4px;">
        <button class="btn btn-xs btn-amber" style="padding:5px 4px;font-size:10.5px;" onclick="triggerManualCallout('180')">180</button>
        <button class="btn btn-xs btn-primary" style="padding:5px 4px;font-size:10.5px;" onclick="triggerManualCallout('checkout')">CO</button>
        <button class="btn btn-xs btn-ghost" style="padding:5px 4px;font-size:10.5px;" onclick="triggerManualCallout('break')">BRK</button>
        <button class="btn btn-xs btn-ghost" style="padding:5px 4px;font-size:10.5px;" onclick="triggerManualCallout('9dart')">9D</button>
      </div>
      <div class="row" style="gap:4px;">
        <input class="input" id="lt-title" placeholder="Lower-third title" style="padding:5px 8px;font-size:11.5px;">
        <button class="btn btn-xs btn-primary" onclick="applyCustomLowerThird()">Show</button>
      </div>
      <div class="row" style="gap:4px;">
        <input class="input" id="lt-tag" placeholder="Tag" value="LIVE" style="padding:4px 7px;font-size:10.5px;width:42%;">
        <input class="input" id="lt-sub" placeholder="Subtitle" style="padding:4px 7px;font-size:10.5px;flex:1;">
      </div>
      <div class="row-between" style="gap:4px; margin-top:2px;">
        <span class="text-xs muted fw-bold">POS</span>
        <div class="row" style="gap:3px;">
          ${[["tl","TL"],["tr","TR"],["bl","BL"],["br","BR"]].map(([k, lbl]) => `<button class="btn btn-xs ${(ui.tv.hudPos || "br") === k ? "btn-primary" : "btn-ghost"}" style="padding:3px 6px;font-size:10px;" onclick="setHudPos('${k}')">${lbl}</button>`).join("")}
        </div>
        <span class="text-xs muted fw-bold num">${Math.round((ui.tv.hudScale || 1) * 100)}%</span>
        <div class="row" style="gap:2px;">
          <button class="btn btn-xs btn-ghost" style="padding:3px 6px;" onclick="setHudScale((ui.tv.hudScale||1)-0.1)">−</button>
          <button class="btn btn-xs btn-ghost" style="padding:3px 6px;" onclick="setHudScale((ui.tv.hudScale||1)+0.1)">+</button>
        </div>
      </div>
    </div>
  `;

  const hudPosCls = "pos-" + (ui.tv.hudPos || "br");
  const hudScaleStyle = `--hud-scale:${ui.tv.hudScale || 1};`;

  if (!m) {
    const crk = p && p.status === "cricket" ? p.cricket : null;
    root.innerHTML = `
      ${adminPanelHTML}
      ${renderLowerThirdHTML()}
      ${typeof renderTVQROverlay === "function" ? renderTVQROverlay() : ""}
      <div class="hud-anchor ${hudPosCls}" style="${hudScaleStyle}">
        <div class="hud-box">
          <div class="hud-header">
            <div class="hud-brand-tag"><span class="hud-sky-pill">LIVE</span> ${esc((p && p.branding && p.branding.eventName) || "OCHEPRO")}</div>
            <div class="hud-fmt-tag">${crk ? "CRICKET" : w.roomCode ? "ROOM " + esc(w.roomCode) : (p && p.status === "bullup" ? "BULL" : "STANDBY")}</div>
          </div>
          ${crk ? crk.players.map((pl, idx) => `
            <div class="hud-row ${idx === crk.currentTurnIndex ? "active" : ""}" style="--p-accent:${pl.color}; grid-template-columns:1fr 64px 72px;">
              <div class="hud-pcell"><span class="hud-arrow">${idx === crk.currentTurnIndex ? uiIcon("next", 11) : ""}</span><span class="hud-pname">${esc(pl.name)}${pl.throwerName ? ` · ${esc(pl.throwerName)}` : ""}</span></div>
              <div class="hud-numcell num">${pl.mpr}</div>
              <div class="hud-scorecell num">${pl.points}</div>
            </div>
          `).join("") : `
            <div style="padding:14px 12px; text-align:center;" class="muted text-xs">
              ${p && p.status === "bullup" && p.bullUp
                ? `Bull-Up: <strong style="color:var(--text);">${p.bullUp.ordered ? esc(p.bullUp.ordered[0].name) + " throws first" : esc(p.bullUp.nextPlayer?.name || "Throwing")}</strong>`
                : w.role === "tv" && w.status === "connected"
                  ? `Connected to ${esc(w.roomCode)}. Waiting for a match.`
                  : "Start a match or join a room code."}
            </div>
          `}
        </div>
      </div>
    `;
    return;
  }

  const hasSets = m.config.setsTarget > 1;
  const actIdx = m.currentTurnIndex;
  const actPl = m.players[actIdx];
  const isFinished = p.status === "finished";
  const pressure = m.pressure;

  // Format header text
  const brandTitle = (p && p.branding && p.branding.eventName) || (m.tourneyName ? m.tourneyName : "OCHEPRO");
  const fmtStr = hasSets
    ? `${m.config.formatType === "bestOf" ? "BEST OF" : "FIRST TO"} ${m.config.setsTarget} SETS`
    : `${m.config.formatType === "bestOf" ? "BEST OF" : "FIRST TO"} ${m.config.legsTarget} LEGS`;
  const hdrClass = pressure ? (pressure.type === "sudden-death" ? "sudden-death" : pressure.type === "tie-break" ? "tie-break" : "") : "";
  const hdrRight = pressure ? pressure.label : fmtStr;

  // Top Alert Banner (9-Dart Alert OR 180 / High CO / Break / Set Won / Match Won)
  let topAlertHTML = "";
  if (co && (co.type === "180" || co.type === "break" || co.type === "set" || co.type === "match" || (co.type === "checkout" && /1\d\d/.test(co.title)))) {
    const cls = co.type === "180" ? "hud-alert-180" : co.type === "match" || co.type === "set" ? "hud-alert-em" : co.type === "break" ? "hud-alert-180" : "hud-alert-em";
    topAlertHTML = `
      <div class="hud-alert-bar ${cls}">
        <span style="font-size:13px;">${esc(co.title)}</span>
        <span style="font-size:11px;font-weight:800;opacity:0.92;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(co.subtitle)}</span>
      </div>
    `;
  } else if (!isFinished && actPl && actPl.nineDart) {
    topAlertHTML = `
      <div class="hud-alert-bar hud-alert-9dart">
        <span style="font-size:12.5px;">9-DART FINISH ON</span>
        <span class="num" style="font-size:11.5px;">${actPl.nineDart.route.split(" ").join(" · ")}</span>
      </div>
    `;
  }

  // Upward-expanding Stat Drawer content (10 admin-toggleable stat cards)
  const is2P = m.players.length === 2;
  const activeCard = HUD_STAT_CARDS[dIdx] || HUD_STAT_CARDS[0];
  let drawerTitle = activeCard.title;
  let drawerBody = "";
  const drawPlayers = is2P ? m.players : [actPl, ...m.players.filter((_, i) => i !== actIdx)].slice(0, 3);

  if (activeCard.id === "avg") {
    drawerTitle = hasSets ? "AVERAGES · MATCH / SET / LEG" : "AVERAGES · MATCH / LEG / 1-DART";
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { avg3: 0, avg1: 0, setAvg: 0, legAvg: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:10px;align-items:center;">
            <span><strong style="color:#fff;font-size:13.5px;">${st.avg3.toFixed(1)}</strong></span>
            ${hasSets ? `<span class="muted">Set: <strong style="color:#cbd5e1;">${st.setAvg.toFixed(1)}</strong></span>` : `<span class="muted">1D: <strong style="color:#cbd5e1;">${st.avg1.toFixed(1)}</strong></span>`}
            <span class="muted">Leg: <strong style="color:#7dd3fc;">${st.legAvg.toFixed(1)}</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "winprob") {
    drawerBody = typeof renderWinProbBarHTML === "function"
      ? (renderWinProbBarHTML(m, true) || `<div class="muted text-xs" style="text-align:center;">Win probability available in 1v1 matches</div>`)
      : "";
  } else if (activeCard.id === "first9") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { first9Avg: 0, powerAvg: 0, bestLegAvg: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:9px;align-items:center;">
            <span class="muted">F9: <strong style="color:#fbbf24;">${st.first9Avg.toFixed(1)}</strong></span>
            <span class="muted">Pow: <strong style="color:#6ee7b7;">${st.powerAvg.toFixed(1)}</strong></span>
            <span class="muted">Best: <strong style="color:#fff;">${st.bestLegAvg ? st.bestLegAvg.toFixed(1) : "—"}</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "checkout") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { coPct: 0, coHits: 0, coAtt: 0, highCo: 0, tonPlusCo: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:9px;align-items:center;">
            <strong style="color:#fbbf24;">${st.coPct.toFixed(0)}% (${st.coHits}/${st.coAtt})</strong>
            <span class="muted">HI: <strong style="color:#6ee7b7;">${st.highCo || "—"}</strong></span>
            ${st.tonPlusCo ? `<span class="muted">100+: <strong style="color:#7dd3fc;">${st.tonPlusCo}</strong></span>` : ""}
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "tons") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { c100: 0, c140: 0, c171: 0, c180: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:10px;">
            <span class="muted">100+: <strong style="color:#7dd3fc;">${st.c100}</strong></span>
            <span class="muted">140+: <strong style="color:#6ee7b7;">${st.c140}</strong></span>
            <span class="muted">171+: <strong style="color:#e2e8f0;">${st.c171}</strong></span>
            <span class="muted">180: <strong style="color:#fbbf24;">${st.c180}</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "bands") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { c60: 0, c80: 0, c100: 0, highVisit: 0, busts: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:9px;">
            <span class="muted">60+: <strong style="color:#cbd5e1;">${st.c60}</strong></span>
            <span class="muted">80+: <strong style="color:#7dd3fc;">${st.c80}</strong></span>
            <span class="muted">Hi: <strong style="color:#fbbf24;">${st.highVisit}</strong></span>
            <span class="muted">Bust: <strong style="color:#fca5a5;">${st.busts}</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "leg") {
    drawerTitle = `CURRENT LEG & PACE · LEG ${m.legNumber}`;
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { legAvg: 0, bestLegDarts: 0, avgLegDarts: 0 };
      const dCount = pl.legDartsLive ?? 0;
      const onPace = dCount > 0 && dCount <= 9 && pl.liveScore <= 170;
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:9px;align-items:center;">
            <span><strong style="color:${onPace ? "#fbbf24" : "#fff"};">${dCount}d</strong></span>
            <span class="muted">Best: <strong style="color:#6ee7b7;">${st.bestLegDarts ? st.bestLegDarts + "d" : "—"}</strong></span>
            <span class="muted">Avg/L: <strong style="color:#cbd5e1;">${st.avgLegDarts ? st.avgLegDarts.toFixed(1) + "d" : "—"}</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "throw") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { holdsWon: 0, breaksWon: 0, holdPct: 0, totalLegsWon: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:10px;align-items:center;">
            <span class="muted">Holds: <strong style="color:#6ee7b7;">${st.holdsWon ?? pl.holds ?? 0}</strong></span>
            <span class="muted">Breaks: <strong style="color:var(--amber-text);">${st.breaksWon ?? pl.breaks ?? 0}</strong></span>
            <span class="muted">Hold%: <strong style="color:#fff;">${(st.holdPct || 0).toFixed(0)}%</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "darts") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { trebles: 0, t20s: 0, doubles: 0, bulls: 0, dts: 0 };
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
          <span style="display:flex;gap:9px;">
            <span class="muted">T20: <strong style="color:#fbbf24;">${st.t20s}</strong></span>
            <span class="muted">3x: <strong style="color:#7dd3fc;">${st.trebles}</strong></span>
            <span class="muted">2x: <strong style="color:#6ee7b7;">${st.doubles}</strong></span>
            <span class="muted">Dts: <strong style="color:#fff;">${st.dts}</strong></span>
          </span>
        </div>
      `;
    }).join("");
  } else if (activeCard.id === "recent") {
    drawerBody = drawPlayers.map(pl => {
      const st = m.stats[pl.id] || { recentVisits: [] };
      const chips = (st.recentVisits || []).slice(0, 5).map(v => {
        const cls = v.isBust ? "bu" : v.isCheckout ? "co" : v.points >= 100 ? "hi" : "";
        return `<span class="hud-mini-chip ${cls}">${v.isBust ? "B" : v.points}${v.isCheckout ? "✓" : ""}</span>`;
      }).join("");
      return `
        <div class="hud-drawer-row num">
          <span style="font-weight:800;color:${pl.color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:110px;">${esc(pl.name)}</span>
          <span style="display:flex;gap:4px;align-items:center;">${chips || `<span class="muted text-xs">No visits</span>`}</span>
        </div>
      `;
    }).join("");
  } else {
    const recentLegs = (m.legHistory || []).slice(-4).reverse();
    drawerBody = recentLegs.length ? recentLegs.map(lh => {
      const w = m.players.find(x => x.id === lh.winnerId) || getPlayer(lh.winnerId);
      return `
        <div class="hud-drawer-row num">
          <span class="muted">${hasSets ? `S${lh.setNumber} ` : ""}L${lh.legNumber}</span>
          <span style="font-weight:800;color:${w.color};flex:1;padding:0 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(w.name)} ${lh.isBreak ? `<span style="color:var(--amber-text);">BRK</span>` : ""}</span>
          <span class="muted">CO <strong style="color:#6ee7b7;">${lh.checkoutScore}</strong> · <strong style="color:#fff;">${lh.darts}d</strong></span>
        </div>
      `;
    }).join("") : `<div class="muted text-xs" style="text-align:center;padding:4px 0;">No completed legs yet</div>`;
  }

  // Visible players (all if <= 4, otherwise rotating active + next 2)
  let visibleIndices = m.players.map((_, i) => i);
  if (m.players.length > 4) {
    visibleIndices = [actIdx, (actIdx + 1) % m.players.length, (actIdx + 2) % m.players.length];
  }

  const rowsHTML = visibleIndices.map(idx => {
    const pl = m.players[idx];
    const act = !isFinished && idx === actIdx;
    const isStarter = idx === m.legStarterIndex;
    const isWinner = isFinished && p.winner && p.winner.id === pl.id;
    const showFlash = vf && vf.playerId === pl.id;

    let flashHTML = "";
    if (showFlash) {
      const fCls = vf.isBust ? "bust" : (vf.points >= 100 || vf.isCheckout ? "ton" : "");
      const fText = vf.isBust ? "NO SCORE" : String(vf.points);
      flashHTML = `<div class="hud-visit-flash ${fCls} num"><span style="font-size:${vf.isBust ? "10px" : "20px"};">${fText}</span></div>`;
    }

    const activeDartsPips = act && m.visitDarts && m.visitDarts.length ? `
      <div class="hud-dart-pips num">
        ${[0, 1, 2].map(i => {
          const d = m.visitDarts[i];
          return `<span class="hud-dpip ${d ? "hit" : ""}">${d ? esc(d.label) : "·"}</span>`;
        }).join("")}
      </div>
    ` : "";

    const coToDisplay = act ? (pl.nineDart ? pl.nineDart.route : pl.checkout) : null;
    const checkoutBarHTML = coToDisplay ? `
      <div class="hud-co-bar ${pl.nineDart ? "nine-dart" : ""}">
        <span class="hud-co-lbl">${pl.nineDart ? "9-DART ROUTE" : pl.matchDart ? "MATCH CHECKOUT" : pl.setDart ? "SET CHECKOUT" : "CHECKOUT"}</span>
        <div class="hud-co-steps num">
          ${coToDisplay.split(" ").map(step => `<span class="hud-co-step">${esc(step)}</span>`).join("")}
        </div>
      </div>
    ` : "";

    return `
      <div class="hud-row-wrap">
        <div class="hud-row ${hasSets ? "with-sets" : ""} ${act || isWinner ? "active" : ""}" style="--p-accent:${pl.color};">
          <div class="hud-pcell">
            <span class="hud-arrow">${act ? uiIcon("next", 11) : ""}</span>
            ${pl.seed ? `<span class="hud-seed num">${esc(pl.seed)}</span>` : ""}
            ${pl.flag ? `<span class="hud-flag">${esc(pl.flag)}</span>` : ""}
            <div class="hud-pname-col">
              <div class="hud-pname-line">
                <span class="hud-pname">${esc(pl.name)}${pl.throwerName ? ` <span style="opacity:0.75;font-weight:600;">· ${esc(pl.throwerName)}</span>` : ""}</span>
                ${isStarter ? `<span class="hud-first-dot" title="Threw first in current leg"></span>` : ""}
                ${pl.matchDart ? `<span class="hud-badge-micro hud-badge-md">MATCH DART</span>` : pl.setDart ? `<span class="hud-badge-micro hud-badge-sd">SET DART</span>` : pl.dartsAtDouble ? `<span class="hud-badge-micro hud-badge-sd">${pl.dartsAtDouble}D AT DBL</span>` : ""}
              </div>
              ${activeDartsPips}
            </div>
          </div>
          ${hasSets ? `<div class="hud-numcell sets num">${pl.setsWon}</div>` : ""}
          <div class="hud-numcell num">${pl.legsWon}</div>
          <div class="hud-scorecell num">
            ${isFinished ? (isWinner ? "WIN" : pl.legsWon + "L") : pl.liveScore}
            ${flashHTML}
          </div>
        </div>
        ${checkoutBarHTML}
      </div>
    `;
  }).join("");

  const activeAvg = (m.stats[actPl.id]?.avg3 || 0).toFixed(1);
  const outShort = m.config.outMode === "straight" ? "STRAIGHT OUT" : m.config.outMode === "master" ? "MASTER OUT" : "DOUBLE OUT";
  const boxGlow = !isFinished && actPl && (actPl.matchDart || actPl.nineDart);

  root.innerHTML = `
    ${adminPanelHTML}
    ${renderLowerThirdHTML()}
    ${renderTaleOfTapeHTML(m)}
    ${typeof renderLegRecapOverlay === "function" ? renderLegRecapOverlay() : ""}
    ${typeof renderTVQROverlay === "function" ? renderTVQROverlay() : ""}
    <div class="hud-anchor ${hudPosCls}" style="${hudScaleStyle}">
      <div class="hud-drawer ${drawerOpen ? "open" : ""}">
        <div class="hud-drawer-card">
          <div class="hud-drawer-hdr">
            <span>${drawerTitle}</span>
            <span class="num" style="color:var(--text-2);">${dIdx + 1}/${HUD_STAT_CARDS.length}</span>
          </div>
          ${drawerBody}
        </div>
      </div>

      ${topAlertHTML}
      <div class="hud-box ${topAlertHTML ? "has-top-alert" : ""} ${boxGlow ? "match-dart-glow" : ""}">
        <div class="hud-header ${hdrClass}">
          <div class="hud-brand-tag"><span class="hud-sky-pill">LIVE</span><span>${esc(brandTitle)}</span></div>
          <div class="hud-fmt-tag num">${hdrRight}</div>
        </div>
        <div class="hud-cols-hdr ${hasSets ? "with-sets" : ""}">
          <span>PLAYER · ● THREW 1ST</span>
          ${hasSets ? `<span class="c">SETS</span>` : ""}
          <span class="c">LEGS</span>
          <span class="r">${m.config.startScore}</span>
        </div>
        ${rowsHTML}
        <div class="hud-footer num">
          <span>${hasSets ? `SET ${m.setNumber} · ` : ""}LEG ${m.legNumber} · ${outShort}</span>
          <span>${esc(actPl.name)} 3DA <strong style="color:#fff;">${activeAvg}</strong> · ${actPl.legDartsLive ?? 0}d</span>
        </div>
      </div>
    </div>
  `;
}

// Redraws replace the whole view, so carry typed text and cursor across
function renderTVView() {
  const root = document.getElementById("tv-root");
  if (!root) return;
  const ids = ["lt-title", "lt-tag", "lt-sub", "tv-room-join-input"];
  const kept = ids.map(id => document.getElementById(id)).filter(Boolean)
    .map(el => ({ id: el.id, value: el.value, focus: el === document.activeElement, start: el.selectionStart, end: el.selectionEnd }));
  drawTVView(root);
  kept.forEach(k => {
    const el = document.getElementById(k.id);
    if (!el) return;
    el.value = k.value;
    if (k.focus) {
      el.focus();
      el.setSelectionRange(k.start, k.end);
    }
  });
}

function drawTVView(root) {
  const p = ui.tv.payload;
  const layout = ui.tv.layout || "clean";

  if (layout === "hud") {
    renderTVHudView(root, p);
    return;
  }
  applyTVBackgroundClasses();

  const m = p && p.match ? p.match : null;

  let tickerText = "WAITING FOR MATCH";
  if (p && p.status === "bullup") {
    tickerText = "THROW FOR BULL";
  } else if (m) {
    const outLbl = m.config.outMode === "straight" ? "STRAIGHT OUT" : m.config.outMode === "master" ? "MASTER OUT" : "DOUBLE OUT";
    const fmtLbl = `${m.config.formatType === "bestOf" ? "BEST OF" : "FIRST TO"} ${m.config.legsTarget} LEGS`;
    const setLbl = m.config.setsTarget > 1 ? ` · SET ${m.setNumber}` : "";
    tickerText = `${m.config.startScore} · ${outLbl} · ${fmtLbl}${m.config.twoClearLegs ? " · 2 CLEAR" : ""}${setLbl} · LEG ${m.legNumber}`;
  }

  let stageHTML = "";

  if (layout === "tourney") {
    tickerText = p && p.tourneyBoard ? `TOURNAMENT BOARD · ${p.tourneyBoard.name.toUpperCase()}` : "TOURNAMENT BOARD";
    stageHTML = typeof renderTVTourneyBoardStage === "function" ? renderTVTourneyBoardStage(p ? p.tourneyBoard : null) : "";
  } else if (p && p.status === "cricket" && p.cricket) {
    tickerText = `CRICKET · ${p.cricket.config.variant === "cutthroat" ? "CUT-THROAT" : "STANDARD"} · LEG ${p.cricket.legNumber}`;
    stageHTML = typeof renderTVCricketStage === "function" ? renderTVCricketStage(p.cricket) : "";
  } else if (!p || p.status === "idle") {
    stageHTML = typeof renderTVIdleStage === "function" ? renderTVIdleStage(p) : "";
  } else if (p.status === "bullup" && p.bullUp) {
    const b = p.bullUp;
    stageHTML = `
      <div class="tv-stage" style="align-items:center; justify-content:center;">
        <div class="tv-card active" style="width:min(820px, 92vw); --p-accent:var(--amber); text-align:center;">
          <div class="pill pill-am" style="margin:0 auto 12px; font-size:13px; padding:4px 12px;">THROW FOR BULL</div>
          <div style="font-size:clamp(1.8rem,4vw,3.4rem); font-weight:900; margin-bottom:16px;">
            ${b.ordered
              ? `1st to throw: <span style="color:${esc(b.ordered[0].color)};">${esc(b.ordered[0].name)}</span>`
              : b.nextPlayer
                ? `At the Oche: <span style="color:${esc(b.nextPlayer.color)};">${esc(b.nextPlayer.name)}</span>`
                : "Deciding Throw Order"}
          </div>
          <div class="chip-wrap" style="justify-content:center;">
            ${b.throws.map(t => `<span class="pill" style="font-size:15px;padding:6px 14px;"><span class="dot" style="background:${t.player.color};"></span>${esc(t.player.name)}: ${t.label === "BULL" ? "BULL" : Math.round(t.r * 225) + "mm"}</span>`).join("")}
          </div>
        </div>
      </div>
    `;
  } else if (m) {
    const targetLegs = legsNeededToWin(m.config);
    const actIdx = m.currentTurnIndex;
    const actPl = m.players[actIdx];

    const renderTVCard = (pl, idx) => {
      const act = p.status === "active" && idx === actIdx;
      const st = m.stats[pl.id] || { avg3: 0, legAvg: 0, setAvg: 0, legDarts: 0 };
      const sc = p.status === "finished" ? (pl.id === p.winner?.id ? "WIN" : pl.legsWon + "L") : pl.liveScore;
      const isStarter = idx === m.legStarterIndex;
      const pips = targetLegs <= 7 ? `
        <div class="leg-pips" style="--p-accent:${pl.color}; margin-top:6px;">
          ${Array.from({ length: targetLegs }, (_, i) => `<span class="leg-pip ${i < pl.legsWon ? "won" : ""}" style="width:10px;height:10px;"></span>`).join("")}
        </div>` : "";

      return `
        <div class="tv-card ${act ? "active" : ""}" style="--p-accent:${pl.color};">
          <div class="tv-card-head">
            <div style="min-width:0;">
              <div class="tv-pname">
                <span class="tv-pdot" style="background:${pl.color}; color:${pl.color};"></span>
                <span>${esc(pl.name)}</span>
                ${pl.throwerName ? `<span class="pill pill-am" style="font-size:12px;">${esc(pl.throwerName)}</span>` : ""}
                ${isStarter ? `<span class="starter-mark" style="width:9px;height:9px;" title="Threw first"></span>` : ""}
                ${pl.breaks ? `<span class="brk-tag" style="font-size:13px;padding:2px 7px;">B${pl.breaks}</span>` : ""}
                ${pl.matchDart ? `<span class="pill pill-am" style="font-size:11px;">MATCH DART</span>` : pl.setDart ? `<span class="pill pill-em" style="font-size:11px;">SET DART</span>` : pl.dartsAtDouble ? `<span class="pill pill-sky" style="font-size:11px;">${pl.dartsAtDouble} AT DOUBLE</span>` : ""}
              </div>
              ${pips}
            </div>
            <div class="tv-leg-boxes num">
              ${m.config.setsTarget > 1 ? `<div class="tv-leg-box" style="--p-accent:${pl.color};"><span class="k">SETS</span><span class="v">${pl.setsWon}</span></div>` : ""}
              <div class="tv-leg-box" style="--p-accent:${pl.color};"><span class="k">LEGS</span><span class="v">${pl.legsWon}</span></div>
            </div>
          </div>

          <div class="tv-score-hero">
            <div class="tv-score num">${sc}</div>
            ${pl.checkout ? `<div class="tv-co-inline num">${pl.checkout.split(" ").join(" · ")}</div>` : ""}
          </div>

          <div class="tv-card-foot num">
            <span>3DA <strong>${st.avg3.toFixed(1)}</strong></span>
            <span>Leg <strong>${st.legAvg.toFixed(1)}</strong></span>
            ${m.config.setsTarget > 1 ? `<span>Set <strong>${st.setAvg.toFixed(1)}</strong></span>` : ""}
            <span>Last <strong>${pl.lastVisit !== null && pl.lastVisit !== undefined ? pl.lastVisit : "—"}</strong></span>
            <span><strong>${pl.legDartsLive ?? st.legDarts}</strong>d</span>
          </div>
        </div>
      `;
    };

    let sbHTML = "";
    if (m.players.length <= 2) {
      sbHTML = `<div class="${m.players.length === 1 ? "tv-sb-1" : "tv-sb-2"}">${m.players.map((pl, i) => renderTVCard(pl, i)).join("")}</div>`;
    } else {
      const n = m.players.length;
      const upcoming = [];
      for (let step = 1; step < Math.min(n, 4); step++) upcoming.push((actIdx + step) % n);
      sbHTML = `
        <div class="tv-sb-3p">
          ${renderTVCard(actPl, actIdx)}
          <div class="tv-sb-stack">
            ${upcoming.map((idx, pos) => {
              const pl = m.players[idx];
              const st = m.stats[pl.id] || { avg3: 0 };
              const nextSc = p.status === "finished" ? (pl.id === p.winner?.id ? "WIN" : pl.legsWon + "L") : pl.liveScore;
              return `
                <div class="tv-next-card" style="--p-accent:${pl.color};">
                  <div class="tv-next-head">
                    <div class="tv-next-name">
                      ${pos === 0 ? `<span class="pill pill-am" style="flex-shrink:0;">NEXT</span>` : ""}
                      <span class="dot" style="background:${pl.color}; flex-shrink:0;"></span>
                      <span class="tv-next-nametxt">${esc(pl.name)}</span>
                      ${idx === m.legStarterIndex ? `<span class="starter-mark" style="flex-shrink:0;" title="Threw first"></span>` : ""}
                    </div>
                    <span class="leg-badge num" style="--p-accent:${pl.color}; flex-shrink:0;"><span class="lbl">L</span>${pl.legsWon}</span>
                  </div>
                  <div class="tv-next-hero num">
                    <span class="tv-next-score">${nextSc}</span>
                  </div>
                  <div class="tv-next-foot num">
                    <span>3DA <strong>${st.avg3.toFixed(1)}</strong></span>
                    <span>Last <strong>${pl.lastVisit !== null && pl.lastVisit !== undefined ? pl.lastVisit : "—"}</strong></span>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;
    }

    const vSum = (m.visitDarts || []).reduce((s, d) => s + (d.scoredPts ?? d.points ?? 0), 0);
    const visitSlotsHTML = `
      <div class="tv-visit-slots num">
        ${[0, 1, 2].map(i => {
          const d = (m.visitDarts || [])[i];
          const isCurr = i === (m.visitDarts || []).length;
          return `<div class="tv-vslot ${d ? "filled" : isCurr ? "curr" : ""}">${d ? esc(d.label) : "D" + (i + 1)}</div>`;
        }).join("")}
        <div class="tv-vtotal">${m.inputMode === "keypad" && m.keypadBuf ? esc(m.keypadBuf) : vSum}</div>
      </div>
    `;

    if (layout === "clean") {
      stageHTML = `
        <div class="tv-stage">
          ${sbHTML}
          <div class="tv-bottom-ribbon">
            <div style="display:flex; align-items:center; gap:12px;">
              <span class="dot" style="width:14px;height:14px;background:${actPl.color};"></span>
              <div>
                <div class="text-xs muted" style="letter-spacing:0.08em; font-weight:800;">${p.status === "finished" ? "MATCH WINNER" : "AT THE OCHE"}</div>
                <div style="font-size:clamp(1rem,1.8vw,1.65rem); font-weight:900; color:${p.status === "finished" ? esc(p.winner.color) : "#fff"};">
                  ${p.status === "finished" ? esc(p.winner.name) : esc(actPl.name)}
                </div>
              </div>
            </div>
            ${actPl.checkout && p.status === "active"
              ? `<div class="tv-co-inline num" style="margin:0;">FINISH: ${actPl.checkout.split(" ").join(" · ")}</div>`
              : visitSlotsHTML}
          </div>
        </div>
      `;
    } else {
      const is2P = m.players.length === 2;
      const isMulti = m.players.length > 2;
      const pA = m.players[0], pB = m.players[1];
      const sA = m.stats[pA.id], sB = is2P ? m.stats[pB.id] : null;
      const sAct = m.stats[actPl.id] || { avg3: 0, legAvg: 0, first9Avg: 0, coPct: 0, coHits: 0, coAtt: 0, c180: 0, c140: 0, c100: 0, c80: 0, c60: 0, highVisit: 0, highCo: 0, bestLegDarts: 0, recentVisits: [] };

      const h2h = (lbl, v1, v2, d1, d2) => {
        const mx = Math.max(0.0001, v1, v2);
        return `
          <div class="h2h-row">
            <div class="h2h-top num">
              <span style="color:${pA.color};">${d1}</span>
              <span class="h2h-lbl">${lbl}</span>
              <span style="color:${pB.color};">${d2}</span>
            </div>
            <div class="h2h-bars">
              <div class="h2h-track-l"><div class="h2h-fill" style="width:${(v1 / mx) * 100}%; background:${pA.color};"></div></div>
              <div class="h2h-track-r"><div class="h2h-fill" style="width:${(v2 / mx) * 100}%; background:${pB.color};"></div></div>
            </div>
          </div>
        `;
      };

      const actKpiHTML = `
        <div class="tv-kpi-grid ${isMulti ? "compact" : ""}">
          <div class="tv-kpi-card"><div class="tv-kpi-lbl">Match 3DA</div><div class="tv-kpi-val num" style="color:${actPl.color};">${sAct.avg3.toFixed(1)}</div><div class="tv-kpi-sub num">${sAct.dts || 0} darts</div></div>
          <div class="tv-kpi-card"><div class="tv-kpi-lbl">Current Leg</div><div class="tv-kpi-val num">${sAct.legAvg.toFixed(1)}</div><div class="tv-kpi-sub num">${actPl.legDartsLive ?? sAct.legDarts ?? 0}d in leg</div></div>
          <div class="tv-kpi-card"><div class="tv-kpi-lbl">First 9 Avg</div><div class="tv-kpi-val num">${sAct.first9Avg.toFixed(1)}</div><div class="tv-kpi-sub num">Opening 9</div></div>
          <div class="tv-kpi-card"><div class="tv-kpi-lbl">Checkout %</div><div class="tv-kpi-val num" style="color:var(--amber);">${sAct.coPct.toFixed(0)}%</div><div class="tv-kpi-sub num">${sAct.coHits || 0} / ${sAct.coAtt || 0}</div></div>
          <div class="tv-kpi-card"><div class="tv-kpi-lbl">180 / 140+ / 100+</div><div class="tv-kpi-val num">${sAct.c180} / ${sAct.c140} / ${sAct.c100}</div><div class="tv-kpi-sub num">60+: ${(sAct.c60 || 0) + (sAct.c80 || 0) + (sAct.c100 || 0)}</div></div>
          <div class="tv-kpi-card"><div class="tv-kpi-lbl">High Visit / CO</div><div class="tv-kpi-val num">${sAct.highVisit} / ${sAct.highCo || "—"}</div><div class="tv-kpi-sub num">${sAct.bestLegDarts ? `Best: ${sAct.bestLegDarts}d` : "Best leg: —"}</div></div>
        </div>
      `;

      let statRowsHTML = "";
      if (is2P) {
        statRowsHTML = `
          <div class="tv-h2h-list">
            ${h2h("Match 3-Dart Avg", sA.avg3, sB.avg3, sA.avg3.toFixed(1), sB.avg3.toFixed(1))}
            ${h2h("Current Leg Avg", sA.legAvg, sB.legAvg, sA.legAvg.toFixed(1), sB.legAvg.toFixed(1))}
            ${h2h("First 9-Dart Avg", sA.first9Avg, sB.first9Avg, sA.first9Avg.toFixed(1), sB.first9Avg.toFixed(1))}
            ${h2h("Checkout %", sA.coPct, sB.coPct, `${sA.coPct.toFixed(0)}% (${sA.coHits}/${sA.coAtt})`, `${sB.coPct.toFixed(0)}% (${sB.coHits}/${sB.coAtt})`)}
            ${h2h("180s / 140+ / 100+", sA.c100, sB.c100, `${sA.c180} / ${sA.c140} / ${sA.c100}`, `${sB.c180} / ${sB.c140} / ${sB.c100}`)}
            ${h2h("Highest Visit / CO", sA.highVisit, sB.highVisit, `${sA.highVisit} / ${sA.highCo || "—"}`, `${sB.highVisit} / ${sB.highCo || "—"}`)}
            ${h2h("Holds / Breaks", sA.breaks + sA.holds, sB.breaks + sB.holds, `${sA.holds}H / ${sA.breaks}B`, `${sB.holds}H / ${sB.breaks}B`)}
          </div>
        `;
      } else if (isMulti) {
        const maxAvg = Math.max(1, ...m.players.map(pl => m.stats[pl.id]?.avg3 || 0));
        const hasSets = m.config.setsTarget > 1;
        statRowsHTML = `
          <div class="tv-an-wrap">
            <div class="tv-an-table-wrap">
              <table class="tv-an-table num">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th class="r">Rem</th>
                    <th class="c">${hasSets ? "S / L" : "Legs"}</th>
                    <th class="r">3DA</th>
                    <th class="r">First 9</th>
                    <th class="r">CO %</th>
                    <th class="r">100+</th>
                    <th class="r">High</th>
                  </tr>
                </thead>
                <tbody>
                  ${m.players.map((pl, i) => {
                    const st = m.stats[pl.id] || { avg3: 0, first9Avg: 0, coPct: 0, c180: 0, c100: 0, highVisit: 0 };
                    const isAct = i === actIdx;
                    const barW = st.avg3 > 0 ? Math.max(6, Math.round((st.avg3 / maxAvg) * 100)) : 0;
                    return `
                      <tr class="${isAct ? "active" : ""}" style="--p-accent:${pl.color};">
                        <td class="tv-an-pname"><span class="dot" style="background:${pl.color}; flex-shrink:0;"></span><span>${esc(pl.name)}</span></td>
                        <td class="r tv-an-rem">${pl.liveScore}</td>
                        <td class="c">${hasSets ? `${pl.setsWon}-${pl.legsWon}` : pl.legsWon}</td>
                        <td class="r">
                          <strong>${st.avg3.toFixed(1)}</strong>
                          <div class="tv-an-bar"><span style="width:${barW}%; background:${pl.color};"></span></div>
                        </td>
                        <td class="r">${st.first9Avg.toFixed(1)}</td>
                        <td class="r">${st.coPct.toFixed(0)}%</td>
                        <td class="r">${st.c100}${st.c180 ? ` <span class="pill pill-am" style="padding:0 4px;font-size:9.5px;">${st.c180}×180</span>` : ""}</td>
                        <td class="r">${st.highVisit || "—"}</td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
            <div class="tv-an-subhdr"><span>AT THE OCHE · <strong style="color:${actPl.color};">${esc(actPl.name)}</strong></span>${sAct.recentVisits?.length ? `<span class="tv-an-recent num">Last: ${sAct.recentVisits.slice(0, 5).map(v => v.isBust ? "BUST" : v.points).join(" · ")}</span>` : ""}</div>
            ${actKpiHTML}
          </div>
        `;
      } else {
        statRowsHTML = `
          <div class="tv-an-wrap">
            ${actKpiHTML}
            <div class="tv-an-subhdr">
              <span>RECENT VISITS</span>
              <span class="num">${sAct.recentVisits?.length ? sAct.recentVisits.slice(0, 8).map(v => v.isBust ? "BUST" : v.points).join(" · ") : "No visits thrown yet"}</span>
            </div>
          </div>
        `;
      }

      stageHTML = `
        <div class="tv-stage with-stats">
          ${sbHTML}
          <div class="tv-stats-deck">
            <div class="tv-panel">
              <div class="tv-panel-title">
                <span>Live Match Analytics</span>
                ${is2P ? `<span class="num"><span style="color:${pA.color};">${esc(pA.name)}</span> vs <span style="color:${pB.color};">${esc(pB.name)}</span></span>` : isMulti ? `<span class="num">${m.players.length} Players · <span style="color:${actPl.color};">${esc(actPl.name)}</span></span>` : `<span style="color:${actPl.color};">${esc(actPl.name)}</span>`}
              </div>
              ${is2P && typeof renderWinProbBarHTML === "function" ? renderWinProbBarHTML(m) : ""}
              <div class="tv-stats-scroll">${statRowsHTML}</div>
            </div>
            <div class="tv-panel">
              <div class="tv-panel-title">
                <span>Live Board &amp; Visit</span>
                <span class="pill pill-em num">${actPl.checkout ? "Target: " + actPl.checkout.split(" ")[0] : "Visit: " + vSum}</span>
              </div>
              <div style="margin-bottom:8px; display:flex; justify-content:center;">${visitSlotsHTML}</div>
              <div class="tv-board-box ${actPl.checkout ? "checkout-pulse" : ""}"><canvas id="tv-live-board"></canvas></div>
            </div>
          </div>
        </div>
      `;
    }
  }

  const co = ui.tv.activeCallout;
  const calloutHTML = co ? `
    <div class="tv-callout-overlay">
      <div class="tv-callout-card" style="--co-accent:${esc(co.accent || "var(--amber)")}; --co-glow:${esc(co.glow || "rgba(245,158,11,0.45)")};">
        <div class="tv-callout-title num">${esc(co.title)}</div>
        <div class="tv-callout-sub">${esc(co.subtitle)}</div>
      </div>
    </div>
  ` : "";

  const w = ui.tv.wireless;
  const tvWirelessBtn = w.role === "tv" && w.status === "connected"
    ? `<button class="btn btn-xs pill-em" onclick="disconnectWirelessTV()" title="Disconnect">${uiIcon("radio", 12)} ${esc(w.roomCode)}</button>`
    : w.role === "tv" && (w.status === "connecting" || w.status === "reconnecting")
      ? `<button class="btn btn-xs pill-am" onclick="disconnectWirelessTV()" title="Cancel">${uiIcon("radio", 12)} ${esc(w.roomCode)}...</button>`
      : w.role === "phone" && w.roomCode
        ? `<span class="pill ${w.viewerCount > 0 ? "pill-em" : "pill-am"}">${uiIcon("radio", 12)} ${esc(w.roomCode)} (${w.viewerCount})</span>`
        : `<button class="btn btn-xs btn-ghost" onclick="openJoinTVSheet()">${uiIcon("radio", 12)} Join</button>`;

  const branding = p && p.branding ? p.branding : ui.tv.branding;
  const accentStyle = branding && branding.accent ? `style="border-bottom-color:${esc(branding.accent)};"` : "";
  root.innerHTML = `
    <div class="tv-topbar" ${accentStyle}>
      <div class="tv-brand">
        ${typeof renderTVSyncDot === "function" ? renderTVSyncDot() : `<span class="tv-live-dot"></span>`}
        ${branding && branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="" class="tv-brand-logo">` : ""}
        <span>${esc((branding && branding.eventName) || "OchePro TV")}</span>
      </div>
      <div class="tv-ticker num">${tickerText}</div>
      <div class="tv-controls">
        ${m ? `<button class="btn btn-xs ${ui.tv.taleOfTape ? "btn-amber" : "btn-ghost"}" onclick="toggleTaleOfTape()" title="Tale of the Tape (T)">Tape</button>` : ""}
        <button class="btn btn-xs ${ui.tv.qrOverlay ? "btn-amber" : "btn-ghost"}" onclick="toggleTVQROverlay()" title="Room QR Code (Q)">QR</button>
        ${tvWirelessBtn}
        <div class="seg" style="padding:2px;">
          <button class="seg-btn ${layout === "clean" ? "active-em" : ""}" style="padding:5px 9px;" onclick="setTVLayout('clean')" title="1">Clean</button>
          <button class="seg-btn ${layout === "stats" ? "active-em" : ""}" style="padding:5px 9px;" onclick="setTVLayout('stats')" title="2">Stats</button>
          <button class="seg-btn ${layout === "hud" ? "active-em" : ""}" style="padding:5px 9px;" onclick="setTVLayout('hud')" title="3">HUD</button>
          <button class="seg-btn ${layout === "tourney" ? "active-em" : ""}" style="padding:5px 9px;" onclick="setTVLayout('tourney')" title="4">Tourney</button>
        </div>
        <button class="icon-btn" onclick="toggleTVFullscreen()" title="Fullscreen (F)">${uiIcon("expand", 14)}</button>
        ${ui.tv.inTabPreview ? `<button class="btn btn-xs btn-danger" onclick="exitInTabTVMode()">Back</button>` : ""}
      </div>
    </div>
    ${stageHTML}
    ${renderLowerThirdHTML()}
    ${renderTaleOfTapeHTML(m)}
    ${typeof renderLegRecapOverlay === "function" ? renderLegRecapOverlay() : ""}
    ${typeof renderTVQROverlay === "function" ? renderTVQROverlay() : ""}
    ${calloutHTML}
  `;

  if (m && layout === "stats") {
    const cv = document.getElementById("tv-live-board");
    const pins = (m.visitDarts || []).filter(d => typeof d.x === "number" && typeof d.y === "number");
    const actPl = m.players[m.currentTurnIndex];
    const hl = actPl && actPl.checkout ? parseTargetHighlight(actPl.checkout) : null;
    drawTVBoardCanvas(cv, pins, hl);
  }
}

function drawTVBoardCanvas(cv, pins = [], highlightTarget = null) {
  if (!cv) return;
  const parent = cv.parentElement;
  const rect = parent ? parent.getBoundingClientRect() : { width: 320, height: 320 };
  const S = Math.max(100, Math.floor(Math.min(rect.width || 320, rect.height || 320) - 6));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.style.width = S + "px";
  cv.style.height = S + "px";
  cv.width = Math.round(S * dpr);
  cv.height = Math.round(S * dpr);
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawDartboardVector(ctx, S / 2, S / 2, S / 2, { pins, highlightTarget });
}
