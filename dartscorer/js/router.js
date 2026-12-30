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
  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <div class="brand">
        <div class="brand-badge">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/></svg>
        </div>
        <span>OchePro</span>
      </div>
      <div class="row" style="gap:6px;">
        ${ui.installPrompt ? `<button class="btn btn-xs btn-primary" onclick="triggerAppInstall()">${uiIcon("download", 13)} Install</button>` : ""}
        <button class="btn btn-xs btn-ghost" onclick="openTVSheet()">${uiIcon("tv", 13)} TV</button>
        <button class="btn btn-xs btn-ghost" onclick="openBackupSheet()">Backup</button>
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
  const inSession = !!getActiveMatch() || !!getActiveCricket() || !!ui.practice.active || !!ui.bullUp;

  nav.classList.toggle("hidden", inSession);
  body.classList.toggle("match-mode", inSession);

  if (!inSession) {
    document.querySelectorAll("#shell-nav .nav-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tab === ui.tab);
    });
  }

  if (ui.bullUp) { broadcastTVState(); renderBullUp(); updateWakeLockState(); return; }
  if (getActiveMatch()) { broadcastTVState(); renderActiveMatch(); updateWakeLockState(); return; }
  if (getActiveCricket()) { renderActiveCricket(); updateWakeLockState(); return; }
  if (ui.practice.active) { renderActivePractice(); updateWakeLockState(); return; }

  updateWakeLockState();
  renderDefaultHeader();
  if (ui.tab === "play") renderPlayTab();
  else if (ui.tab === "practice") renderPracticeTab();
  else if (ui.tab === "tourneys") renderTourneysTab();
  else if (ui.tab === "stats") renderStatsTab();
  else if (ui.tab === "players") renderPlayersTab();
}

