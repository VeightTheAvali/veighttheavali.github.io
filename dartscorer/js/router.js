"use strict";

/* ============================================================================
   11. MAIN RENDERER & NAVIGATION
   ============================================================================ */
function switchTab(tab) {
  ui.tab = tab;
  document.querySelectorAll("#shell-nav .nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  render();
}

function renderDefaultHeader() {
  const signedIn = typeof isSignedInAccount === "function" && isSignedInAccount();
  const kiosk = typeof isBarKioskLocked === "function" && isBarKioskLocked();
  const venue = typeof getActiveVenue === "function" ? getActiveVenue() : null;
  const handle = ui.account?.profile?.handle || "";
  const reqCount = (ui.account?.incomingLinkRequests || []).length;
  const syncDotColor =
    reqCount > 0 ? "var(--amber)" :
    ui.account?.syncStatus === "synced" ? "var(--accent)" :
    ui.account?.syncStatus === "syncing" ? "var(--amber)" :
    ui.account?.syncStatus === "error" ? "var(--crimson)" : "var(--text-3)";

  const isDesktop = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <div class="brand-group">
        ${kiosk
          ? `<span class="home-link" style="cursor:default;">${venue ? esc(venue.name.slice(0, 18)) : `Veight<span>.</span>`}</span><span class="brand-sep" aria-hidden="true">/</span><span class="brand-sub">Bar Mode</span>`
          : `<a class="home-link" href="../index.html" aria-label="Back to Veight main page">Veight<span>.</span></a><span class="brand-sep" aria-hidden="true">/</span><span class="brand-sub">Darts</span>`}
      </div>
      <div class="row hdr-actions" style="gap:6px; flex-shrink:0;">
        ${!kiosk && ui.installPrompt ? `<button class="btn btn-xs btn-primary" onclick="triggerAppInstall()" title="Install App">${uiIcon("download", 13)}<span class="hdr-lbl-sm"> Install</span></button>` : ""}
        ${isDesktop ? `<button class="btn btn-xs btn-ghost" onclick="openKeyboardShortcutsSheet()" title="Keyboard Shortcuts (?)" style="padding:5px 7px;">${uiIcon("keyboard", 13)}</button>` : ""}
        <button class="btn btn-xs btn-ghost" onclick="openVenueSheet()" title="Pub / Venue Mode">${venue ? `<span class="dot" style="width:6px;height:6px;background:var(--amber);"></span> ${esc(venue.name.slice(0, 10))}` : "Venue"}</button>
        <button class="btn btn-xs btn-ghost" onclick="openTVSheet()" title="TV Display">${uiIcon("tv", 13)}<span class="hdr-lbl-sm"> TV</span></button>
        ${kiosk
          ? `<button class="btn btn-xs btn-amber" onclick="openUnlockKioskSheet()" title="Unlock Bar Kiosk Mode">🔒 Kiosk</button>`
          : signedIn
            ? `<button class="btn btn-xs btn-ghost" style="padding:5px 7px; ${reqCount > 0 ? "border-color:var(--amber-bd);" : ""}" onclick="openAccountSheet()" title="Account Settings &amp; Sync">${uiIcon("settings", 13)}${reqCount > 0 ? ` <span class="pill pill-am" style="padding:0 4px;font-size:10px;">${reqCount}</span>` : ""}</button>
               <button class="btn btn-xs" onclick="openPublicProfile('${esc(ui.account.user.uid)}')" title="View your public profile">${typeof renderAvatarDot === "function" ? renderAvatarDot(ui.account.profile, 18) : `<span class="dot" style="width:6px;height:6px;background:${syncDotColor};"></span>`}@${esc((handle || "account").slice(0, 12))}</button>`
            : `<button class="btn btn-xs btn-ghost" style="padding:5px 7px;" onclick="openAppSettingsSheet()" title="App Settings">${uiIcon("settings", 13)}</button>
               <button class="btn btn-xs btn-ghost" onclick="openAccountSheet()" title="Sign in (optional)">${uiIcon("user", 13)} Account</button>`}
      </div>
    </div>
  `;
}

function render() {
  destroyLoupe();
  if (ui.tv.isTVMode) {
    renderTVView();
    return;
  }
  if (typeof saveUIPrefs === "function") saveUIPrefs();

  const nav = document.getElementById("shell-nav");
  const body = document.getElementById("shell-body");
  const inSession = !!getActiveMatch() || !!getActiveCricket() || !!ui.practice.active || !!ui.bullUp || !!ui.partyActive;

  nav.classList.toggle("hidden", inSession);
  body.classList.toggle("match-mode", inSession);
  document.body.classList.toggle("in-session", inSession);

  if (!inSession) {
    document.querySelectorAll("#shell-nav .nav-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tab === ui.tab);
    });
  }

  if (ui.bullUp) { broadcastTVState(); renderBullUp(); updateWakeLockState(); return; }
  if (getActiveMatch()) { broadcastTVState(); renderActiveMatch(); updateWakeLockState(); return; }
  if (getActiveCricket()) { renderActiveCricket(); updateWakeLockState(); return; }
  if (ui.partyActive && typeof renderActivePartyGame === "function") { renderActivePartyGame(); updateWakeLockState(); return; }
  if (ui.practice.active) { renderActivePractice(); updateWakeLockState(); return; }

  updateWakeLockState();
  renderDefaultHeader();
  if (ui.tab === "play") renderPlayTab();
  else if (ui.tab === "practice") renderPracticeTab();
  else if (ui.tab === "tourneys") renderTourneysTab();
  else if (ui.tab === "stats") renderStatsTab();
  else if (ui.tab === "players") renderPlayersTab();
}

