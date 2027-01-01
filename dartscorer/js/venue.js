"use strict";

/* ============================================================================
   PUB / VENUE MODE & LOCAL VENUE LEADERBOARD
   Firebase RTDB:
     venues/{slug}/meta    -> { slug, name, tagline, accent, ownerUid, createdAt }
     venues/{slug}/players -> { [playerKey]: { key, uid, handle, name, color, avatarDataUrl, avatarEmoji, rating, peak, matches, wins, lastDelta, updatedAt } }
     venues/{slug}/matches -> { [matchId]: { id, p1Key, p1Name, p2Key, p2Name, winnerKey, legsA, legsB, startScore, completedAt } }
   ============================================================================ */

const VENUE_STORAGE_KEY = "ochepro_active_venue_v1";
const KIOSK_STORAGE_KEY = "ochepro_bar_kiosk_v1";

function hashKioskPin(pin) {
  const s = "ochepro_kiosk_v1:" + String(pin || "").trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function getKioskState() {
  try {
    const raw = localStorage.getItem(KIOSK_STORAGE_KEY);
    if (!raw) return { locked: false, pinHash: "" };
    const parsed = JSON.parse(raw);
    return { locked: !!parsed.locked && !!parsed.pinHash, pinHash: String(parsed.pinHash || "") };
  } catch (_) {
    return { locked: false, pinHash: "" };
  }
}

function isBarKioskLocked() {
  return getKioskState().locked;
}

function openEnableKioskSheet() {
  if (isBarKioskLocked()) { openUnlockKioskSheet(); return; }
  openSheet(`
    <div class="sheet-title">
      <span>🔒 Enable Bar Kiosk Mode</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <form class="card" onsubmit="event.preventDefault(); confirmEnableKiosk();">
      <div class="text-xs muted mb-2">Locks this tablet for pub/club use: hides Account, Admin, Venue Leave/Edit, player deletion, and site exit links until staff enter the PIN.</div>
      <label class="field-label">Set Staff PIN (4–6 digits)</label>
      <input type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" class="input num mb-2" id="kiosk-pin-1" placeholder="e.g. 2580" required style="letter-spacing:0.25em; font-size:18px; text-align:center;">
      <label class="field-label">Confirm PIN</label>
      <input type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" class="input num mb-2" id="kiosk-pin-2" placeholder="Repeat PIN" required style="letter-spacing:0.25em; font-size:18px; text-align:center;">
      <button type="submit" class="btn btn-amber btn-block">🔒 Lock in Bar Kiosk Mode</button>
    </form>
  `);
}

function confirmEnableKiosk() {
  const p1 = (document.getElementById("kiosk-pin-1")?.value || "").trim();
  const p2 = (document.getElementById("kiosk-pin-2")?.value || "").trim();
  if (!/^\d{4,6}$/.test(p1)) { toast("PIN must be 4–6 digits", "am"); return; }
  if (p1 !== p2) { toast("PINs do not match", "cr"); return; }
  try {
    localStorage.setItem(KIOSK_STORAGE_KEY, JSON.stringify({ locked: true, pinHash: hashKioskPin(p1) }));
  } catch (_) {}
  closeSheet();
  toast("Bar Kiosk Mode locked 🔒", "em");
  render();
}

function openUnlockKioskSheet() {
  openSheet(`
    <div class="sheet-title">
      <span>🔒 Bar Kiosk Locked</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <form class="card" onsubmit="event.preventDefault(); confirmUnlockKiosk();">
      <div class="text-xs muted mb-2">Enter the staff PIN to unlock Account, Admin, and Venue settings.</div>
      <input type="password" inputmode="numeric" maxlength="6" class="input num mb-2" id="kiosk-unlock-pin" placeholder="Staff PIN" required autofocus style="letter-spacing:0.25em; font-size:20px; text-align:center;">
      <button type="submit" class="btn btn-primary btn-block">Unlock Tablet</button>
    </form>
  `);
}

function confirmUnlockKiosk() {
  const pin = (document.getElementById("kiosk-unlock-pin")?.value || "").trim();
  const ks = getKioskState();
  if (!ks.locked || hashKioskPin(pin) !== ks.pinHash) {
    toast("Incorrect staff PIN", "cr");
    return;
  }
  try { localStorage.removeItem(KIOSK_STORAGE_KEY); } catch (_) {}
  closeSheet();
  toast("Bar Kiosk Mode unlocked", "em");
  render();
}

const venueState = {
  slug: "",
  meta: null,
  players: {},
  matches: {},
  tournaments: {},
  boards: {},
  unsub: null,
  sheetOpen: false
};

function cleanVenueSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function getActiveVenue() {
  return venueState.slug && venueState.meta ? venueState.meta : null;
}

function openTVWallWindow(extraRooms = []) {
  try {
    const u = new URL("tv.html", window.location.href);
    u.search = "";
    u.searchParams.set("wall", "1");
    const codes = [...extraRooms];
    if (ui.tv?.wireless?.role === "phone" && ui.tv.wireless.roomCode && !codes.includes(ui.tv.wireless.roomCode)) {
      codes.unshift(ui.tv.wireless.roomCode);
    }
    if (codes.length) u.searchParams.set("rooms", codes.slice(0, 4).join(","));
    if (venueState.slug) u.searchParams.set("venue", venueState.slug);
    window.open(u.toString(), "_blank", "noopener");
  } catch (_) {
    window.open("tv.html?wall=1", "_blank", "noopener");
  }
}

function initVenueMode() {
  try {
    const saved = localStorage.getItem(VENUE_STORAGE_KEY);
    if (saved) joinVenueBySlug(saved, true);
  } catch (_) {}
}

function stopVenueListener() {
  if (venueState.unsub) {
    try { venueState.unsub(); } catch (_) {}
    venueState.unsub = null;
  }
}

async function joinVenueBySlug(rawSlug, silent = false) {
  const slug = cleanVenueSlug(rawSlug);
  if (slug.length < 3) {
    if (!silent) toast("Enter a valid venue code (min 3 chars)", "am");
    return false;
  }
  try {
    const { db } = await ensureFirebaseApp();
    const metaSnap = await db.ref(`venues/${slug}/meta`).once("value");
    if (!metaSnap.exists()) {
      if (!silent) toast(`Venue "${slug}" not found`, "cr");
      return false;
    }

    stopVenueListener();
    venueState.slug = slug;
    venueState.meta = metaSnap.val();
    try { localStorage.setItem(VENUE_STORAGE_KEY, slug); } catch (_) {}

    // Save prior TV branding once so leaving Venue Mode restores it cleanly
    if (!venueState._savedTvBranding) {
      venueState._savedTvBranding = JSON.parse(JSON.stringify(ui.tv.branding || { eventName: "", logoUrl: "", accent: "" }));
    }
    const applyVenueTvBranding = (meta) => {
      if (!meta?.name) return;
      ui.tv.branding = {
        ...(ui.tv.branding || {}),
        eventName: meta.name,
        accent: safeHexColor(meta.accent, "#e0b94d")
      };
      broadcastTVState();
    };
    applyVenueTvBranding(venueState.meta);

    const ref = db.ref(`venues/${slug}`);
    const fn = ref.on("value", snap => {
      const val = snap.val() || {};
      venueState.meta = val.meta || venueState.meta;
      venueState.players = val.players && typeof val.players === "object" ? val.players : {};
      venueState.matches = val.matches && typeof val.matches === "object" ? val.matches : {};
      venueState.tournaments = val.tournaments && typeof val.tournaments === "object" ? val.tournaments : {};
      venueState.boards = val.boards && typeof val.boards === "object" ? val.boards : {};
      applyVenueTvBranding(venueState.meta);
      if (venueState.sheetOpen && document.querySelector("[data-venue-sheet='1']")) {
        renderVenueSheet();
      }
      const inSession = !!getActiveMatch() || (typeof getActiveCricket === "function" && !!getActiveCricket()) || !!ui.practice?.active || !!ui.bullUp;
      if (!ui.tv.isTVMode && !inSession) renderDefaultHeader();
    });
    venueState.unsub = () => ref.off("value", fn);

    if (!silent) toast(`Checked into ${venueState.meta.name}!`, "em");
    if (venueState.sheetOpen) renderVenueSheet();
    render();
    return true;
  } catch (err) {
    if (!silent) toast(friendlyAuthError(err), "cr");
    return false;
  }
}

function leaveActiveVenue() {
  stopVenueListener();
  const prevName = venueState.meta?.name || "venue";
  venueState.slug = "";
  venueState.meta = null;
  venueState.players = {};
  venueState.matches = {};
  venueState.tournaments = {};
  venueState.boards = {};
  if (venueState._savedTvBranding) {
    ui.tv.branding = venueState._savedTvBranding;
    venueState._savedTvBranding = null;
    saveUIPrefs();
    broadcastTVState();
  }
  try { localStorage.removeItem(VENUE_STORAGE_KEY); } catch (_) {}
  toast(`Left ${prevName}`, "am");
  if (venueState.sheetOpen) renderVenueSheet();
  render();
}

async function createOrUpdateVenue(isEdit = false) {
  if (!isSignedInAccount()) {
    toast("Sign in to create or edit a venue", "am");
    return;
  }
  const name = (document.getElementById("ven-name")?.value || "").trim();
  const rawSlug = isEdit ? venueState.slug : (document.getElementById("ven-slug")?.value || name);
  const slug = cleanVenueSlug(rawSlug);
  const tagline = (document.getElementById("ven-tagline")?.value || "").trim();
  const accent = (document.getElementById("ven-accent")?.value || "#e0b94d").trim();

  if (!name || slug.length < 3) {
    toast("Enter a venue name and code (min 3 chars)", "am");
    return;
  }
  try {
    const { db } = await ensureFirebaseApp();
    const ref = db.ref(`venues/${slug}/meta`);
    const existing = await ref.once("value");
    const myUid = ui.account.user.uid;
    if (existing.exists() && !isEdit && existing.val().ownerUid !== myUid && !(typeof isAdminAccount === "function" && isAdminAccount())) {
      toast(`Venue code "${slug}" is already taken`, "cr");
      return;
    }
    await ref.set({
      slug,
      name,
      tagline,
      accent,
      ownerUid: existing.exists() ? existing.val().ownerUid : myUid,
      createdAt: existing.exists() ? existing.val().createdAt : Date.now(),
      updatedAt: Date.now()
    });
    toast(isEdit ? "Venue updated!" : `Venue "${name}" created!`, "em");
    await joinVenueBySlug(slug, true);
    renderVenueSheet();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

function venuePlayerKey(info) {
  if (info.linkedUid) return "u_" + info.linkedUid;
  const clean = String(info.name || "guest").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 18);
  const idPart = String(info.id || "").replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase();
  const hostPart = isSignedInAccount() ? ui.account.user.uid.slice(0, 5).toLowerCase() : "loc";
  return `g_${clean || "player"}_${hostPart}_${idPart || "0"}`;
}

async function recordVenueMatchResult(completed) {
  if (!venueState.slug || !venueState.meta) return;
  if (!isSignedInAccount()) return;
  if (!completed || completed.players?.length !== 2 || !completed.winnerId) return;
  const pA = completed.players[0], pB = completed.players[1];
  const infoA = getPlayer(pA.id), infoB = getPlayer(pB.id);
  if (infoA.isBot || infoB.isBot || infoA.isTeam || infoB.isTeam) return;

  const keyA = venuePlayerKey(infoA);
  const keyB = venuePlayerKey(infoB);
  if (keyA === keyB) return;

  try {
    const { db } = await ensureFirebaseApp();
    const base = `venues/${venueState.slug}`;
    const matchRef = db.ref(`${base}/matches/${completed.id}`);
    const mSnap = await matchRef.once("value");
    if (mSnap.exists()) return;

    const [aSnap, bSnap] = await Promise.all([
      db.ref(`${base}/players/${keyA}`).once("value"),
      db.ref(`${base}/players/${keyB}`).once("value")
    ]);
    const recA = aSnap.val() || { rating: ELO_START, peak: ELO_START, matches: 0, wins: 0 };
    const recB = bSnap.val() || { rating: ELO_START, peak: ELO_START, matches: 0, wins: 0 };
    const upd = calculateMatchEloStep(recA.rating || ELO_START, recA.matches || 0, recB.rating || ELO_START, recB.matches || 0, completed);
    if (!upd) return;

    const avA = typeof getResolvedAvatar === "function" ? getResolvedAvatar(infoA) : { dataUrl: "", emoji: "" };
    const avB = typeof getResolvedAvatar === "function" ? getResolvedAvatar(infoB) : { dataUrl: "", emoji: "" };
    const now = Date.now();

    const applyPlayerTx = (key, info, av, delta, won) => db.ref(`${base}/players/${key}`).transaction(cur => {
      const prev = cur || { rating: ELO_START, peak: ELO_START, matches: 0, wins: 0 };
      const nextRating = clampNum((typeof prev.rating === "number" ? prev.rating : ELO_START) + delta, ELO_MIN, ELO_MAX);
      return {
        key,
        uid: info.linkedUid || prev.uid || "",
        handle: info.linkedHandle || prev.handle || "",
        name: info.name || prev.name || "Player",
        color: safeHexColor(info.color || prev.color, "#71e3ed"),
        avatarDataUrl: safeAvatarDataUrl(av.dataUrl || prev.avatarDataUrl || ""),
        avatarEmoji: av.emoji || prev.avatarEmoji || "",
        rating: nextRating,
        peak: Math.max(prev.peak || nextRating, nextRating),
        matches: (prev.matches || 0) + 1,
        wins: (prev.wins || 0) + (won ? 1 : 0),
        lastDelta: delta,
        updatedAt: now
      };
    });

    await matchRef.set({
      id: completed.id,
      p1Key: keyA,
      p1Name: infoA.name || "Player",
      p2Key: keyB,
      p2Name: infoB.name || "Player",
      winnerKey: completed.winnerId === pA.id ? keyA : keyB,
      legsA: pA.legsWon || 0,
      legsB: pB.legsWon || 0,
      startScore: completed.config?.startScore || 501,
      completedAt: completed.completedAt || now
    });
    await Promise.all([
      applyPlayerTx(keyA, infoA, avA, upd.deltaA, completed.winnerId === pA.id),
      applyPlayerTx(keyB, infoB, avB, upd.deltaB, completed.winnerId === pB.id)
    ]);
    toast(`Recorded to ${venueState.meta.name} leaderboard`, "em");
  } catch (err) {
    console.warn("Venue match record failed:", err);
  }
}

function buildVenueShareUrl(slug) {
  try {
    const u = new URL("index.html", window.location.href);
    u.search = "";
    u.searchParams.set("venue", slug);
    return u.toString();
  } catch (_) {
    return `https://www.veight.dev/dartscorer/?venue=${encodeURIComponent(slug)}`;
  }
}

function openVenueSheet() {
  venueState.sheetOpen = true;
  renderVenueSheet();
}

function openVenueCreateForm(isEdit = false) {
  const vm = isEdit ? (venueState.meta || {}) : {};
  openSheet(`
    <div data-venue-sheet="1">
      <div class="sheet-title">
        <span>🍺 ${isEdit ? "Edit Venue" : "Create Pub / Club Venue"}</span>
        <button class="icon-btn" onclick="renderVenueSheet()">${uiIcon("close", 15)}</button>
      </div>
      <form class="card" onsubmit="event.preventDefault(); createOrUpdateVenue(${isEdit ? "true" : "false"});">
        <label class="field-label">Venue / Bar Name</label>
        <input class="input mb-2" id="ven-name" value="${esc(vm.name || "")}" placeholder="e.g. Bull's Eye Riviera Bar" maxlength="40" required>
        ${!isEdit ? `
          <label class="field-label">Venue Code / URL Slug</label>
          <input class="input mb-2" id="ven-slug" value="" placeholder="e.g. bulls-eye-riviera" maxlength="32">
        ` : ""}
        <label class="field-label">Tagline / City</label>
        <input class="input mb-2" id="ven-tagline" value="${esc(vm.tagline || "")}" placeholder="e.g. Brno · Darts &amp; Drinks" maxlength="48">
        <label class="field-label">Brand Accent Color</label>
        <input type="color" class="color-input-native mb-2" id="ven-accent" value="${esc(vm.accent || "#e0b94d")}">
        <button type="submit" class="btn btn-primary btn-block">${isEdit ? "Save Changes" : "Create Venue"}</button>
      </form>
    </div>
  `);
}

function openVenueQRSheet() {
  if (!venueState.slug) return;
  const url = buildVenueShareUrl(venueState.slug);
  const qr = typeof buildQrSvg === "function" ? buildQrSvg(url, 6) : "";
  openSheet(`
    <div data-venue-sheet="1">
      <div class="sheet-title">
        <span>🍺 ${esc(venueState.meta?.name || venueState.slug)}</span>
        <button class="icon-btn" onclick="renderVenueSheet()">${uiIcon("close", 15)}</button>
      </div>
      <div class="card" style="text-align:center;">
        <div style="display:inline-block; background:#fff; padding:12px; border-radius:12px;">${qr}</div>
        <div class="fw-bold text-sm mt-2">Scan to join ${esc(venueState.meta?.name || venueState.slug)}</div>
        <div class="text-xs muted mt-1 mb-2">${esc(url)}</div>
        <button class="btn btn-sm btn-primary btn-block" onclick="navigator.clipboard?.writeText('${esc(url)}').then(()=>toast('Venue link copied','em'))">Copy Venue Link</button>
      </div>
    </div>
  `);
}

function renderVenueSheet() {
  const vm = getActiveVenue();
  const kiosk = isBarKioskLocked();
  if (!vm) {
    openSheet(`
      <div data-venue-sheet="1">
        <div class="sheet-title">
          <span>🍺 Pub / Venue Mode</span>
          <button class="icon-btn" onclick="venueState.sheetOpen=false; closeSheet();">${uiIcon("close", 15)}</button>
        </div>
        ${!kiosk ? `
          <div class="card">
            <div class="card-title"><span>Join a Venue Leaderboard</span></div>
            <div class="text-xs muted mb-2">Check in to a bar or club to track a local venue-only Elo leaderboard, share a venue QR code, and brand your TV Wall.</div>
            <form class="row" style="gap:6px;" onsubmit="event.preventDefault(); joinVenueBySlug(document.getElementById('ven-join-slug').value);">
              <input class="input" id="ven-join-slug" placeholder="Venue code (e.g. bulls-eye-riviera)">
              <button type="submit" class="btn btn-sm btn-primary">Join</button>
            </form>
          </div>
          <div class="card">
            <div class="card-title"><span>Host Your Own Bar / Club</span></div>
            <div class="text-xs muted mb-2">Create a custom-branded venue leaderboard with a dedicated TV Wall and scannable QR code for players.</div>
            ${isSignedInAccount()
              ? `<button class="btn btn-sm btn-primary btn-block" onclick="openVenueCreateForm(false)">+ Create Venue</button>`
              : `<button class="btn btn-sm btn-block" onclick="venueState.sheetOpen=false; openAccountSheet();">Sign In to Create Venue</button>`}
          </div>
          <div class="card">
            <div class="card-title"><span>Shared Tablet Kiosk</span><span class="pill pill-am">PIN Lock</span></div>
            <div class="text-xs muted mb-2">Lock this tablet for bar patrons so settings, accounts, and player deletion stay protected.</div>
            <button class="btn btn-sm btn-amber btn-block" onclick="venueState.sheetOpen=false; openEnableKioskSheet();">🔒 Enable Bar Kiosk Mode</button>
          </div>
        ` : `
          <div class="card text-xs muted" style="text-align:center;">
            Tablet is locked in Bar Kiosk Mode.
            <button class="btn btn-sm btn-primary btn-block mt-2" onclick="venueState.sheetOpen=false; openUnlockKioskSheet();">🔒 Staff Unlock</button>
          </div>
        `}
      </div>
    `);
    return;
  }

  const accent = vm.accent || "#e0b94d";
  const isOwner = !kiosk && isSignedInAccount() && (vm.ownerUid === ui.account.user.uid || (typeof isAdminAccount === "function" && isAdminAccount()));
  const leaderboard = Object.values(venueState.players || {})
    .filter(p => p && p.name)
    .sort((a, b) => (b.rating || 1000) - (a.rating || 1000) || (b.wins || 0) - (a.wins || 0));
  const recent = Object.values(venueState.matches || {})
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0))
    .slice(0, 8);

  openSheet(`
    <div data-venue-sheet="1">
      <div class="sheet-title">
        <span>🍺 Venue Mode</span>
        <div class="row" style="gap:5px;">
          ${isOwner ? `<button class="btn btn-xs btn-ghost" onclick="openVenueCreateForm(true)">Edit</button>` : ""}
          <button class="icon-btn" onclick="venueState.sheetOpen=false; closeSheet();">${uiIcon("close", 15)}</button>
        </div>
      </div>

      <div class="prof-banner" style="background:linear-gradient(135deg, ${esc(accent)}30 0%, #111620 68%, #0b0e14 100%); border-color:${esc(accent)}66;">
        <div class="row-between">
          <div>
            <span class="pill pill-am" style="margin-bottom:4px;">ACTIVE VENUE</span>
            <div class="prof-name">${esc(vm.name)}</div>
            ${vm.tagline ? `<div class="text-xs muted mt-1">${esc(vm.tagline)}</div>` : ""}
            <div class="text-xs muted num mt-1">Code: <strong>${esc(vm.slug)}</strong></div>
          </div>
        </div>
        <div class="grid-2 mt-2">
          <button class="btn btn-xs btn-primary" onclick="openVenueQRSheet()">QR &amp; Share</button>
          <button class="btn btn-xs btn-amber" onclick="openTVWallWindow()">📺 Venue TV Wall</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>Venue Elo Leaderboard</span><span class="pill num">${leaderboard.length} players</span></div>
        ${leaderboard.length ? leaderboard.map((p, idx) => {
          const tier = getEloTier(p.rating || ELO_START, false);
          return `
            <div class="order-item" style="${p.uid ? "cursor:pointer;" : ""}" ${p.uid ? `onclick="venueState.sheetOpen=false; openPublicProfile('${p.uid}')"` : ""}>
              <div class="row" style="min-width:0;">
                <span class="pill num" style="padding:2px 6px;">#${idx + 1}</span>
                ${typeof renderAvatarDot === "function" ? renderAvatarDot(p, 24) : `<span class="dot" style="background:${p.color || "#71e3ed"};"></span>`}
                <div style="min-width:0;">
                  <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.name)}</div>
                  <div class="text-xs muted num">${p.matches || 0} matches · ${p.wins || 0} wins</div>
                </div>
              </div>
              <div class="row num" style="gap:6px; flex-shrink:0;">
                ${formatEloDeltaBadge(p.lastDelta)}
                <span class="fw-black" style="font-size:16px; font-family:var(--font-display); color:${tier.color};">${p.rating || ELO_START}</span>
              </div>
            </div>
          `;
        }).join("") : `<div class="text-xs muted">Play any 1v1 X01 match while checked in to populate this venue's leaderboard.</div>`}
      </div>

      ${Object.keys(venueState.tournaments || {}).length ? `
        <div class="card">
          <div class="card-title"><span>🏆 Live Venue Tournaments</span><span class="pill num">${Object.keys(venueState.tournaments).length}</span></div>
          ${Object.values(venueState.tournaments).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4).map(vt => {
            const doneCount = (vt.fixturesSummary || []).filter(f => f.status === "done").length;
            const totalCount = (vt.fixturesSummary || []).length;
            return `
              <div class="order-item" style="cursor:pointer;" onclick="openVenueTournamentViewer('${esc(vt.id)}')">
                <div>
                  <div class="fw-bold text-sm">${esc(vt.name || "Tournament")}</div>
                  <div class="text-xs muted num">${esc(vt.typeLabel || "")} · ${doneCount}/${totalCount} matches${vt.championName ? ` · 🏆 ${esc(vt.championName)}` : ""}</div>
                </div>
                <span class="pill pill-em">View →</span>
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}

      ${recent.length ? `
        <div class="card">
          <div class="card-title"><span>Recent Venue Matches</span></div>
          ${recent.map(m => `
            <div class="order-item" style="padding:7px 10px;">
              <div class="text-sm"><strong>${esc(m.p1Name)}</strong> <span class="muted">vs</span> <strong>${esc(m.p2Name)}</strong></div>
              <div class="text-xs num"><span class="pill">${m.legsA}–${m.legsB}</span> <span class="muted">${m.startScore}</span></div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${!kiosk ? `
        <div class="grid-2 mt-1">
          <button class="btn btn-xs btn-amber" onclick="venueState.sheetOpen=false; openEnableKioskSheet();">🔒 Lock Bar Kiosk</button>
          <button class="btn btn-xs btn-danger" onclick="leaveActiveVenue()">Leave Venue Mode</button>
        </div>
      ` : `
        <button class="btn btn-xs btn-ghost btn-block mt-1" onclick="venueState.sheetOpen=false; openUnlockKioskSheet();">🔒 Staff Unlock Kiosk</button>
      `}
    </div>
  `);
}

/* ============================================================================
   CLOUD-SYNCED MULTI-BOARD VENUE TOURNAMENT DIRECTOR
   ============================================================================ */
async function publishTournamentToVenue(tourneyId, silent = false) {
  if (!venueState.slug || !venueState.meta) {
    if (!silent) toast("Check into a Venue first to sync tournaments", "am");
    return;
  }
  if (!isSignedInAccount()) {
    if (!silent) toast("Sign in to publish venue tournaments", "am");
    return;
  }
  const t = (state.tournaments || []).find(x => x.id === tourneyId);
  if (!t) return;
  try {
    const { db } = await ensureFirebaseApp();
    const allFx = t.type === "roundRobin"
      ? (t.fixtures || [])
      : [...(t.bracket?.wb || []).flat(), ...(t.bracket?.lb || []).flat(), ...(t.bracket?.gf || []).flat()];
    const champ = typeof getTournamentChampion === "function" ? getTournamentChampion(t) : null;
    const payload = {
      id: t.id,
      name: t.name,
      type: t.type,
      typeLabel: t.type === "roundRobin" ? "Round-Robin" : t.type === "singleElim" ? "Single Elim" : "Double Elim",
      startScore: t.config?.startScore || 501,
      championName: champ ? getPlayer(champ.winnerId).name : "",
      updatedAt: Date.now(),
      fixturesSummary: allFx.filter(f => f && f.status !== "standby").map(fx => ({
        id: fx.id,
        label: fx.label || "",
        status: fx.status,
        p1Name: fx.p1 && fx.p1 !== "BYE" ? getPlayer(fx.p1).name : (fx.p1 === "BYE" ? "BYE" : "TBD"),
        p2Name: fx.p2 && fx.p2 !== "BYE" ? getPlayer(fx.p2).name : (fx.p2 === "BYE" ? "BYE" : "TBD"),
        p1Legs: fx.p1Legs || 0,
        p2Legs: fx.p2Legs || 0,
        winnerName: fx.winnerId ? getPlayer(fx.winnerId).name : ""
      }))
    };
    await db.ref(`venues/${venueState.slug}/tournaments/${t.id}`).set(payload);
    if (!silent) toast(`Synced "${t.name}" to ${venueState.meta.name}`, "em");
  } catch (err) {
    if (!silent) toast(friendlyAuthError(err), "cr");
  }
}

function openVenueTournamentViewer(tourneyId) {
  const vt = venueState.tournaments?.[tourneyId];
  if (!vt) return;
  const boards = Object.values(venueState.boards || {}).filter(b => b && b.tourneyId === tourneyId);
  openSheet(`
    <div data-venue-sheet="1">
      <div class="sheet-title">
        <span>🏆 ${esc(vt.name)}</span>
        <button class="icon-btn" onclick="renderVenueSheet()">${uiIcon("close", 15)}</button>
      </div>
      ${vt.championName ? `<div class="card" style="text-align:center; border-color:var(--amber-bd);"><div class="fw-black" style="color:var(--amber-text);">🏆 Champion: ${esc(vt.championName)}</div></div>` : ""}
      ${boards.length ? `
        <div class="card">
          <div class="card-title"><span>📺 Active Board Assignments</span></div>
          ${boards.map(b => `
            <div class="order-item">
              <div><strong>Board ${b.boardNum}</strong> · ${esc(b.p1Name)} vs ${esc(b.p2Name)}</div>
              <span class="pill pill-em num">${esc(b.roomCode)}</span>
            </div>
          `).join("")}
        </div>
      ` : ""}
      <div class="card">
        <div class="card-title"><span>Fixtures</span><span class="pill num">${(vt.fixturesSummary || []).length}</span></div>
        ${(vt.fixturesSummary || []).map(fx => `
          <div class="order-item">
            <div>
              <div class="text-xs muted">${esc(fx.label || "Match")}</div>
              <div class="fw-bold text-sm">${esc(fx.p1Name)} vs ${esc(fx.p2Name)}</div>
            </div>
            <span class="pill ${fx.status === "done" ? "pill-em" : ""} num">${fx.status === "done" ? `${fx.p1Legs}–${fx.p2Legs}` : "Pending"}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `);
}

function openDispatchBoardSheet(tourneyId, fixtureId) {
  if (!venueState.slug || !venueState.meta) {
    toast("Check into a Venue first to dispatch to TV Wall boards", "am");
    return;
  }
  const t = (state.tournaments || []).find(x => x.id === tourneyId);
  const fx = t && typeof findTourneyFixture === "function" ? findTourneyFixture(t, fixtureId) : null;
  if (!t || !fx) return;
  const p1 = getPlayer(fx.p1), p2 = getPlayer(fx.p2);
  openSheet(`
    <div class="sheet-title">
      <span>📺 Dispatch to TV Wall Board</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="card">
      <div class="fw-bold text-sm mb-1">${esc(p1.name)} vs ${esc(p2.name)}</div>
      <div class="text-xs muted mb-2">Pick a board on <strong>${esc(venueState.meta.name)}</strong>'s Multi-Board TV Wall. This starts a live TV room, assigns the board automatically, and launches the match.</div>
      <div class="grid-2">
        ${[1, 2, 3, 4].map(n => {
          const cur = venueState.boards?.[String(n)];
          return `<button class="btn btn-sm ${cur ? "btn-amber" : "btn-primary"}" onclick="dispatchFixtureToVenueBoard('${t.id}','${fx.id}',${n})">Board ${n}${cur ? ` (${esc(cur.roomCode)})` : ""}</button>`;
        }).join("")}
      </div>
    </div>
  `);
}

async function dispatchFixtureToVenueBoard(tourneyId, fixtureId, boardNum) {
  if (!venueState.slug || !isSignedInAccount()) {
    toast("Sign in & check into a Venue first", "am");
    return;
  }
  const t = (state.tournaments || []).find(x => x.id === tourneyId);
  const fx = t && typeof findTourneyFixture === "function" ? findTourneyFixture(t, fixtureId) : null;
  if (!t || !fx) return;
  closeSheet();

  // Ensure phone is hosting a live TV room
  if (!(ui.tv?.wireless?.role === "phone" && ui.tv.wireless.roomCode)) {
    startPhoneTVHost(null, { silent: true });
  }
  const code = ui.tv?.wireless?.roomCode || "";
  if (code) {
    try {
      const { db } = await ensureFirebaseApp();
      await db.ref(`venues/${venueState.slug}/boards/${boardNum}`).set({
        boardNum,
        roomCode: code,
        tourneyId: t.id,
        tourneyName: t.name,
        fixtureId: fx.id,
        label: fx.label || "Tourney",
        p1Name: getPlayer(fx.p1).name,
        p2Name: getPlayer(fx.p2).name,
        updatedAt: Date.now()
      });
      publishTournamentToVenue(t.id, true);
      toast(`Dispatched to Board ${boardNum} (Room ${code})`, "em");
    } catch (err) {
      toast(friendlyAuthError(err), "cr");
    }
  }
  launchTourneyFixture(t.id, fx.id, false);
}
