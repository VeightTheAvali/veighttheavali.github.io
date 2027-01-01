"use strict";

/* ============================================================================
   19. PHYSICAL KEYBOARD SUPPORT & BOOTSTRAP
   ============================================================================ */
function initKeyboardControls() {
  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (ui.tv.isTVMode) return;
    if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (document.getElementById("sheet-root")?.innerHTML) closeSheet();
      else if (typeof openKeyboardShortcutsSheet === "function") openKeyboardShortcutsSheet();
      return;
    }
    if (document.getElementById("sheet-root")?.innerHTML || document.getElementById("confirm-root")?.innerHTML) return;

    const m = getActiveMatch();
    if (m) {
      // Ignore scoring keys while DartBot is actively throwing (except Undo)
      const isBotTurn = getPlayer(m.players[m.currentTurnIndex].id).isBot;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoOneDart();
        return;
      }
      if (isBotTurn) return;

      if (ui.inputMode === "keypad") {
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); kpTap(e.key); }
        else if (e.key === "Enter") { e.preventDefault(); if (ui.keypadBuf !== "") kpTap("OK"); }
        else if (e.key === "Backspace") {
          e.preventDefault();
          if (ui.keypadBuf.length > 0) { ui.keypadBuf = ui.keypadBuf.slice(0, -1); render(); }
          else undoOneDart();
        } else if (e.key === "Escape" || e.key === "Delete") {
          e.preventDefault();
          kpTap("CLR");
        }
      } else {
        // Dart-by-Dart & Board keyboard entry: s/d/t + 0-9 + Enter, Backspace, Ctrl+Z
        const k = e.key.toLowerCase();
        if (k === "s") { e.preventDefault(); ui.dbdMult = 1; render(); }
        else if (k === "d") { e.preventDefault(); ui.dbdMult = 2; render(); }
        else if (k === "t") { e.preventDefault(); ui.dbdMult = 3; render(); }
        else if (k === "m") { e.preventDefault(); ui.kbBuf = ""; recordDart({ label: "MISS", base: 0, mult: 0, points: 0 }, ui.inputMode); }
        else if (k === "b") {
          e.preventDefault();
          ui.kbBuf = "";
          if (ui.dbdMult === 2) recordDart({ label: "BULL", base: 25, mult: 2, points: 50 }, ui.inputMode);
          else recordDart({ label: "25", base: 25, mult: 1, points: 25 }, ui.inputMode);
        } else if (/^[0-9]$/.test(e.key)) {
          e.preventDefault();
          if (ui.kbBuf.length < 2) { ui.kbBuf += e.key; render(); }
        } else if (e.key === "Backspace") {
          e.preventDefault();
          if (ui.kbBuf.length > 0) { ui.kbBuf = ui.kbBuf.slice(0, -1); render(); }
          else undoOneDart();
        } else if (e.key === "Escape") {
          e.preventDefault();
          ui.kbBuf = "";
          render();
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (!ui.kbBuf) return;
          const num = parseInt(ui.kbBuf, 10);
          const mult = ui.dbdMult;
          ui.kbBuf = "";
          if (num === 0) {
            recordDart({ label: "MISS", base: 0, mult: 0, points: 0 }, ui.inputMode);
          } else if (num === 50 || (num === 25 && mult === 2)) {
            recordDart({ label: "BULL", base: 25, mult: 2, points: 50 }, ui.inputMode);
          } else if (num === 25) {
            recordDart({ label: "25", base: 25, mult: 1, points: 25 }, ui.inputMode);
          } else if (num >= 1 && num <= 20) {
            const pre = mult === 3 ? "T" : mult === 2 ? "D" : "S";
            recordDart({ label: pre + num, base: num, mult, points: num * mult }, ui.inputMode);
          } else {
            toast("Valid beds: 0, 1–20, 25, 50", "am");
            render();
          }
        }
      }
      return;
    }

    // Cricket keyboard undo
    if (typeof getActiveCricket === "function" && getActiveCricket()) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoCricketDart();
      }
      return;
    }

    // Party games keyboard shortcuts (Ctrl+Z undo, M for Miss)
    if (ui.partyActive && !ui.partyActive.winnerId) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (typeof undoPartyDart === "function") undoPartyDart();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        if (typeof handlePartyBoardHit === "function") handlePartyBoardHit({ label: "MISS", base: 0, mult: 0, points: 0 });
      }
      return;
    }

    // Practice keyboard shortcuts
    const pr = ui.practice.active;
    if (pr) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoPracticeDart();
      } else if (pr.type === "c121" && ui.practice.inputMode === "buttons") {
        if (/^[0-9]$/.test(e.key) && ui.practice.c121Keypad.length < 3) { e.preventDefault(); ui.practice.c121Keypad += e.key; render(); }
        else if (e.key === "Backspace") { e.preventDefault(); ui.practice.c121Keypad = ui.practice.c121Keypad.slice(0, -1); render(); }
        else if (e.key === "Enter") { e.preventDefault(); submitC121VisitScore(ui.practice.c121Keypad || "0"); }
      }
    }
  });
}

initTVTransport();
if (typeof initTVKeyboardShortcuts === "function") initTVKeyboardShortcuts();
initKeyboardControls();

(function initResponsiveCanvasRedraw() {
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    if (ui.tv.isTVMode) return;
    const tag = (document.activeElement && document.activeElement.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const needsRedraw =
      (getActiveMatch() && ui.inputMode === "board") ||
      (typeof getActiveCricket === "function" && getActiveCricket() && ui.cricketInputMode === "board") ||
      (ui.partyActive && ui.partyActive.inputMode === "board") ||
      (ui.practice.active && ui.practice.inputMode === "board") ||
      (ui.bullUp && ui.bullUp.inputMode === "board") ||
      (!getActiveMatch() && !(typeof getActiveCricket === "function" && getActiveCricket()) && !ui.partyActive && !ui.practice.active && !ui.bullUp && (
        (ui.tab === "stats" && (ui.stats.subTab === "trends" || ui.stats.subTab === "heatmap")) ||
        ui.tab === "practice"
      ));
    if (!needsRedraw) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => render(), 120);
  });
})();

function initBackButtonNavigation() {
  if (ui.tv.isTVMode || typeof history === "undefined" || !history.pushState) return;
  try {
    history.replaceState({ ochepro: "root" }, "");
    history.pushState({ ochepro: "guard" }, "");
  } catch (_) {
    return;
  }

  const rearmGuard = () => {
    try { history.pushState({ ochepro: "guard" }, ""); } catch (_) {}
  };

  window.addEventListener("popstate", () => {
    if (document.getElementById("confirm-root")?.innerHTML) {
      closeConfirm();
      rearmGuard();
      return;
    }
    if (document.getElementById("sheet-root")?.innerHTML) {
      closeSheet();
      rearmGuard();
      return;
    }
    if (ui.tv.isTVMode && ui.tv.inTabPreview) {
      exitInTabTVMode();
      rearmGuard();
      return;
    }
    if (ui.bullUp) {
      ui.bullUp = null;
      broadcastTVState();
      render();
      rearmGuard();
      return;
    }
    if (getActiveMatch()) {
      openExitMatchSheet();
      rearmGuard();
      return;
    }
    if (typeof getActiveCricket === "function" && getActiveCricket()) {
      openExitCricketSheet();
      rearmGuard();
      return;
    }
    if (ui.practice.active) {
      const s = ui.practice.active;
      openConfirm({
        title: "End Practice?",
        message: s.type === "c121" ? "Finish and save this 121 session?" : "Exit this practice session without saving?",
        confirmText: s.type === "c121" ? "Finish & Save" : "Exit",
        danger: s.type !== "c121",
        onConfirm: () => finishPracticeSession(s.type === "c121")
      });
      rearmGuard();
      return;
    }
    if (ui.tab === "tourneys" && ui.tourney.view !== "list") {
      ui.tourney.view = "list";
      render();
      rearmGuard();
      return;
    }
    if (ui.tab !== "play") {
      switchTab("play");
      rearmGuard();
      return;
    }
    // Already at root Play tab with no overlays open: let browser handle back
  });
}

function triggerAppInstall() {
  const promptEvt = ui.installPrompt;
  if (!promptEvt) return;
  ui.installPrompt = null;
  promptEvt.prompt();
  if (promptEvt.userChoice) {
    promptEvt.userChoice.finally(() => render());
  } else {
    render();
  }
}

(function initPWA() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    ui.installPrompt = e;
    if (!ui.tv.isTVMode) render();
  });
  window.addEventListener("appinstalled", () => {
    ui.installPrompt = null;
    toast("OchePro installed", "em");
    if (!ui.tv.isTVMode) render();
  });
  if ("serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.protocol === "http:")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();

(function bootstrapApp() {
  const params = new URLSearchParams(window.location.search || "");
  const hash = window.location.hash || "";
  const initLayout = window.__OCHEPRO_TV_INIT || params.get("tv") || (hash.startsWith("#tv=") ? hash.slice(4) : null);
  if (initLayout) {
    ui.tv.isTVMode = true;
    ui.tv.inTabPreview = false;
    ui.tv.layout = ["clean", "stats", "hud"].includes(initLayout) ? initLayout : "clean";
    const rawBg = params.get("bg");
    if (rawBg && ["dark", "stage", "chroma", "transparent"].includes(rawBg)) ui.tv.hudBg = rawBg;
    document.body.classList.add("tv-mode");
    document.getElementById("tv-root").classList.remove("hidden");
    applyTVBackgroundClasses();
    try {
      const cached = localStorage.getItem(TV_STORAGE_KEY);
      if (cached) ui.tv.payload = JSON.parse(cached);
    } catch (_) {}
    renderTVView();
    if (ui.tv.layout === "hud") scheduleHudAutoDrawer();
    try { if (ui.tv.channel) ui.tv.channel.postMessage({ type: "TV_REQUEST_SYNC" }); } catch (_) {}
    try { if (window.opener && !window.opener.closed) window.opener.postMessage({ type: "TV_REQUEST_SYNC" }, "*"); } catch (_) {}
    updateWakeLockState();
    const roomParam = (params.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (roomParam.length >= 4 && roomParam.length <= 8) connectTVToRoom(roomParam);
  } else {
    initBackButtonNavigation();
    if (typeof initAccountSystem === "function") initAccountSystem();
    render();
    const linkParam = (params.get("link") || "").trim();
    if (linkParam && typeof openIncomingLinkParamSheet === "function") {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("link");
        history.replaceState(null, "", cleanUrl.toString());
      } catch (_) {}
      setTimeout(() => openIncomingLinkParamSheet(linkParam), 250);
    }
    const onlineRoomParam = (params.get("online") || "").trim();
    if (onlineRoomParam && typeof openOnlineMatchSheet === "function") {
      setTimeout(() => openOnlineMatchSheet(onlineRoomParam), 250);
    }
    const profileParam = (params.get("profile") || "").trim();
    if (profileParam && typeof openPublicProfileByHandle === "function") {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("profile");
        history.replaceState(null, "", cleanUrl.toString());
      } catch (_) {}
      setTimeout(() => openPublicProfileByHandle(profileParam), 260);
    }
    const venueParam = (params.get("venue") || "").trim();
    if (venueParam && typeof joinVenueBySlug === "function") {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("venue");
        history.replaceState(null, "", cleanUrl.toString());
      } catch (_) {}
      setTimeout(() => joinVenueBySlug(venueParam, false).then(ok => { if (ok) openVenueSheet(); }), 280);
    } else if (typeof initVenueMode === "function") {
      initVenueMode();
    }
    if (getActiveMatch()) {
      scheduleBotThrowIfNeeded();
    }
    try {
      const savedHostRoom = localStorage.getItem(TV_HOST_ROOM_KEY);
      if (savedHostRoom && savedHostRoom.length >= 4 && savedHostRoom.length <= 8) {
        startPhoneTVHost(savedHostRoom, { silent: true });
      }
    } catch (_) {}
  }
})();
