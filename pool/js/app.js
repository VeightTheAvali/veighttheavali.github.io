"use strict";

/* ============================================================================
   APP SHELL, ROUTER, ACCOUNT & CLUB SHEETS, PWA REGISTRATION
   ============================================================================ */

function switchTab(tab) {
  appState.ui.tab = tab;
  if (tab === "play") appState.ui.playSubView = "hub";
  render();
}

function renderDefaultHeader() {
  const user = appState.cloud.user;
  const syncStatus = appState.cloud.syncStatus;
  const dotColor =
    syncStatus === "synced" ? "var(--good)" :
    syncStatus === "syncing" ? "var(--amber)" :
    syncStatus === "error" ? "var(--crimson)" : "var(--text-3)";

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <div class="brand-group">
        <a class="home-link" href="../index.html" aria-label="Back to Veight homepage">Veight<span>.</span></a>
        <span class="brand-sep" aria-hidden="true">/</span>
        <span class="brand-sub">Pool &amp; Snooker</span>
      </div>
      <div class="row" style="gap:6px; flex-shrink:0;">
        <button class="btn btn-xs btn-ghost" onclick="openSettingsSheet()" title="Appearance &amp; Settings">⚙</button>
        <button class="btn btn-xs" onclick="openAccountSheet()">
          <span style="width:7px; height:7px; border-radius:50%; background:${dotColor}; display:inline-block;"></span>
          <span>${user ? esc(user.displayName.slice(0, 12)) : "Sign In"}</span>
        </button>
      </div>
    </div>
  `;
}

function render() {
  const nav = document.getElementById("shell-nav");
  const body = document.getElementById("shell-body");
  const inFullBoard = !!appState.activeSnooker || !!appState.activeKiller || !!appState.spectatingMatch;

  nav.classList.toggle("hidden", inFullBoard);
  body.classList.toggle("match-mode", inFullBoard);
  updateWakeLock(inFullBoard);

  if (appState.spectatingMatch) {
    renderSnookerScoreboard(true);
    return;
  }
  if (appState.activeSnooker) {
    renderSnookerScoreboard(false);
    return;
  }
  if (appState.activeKiller) {
    renderKillerBoard();
    return;
  }

  document.querySelectorAll("#shell-nav .nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === appState.ui.tab);
  });

  renderDefaultHeader();
  if (appState.ui.tab === "leaderboard") renderLeaderboardTab();
  else if (appState.ui.tab === "feed") renderFeedTab();
  else if (appState.ui.tab === "play") renderPlayTab();
  else if (appState.ui.tab === "h2h") renderH2HTab();
  else if (appState.ui.tab === "profile") renderProfileTab();
}

/* Settings Sheet (Theme Switcher) */
function openSettingsSheet() {
  openSheet("Settings & Theme", `
    <div class="field" style="margin-bottom:14px;">
      <label>Color Scheme</label>
      <div class="grid-3">
        ${[
          { id: "midnight", label: "Midnight", sub: "veight.dev" },
          { id: "oled",     label: "OLED",     sub: "Pure black" },
          { id: "contrast", label: "Bar Mode", sub: "High contrast" }
        ].map(t => `
          <button class="btn ${appState.theme === t.id ? "btn-primary" : ""}" style="flex-direction:column; gap:2px; padding:10px 6px;" onclick="applyTheme('${t.id}'); saveLocalState(); openSettingsSheet();">
            <span>${t.label}</span>
            <span style="font-size:10px; opacity:0.8;">${t.sub}</span>
          </button>
        `).join("")}
      </div>
    </div>

    <div class="card card-tight" style="margin-bottom:12px;">
      <strong style="font-size:13px;">Active Club Season</strong>
      <div class="row-between" style="margin-top:6px;">
        <span class="mono">${esc(getActiveClub().activeSeason || getCurrentSeason())}</span>
        <button class="btn btn-xs" onclick="startNewClubSeason()">Start New Season</button>
      </div>
    </div>

    <div class="subtle">
      Offline-first PWA backed by Cloud Firestore (project: <code>dartscorer-3fcfb</code>). Matches queue automatically when pub Wi-Fi drops.
    </div>
  `);
}

function startNewClubSeason() {
  const club = getActiveClub();
  const next = window.prompt("Enter new season label (e.g. 2027-Q1 or Spring-27):", getCurrentSeason());
  if (!next || !next.trim()) return;
  club.activeSeason = next.trim().slice(0, 16);
  saveLocalState();
  showToast("Active season set to " + club.activeSeason);
  openSettingsSheet();
  render();
}

/* Club Switcher, Create & Invite QR Sheet */
function openClubSwitcherSheet() {
  const active = getActiveClub();
  const clubs = Object.values(appState.clubs || {});
  const inviteUrl = `${window.location.origin}${window.location.pathname}?club=${encodeURIComponent(active.inviteCode || "")}`;
  const qrUrl = !active.isLocal ? renderQrDataUrl(inviteUrl) : "";

  openSheet("Clubs & Invites", `
    <div class="section-label" style="margin-top:0;">Your Clubs</div>
    <div class="col" style="margin-bottom:14px;">
      ${clubs.map(c => `
        <button class="card card-tight row-between" style="text-align:left; ${c.id === active.id ? "border-color:var(--accent);" : ""}" onclick="selectClubById('${esc(c.id)}')">
          <div>
            <strong>${esc(c.name)}</strong>
            <div class="subtle">${Object.keys(c.members || {}).length} players · ${c.isLocal ? "Local Offline" : `Code: ${esc(c.inviteCode)}`}</div>
          </div>
          ${c.id === active.id ? `<span class="pill pill-accent">Active</span>` : `<span class="btn btn-xs">Open</span>`}
        </button>
      `).join("")}
    </div>

    ${active.isLocal && appState.cloud.user ? `
      <div class="card card-accent" style="margin-bottom:14px;">
        <strong style="font-size:13.5px; display:block; margin-bottom:4px;">Make "${esc(active.name)}" a Shared Cloud Club</strong>
        <p class="subtle" style="margin:0 0 10px;">Upload your players &amp; matches to Firestore so friends can join with a QR code and watch live Snooker.</p>
        <button class="btn btn-sm btn-primary btn-block" onclick="upgradeLocalClubToCloud('${esc(active.id)}').then(c => { if(c){ openClubSwitcherSheet(); render(); } })">
          Upload to Cloud &amp; Get Invite Code
        </button>
      </div>
    ` : !active.isLocal ? `
      <div class="card card-accent" style="text-align:center; margin-bottom:14px;">
        <div class="subtle">Invite Friends to <strong>${esc(active.name)}</strong></div>
        <div class="mono" style="font-size:22px; font-weight:800; letter-spacing:2px; margin:4px 0 8px;">${esc(active.inviteCode)}</div>
        ${qrUrl ? `<div class="qr-box" style="margin-bottom:8px;"><img src="${qrUrl}" alt="Club invite QR"></div>` : ""}
        <button class="btn btn-sm btn-primary btn-block" onclick="copyText('${esc(inviteUrl)}', 'Club invite link copied!')">Copy Invite Link</button>
      </div>
    ` : ""}

    <div class="grid-2">
      <div class="card card-tight">
        <strong style="font-size:13px; display:block; margin-bottom:6px;">Create Club</strong>
        <input id="new-club-name" class="input" placeholder="Friday Pub Crew" style="margin-bottom:7px; padding:7px 9px; font-size:13px;">
        <button class="btn btn-sm btn-primary btn-block" onclick="
          const n = document.getElementById('new-club-name').value;
          createCloudClub(n).then(c => { if(c){ closeSheet(); render(); } });
        ">Create</button>
      </div>
      <div class="card card-tight">
        <strong style="font-size:13px; display:block; margin-bottom:6px;">Join via Code</strong>
        <input id="join-club-code" class="input mono" placeholder="POOL88" style="margin-bottom:7px; padding:7px 9px; font-size:13px; text-transform:uppercase;">
        <button class="btn btn-sm btn-block" onclick="
          const code = document.getElementById('join-club-code').value;
          joinClubByInviteCode(code).then(ok => { if(ok){ closeSheet(); render(); } });
        ">Join Club</button>
      </div>
    </div>
  `);
}

function selectClubById(clubId) {
  if (!appState.clubs[clubId]) return;
  appState.activeClubId = clubId;
  appState.ui.profileMemberId = null;
  appState.ui.h2hPlayerA = null;
  appState.ui.h2hPlayerB = null;
  saveLocalState();
  attachActiveClubListeners();
  closeSheet();
  render();
}

/* Account & Firebase Auth Sheet */
function openAccountSheet() {
  const user = appState.cloud.user;
  if (user) {
    openSheet("Cloud Account", `
      <div class="card card-accent" style="margin-bottom:12px;">
        <div class="row" style="gap:10px;">
          ${renderAvatar({ displayName: user.displayName, avatarUrl: user.photoURL })}
          <div>
            <strong>${esc(user.displayName)}</strong>
            <div class="subtle">${esc(user.email)}</div>
          </div>
        </div>
        <div class="subtle" style="margin-top:8px;">
          Sync status: <strong>${esc(appState.cloud.syncStatus)}</strong>
          ${appState.cloud.errorMsg ? `<div style="color:var(--crimson); margin-top:4px;">${esc(appState.cloud.errorMsg)}</div>` : ""}
        </div>
      </div>
      <div class="grid-2">
        <button class="btn" onclick="closeSheet(); openClubSwitcherSheet();">Manage Clubs</button>
        <button class="btn btn-danger" onclick="signOutCloud()">Sign Out</button>
      </div>
    `);
    return;
  }

  openSheet("Sign In for Cloud Sync", `
    <p class="subtle" style="margin:0 0 12px;">Sign in to create shared friend clubs, sync across phones, and watch live Snooker tables. Local offline mode works anytime without an account.</p>

    <button class="btn btn-primary btn-block" style="margin-bottom:12px;" onclick="signInWithGoogle()">
      Continue with Google
    </button>

    <div class="card card-tight" style="margin-bottom:10px;">
      <strong style="font-size:13px; display:block; margin-bottom:8px;">Email &amp; Password</strong>
      <div class="col">
        <input id="auth-email" class="input" type="email" placeholder="you@example.com">
        <input id="auth-pass" class="input" type="password" placeholder="Password (6+ chars)">
        <div class="grid-2">
          <button class="btn btn-sm" onclick="signInWithEmailPassword(document.getElementById('auth-email').value, document.getElementById('auth-pass').value, false)">Sign In</button>
          <button class="btn btn-sm btn-ghost" onclick="signInWithEmailPassword(document.getElementById('auth-email').value, document.getElementById('auth-pass').value, true)">Register</button>
        </div>
      </div>
    </div>

    <div class="card card-tight">
      <strong style="font-size:13px; display:block; margin-bottom:6px;">Passwordless Email Link</strong>
      <div class="row">
        <input id="auth-link-email" class="input" type="email" placeholder="you@example.com" style="flex:1;">
        <button class="btn btn-sm" onclick="sendPasswordlessEmailLink(document.getElementById('auth-link-email').value)">Send Link</button>
      </div>
    </div>
  `);
}

/* Deep Links & Boot */
function handleDeepLinks() {
  const params = new URLSearchParams(window.location.search);
  const liveId = params.get("live");
  const clubCode = params.get("club");
  const claimCode = params.get("claim");
  if (liveId) {
    setTimeout(() => startSpectatingMatch(liveId), 800);
  } else if (clubCode) {
    setTimeout(async () => {
      if (appState.cloud.user) {
        const joined = await joinClubByInviteCode(clubCode);
        if (joined && claimCode) {
          setTimeout(() => claimGuestProfileByCode(claimCode).then(() => render()), 900);
        }
      } else {
        showToast(`Sign in to join club ${clubCode.toUpperCase()}${claimCode ? " & claim your profile" : ""}`);
      }
    }, 900);
  } else if (claimCode) {
    setTimeout(() => {
      if (appState.cloud.user) claimGuestProfileByCode(claimCode).then(() => render());
      else showToast(`Sign in to claim guest code ${claimCode.toUpperCase()}`);
    }, 900);
  }
}

function registerPoolServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(err => {
      console.warn("SW registration skipped:", err);
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadLocalState();
  render();
  initCloudFirebase();
  handleDeepLinks();
  registerPoolServiceWorker();
});
