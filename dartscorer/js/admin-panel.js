"use strict";

/* ============================================================================
   ADMIN PANEL (STRICTLY LOCKED TO @veight IN UI + FIREBASE RULES)
   - Live Database Overview & Global DB JSON Snapshot
   - User Directory, Special Badge Granter & Handle Moderation
   - Live Elo Tuning / Event Multiplier & Season Reset / Archive
   - Active Room Monitor (Online 1v1 Matches & TV Broadcast Rooms)
   ============================================================================ */

const adminState = {
  tab: "overview", // overview | users | elo | rooms
  loading: false,
  search: "",
  data: {
    publicProfiles: {},
    globalElo: {},
    globalEloMatches: {},
    handles: {},
    onlineMatches: {},
    rooms: {},
    seasons: {},
    eloConfig: {}
  }
};

const ADMIN_SPECIAL_BADGES = [
  { icon: "👑", label: "Founder" },
  { icon: "🛠️", label: "Dev" },
  { icon: "🏆", label: "Season Champ" },
  { icon: "⭐", label: "VIP" },
  { icon: "🎯", label: "Verified Pro" },
  { icon: "🔥", label: "MVP" }
];

async function loadAdminSnapshot(silent = false) {
  if (!isAdminAccount()) return;
  adminState.loading = true;
  if (!silent) renderAdminPanel();
  try {
    const { db } = await ensureFirebaseApp();
    const [pSnap, eSnap, mSnap, hSnap, oSnap, rSnap, sSnap, cSnap] = await Promise.all([
      db.ref("publicProfiles").once("value"),
      db.ref("globalElo").once("value"),
      db.ref("globalEloMatches").once("value"),
      db.ref("handles").once("value"),
      db.ref("onlineMatches").once("value"),
      db.ref("rooms").once("value"),
      db.ref("seasons").once("value"),
      db.ref("siteConfig/eloConfig").once("value")
    ]);
    adminState.data = {
      publicProfiles: pSnap.val() || {},
      globalElo: eSnap.val() || {},
      globalEloMatches: mSnap.val() || {},
      handles: hSnap.val() || {},
      onlineMatches: oSnap.val() || {},
      rooms: rSnap.val() || {},
      seasons: sSnap.val() || {},
      eloConfig: cSnap.val() || {}
    };
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  } finally {
    adminState.loading = false;
    renderAdminPanel();
  }
}

function openAdminPanel(tab = null) {
  if (!isAdminAccount()) {
    toast("Admin access is restricted to @veight", "cr");
    return;
  }
  if (tab) adminState.tab = tab;
  loadAdminSnapshot(false);
}

function exportGlobalDbSnapshot() {
  if (!isAdminAccount()) return;
  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: "@veight",
    ...adminState.data
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `veight-darts-global-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Global DB snapshot exported", "em");
}

/* --- LIVE ELO TUNING --- */
async function adminSaveEloConfig() {
  if (!isAdminAccount()) return;
  const eventMultiplier = clampNum(parseFloat(document.getElementById("adm-evt-mult")?.value) || 1.0, 0.5, 3.0);
  const eventLabel = (document.getElementById("adm-evt-label")?.value || "").trim().slice(0, 32);
  const provisionalMatches = Math.max(1, Math.min(15, parseInt(document.getElementById("adm-prov")?.value, 10) || 5));
  const straightOutMult = clampNum(parseFloat(document.getElementById("adm-so-mult")?.value) || 0.75, 0.4, 1.2);
  const masterOutMult = clampNum(parseFloat(document.getElementById("adm-mo-mult")?.value) || 0.95, 0.5, 1.2);
  const doubleInMult = clampNum(parseFloat(document.getElementById("adm-di-mult")?.value) || 1.08, 0.8, 1.5);
  const maxLenMult = clampNum(parseFloat(document.getElementById("adm-len-cap")?.value) || 2.0, 1.2, 3.0);

  try {
    const { db } = await ensureFirebaseApp();
    const cfg = {
      eventMultiplier,
      eventLabel,
      provisionalMatches,
      straightOutMult,
      masterOutMult,
      doubleInMult,
      maxLenMult,
      updatedAt: Date.now()
    };
    await db.ref("siteConfig/eloConfig").set(cfg);
    adminState.data.eloConfig = cfg;
    ui.account.eloConfig = cfg;
    toast("Live Elo config saved", "em");
    renderAdminPanel();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

/* --- SEASON ARCHIVE & RESET --- */
function adminConfirmSeasonReset() {
  if (!isAdminAccount()) return;
  const name = (document.getElementById("adm-season-name")?.value || "").trim() || `Season ${Object.keys(adminState.data.seasons || {}).length + 1}`;
  const mode = document.getElementById("adm-season-mode")?.value || "soft";
  const awardChamp = !!document.getElementById("adm-season-champ")?.checked;
  openConfirm({
    title: `Archive "${name}" & Reset?`,
    message: `Snapshots the current Global Leaderboard into seasons/, ${awardChamp ? "awards 🏆 to #1, " : ""}${mode === "soft" ? "soft-resets ratings (35% carry toward 1000)" : "hard-resets all ratings to 1000"}, and clears globalEloMatches for a fresh season.`,
    confirmText: "Archive & Reset",
    danger: true,
    onConfirm: () => adminExecuteSeasonReset(name, mode, awardChamp)
  });
}

async function adminExecuteSeasonReset(seasonName, mode, awardChamp) {
  if (!isAdminAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    // Always fetch fresh snapshots right before archiving & resetting
    const [eloSnap, mSnap] = await Promise.all([
      db.ref("globalElo").once("value"),
      db.ref("globalEloMatches").once("value")
    ]);
    const curElo = eloSnap.val() || {};
    const curMatches = mSnap.val() || {};
    const provTarget = getProvisionalTarget();
    const standings = Object.values(curElo)
      .filter(r => r && r.uid)
      .sort((a, b) => {
        const ra = (a.matches || 0) >= provTarget ? 1 : 0;
        const rb = (b.matches || 0) >= provTarget ? 1 : 0;
        if (ra !== rb) return rb - ra;
        return (b.rating || 1000) - (a.rating || 1000) || (b.matches || 0) - (a.matches || 0);
      })
      .map((r, i) => ({
        rank: i + 1,
        uid: r.uid,
        handle: r.handle || "",
        name: r.name || "Player",
        color: r.color || "#71e3ed",
        rating: r.rating || ELO_START,
        peak: r.peak || r.rating || ELO_START,
        matches: r.matches || 0,
        wins: r.wins || 0,
        tierName: getEloTier(r.rating || ELO_START, (r.matches || 0) < provTarget).name
      }));

    const seasonId = "s_" + Date.now();
    await db.ref(`seasons/${seasonId}`).set({
      id: seasonId,
      name: seasonName,
      endedAt: Date.now(),
      matchCount: Object.keys(curMatches).length,
      standings
    });

    const champUid = awardChamp && standings.find(s => s.matches >= provTarget)?.uid;
    const updates = {};
    Object.values(curElo).forEach(r => {
      if (!r || !r.uid) return;
      const oldRating = typeof r.rating === "number" ? r.rating : ELO_START;
      const newRating = mode === "soft"
        ? clampNum(Math.round(ELO_START + (oldRating - ELO_START) * 0.35), ELO_MIN, ELO_MAX)
        : ELO_START;
      const spBadges = Array.isArray(r.specialBadges) ? [...r.specialBadges] : [];
      if (champUid && r.uid === champUid && !spBadges.includes("🏆")) spBadges.push("🏆");
      updates[`globalElo/${r.uid}`] = {
        ...r,
        rating: newRating,
        peak: newRating,
        matches: 0,
        wins: 0,
        lastDelta: 0,
        lastMatchId: "",
        history: [],
        specialBadges: spBadges,
        updatedAt: Date.now()
      };
    });
    updates["globalEloMatches"] = null;
    await db.ref().update(updates);
    toast(`${seasonName} archived & Global Elo reset!`, "em");
    await loadAdminSnapshot(true);
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

/* --- SPECIAL BADGE GRANTER --- */
function openAdminBadgeEditor(targetUid) {
  if (!isAdminAccount()) return;
  const g = adminState.data.globalElo[targetUid] || {};
  const p = adminState.data.publicProfiles[targetUid] || {};
  const cur = Array.isArray(g.specialBadges) ? g.specialBadges : [];
  const name = p.name || g.name || "Player";
  const handle = p.handle || g.handle || "";

  openSheet(`
    <div class="sheet-title">
      <span>Badges · ${esc(name)} ${handle ? `(@${esc(handle)})` : ""}</span>
      <button class="icon-btn" onclick="renderAdminPanel()">${uiIcon("close", 15)}</button>
    </div>
    <div class="card">
      <div class="card-title"><span>Special Badges</span><span class="pill pill-em">${cur.length} active</span></div>
      <div class="chip-wrap mb-2">
        ${ADMIN_SPECIAL_BADGES.map(b => {
          const on = cur.includes(b.icon);
          return `<button class="player-chip ${on ? "selected" : ""}" onclick="adminToggleSpecialBadge('${targetUid}', '${b.icon}')">${b.icon} ${esc(b.label)}</button>`;
        }).join("")}
      </div>
      <form class="row" style="gap:6px;" onsubmit="event.preventDefault(); adminToggleSpecialBadge('${targetUid}', document.getElementById('adm-custom-badge').value);">
        <input class="input" id="adm-custom-badge" placeholder="Custom emoji (e.g. 💎)" maxlength="6">
        <button type="submit" class="btn btn-sm btn-primary">Add</button>
      </form>
    </div>
    <button class="btn btn-sm btn-ghost btn-block" onclick="renderAdminPanel()">← Back to Admin Panel</button>
  `);
}

async function adminToggleSpecialBadge(targetUid, rawIcon) {
  if (!isAdminAccount()) return;
  const icon = String(rawIcon || "").trim();
  if (!icon) return;
  try {
    const { db } = await ensureFirebaseApp();
    const g = adminState.data.globalElo[targetUid] || {};
    const p = adminState.data.publicProfiles[targetUid] || {};
    const list = Array.isArray(g.specialBadges) ? [...g.specialBadges] : [];
    const idx = list.indexOf(icon);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(icon);

    if (g.uid) {
      await db.ref(`globalElo/${targetUid}/specialBadges`).set(list);
    } else {
      await db.ref(`globalElo/${targetUid}`).set({
        uid: targetUid,
        handle: p.handle || "",
        name: p.name || "Player",
        color: p.color || "#71e3ed",
        flag: p.flag || "",
        rating: ELO_START,
        peak: ELO_START,
        matches: 0,
        wins: 0,
        lastDelta: 0,
        lastMatchId: "",
        history: [],
        badges: [],
        specialBadges: list,
        updatedAt: Date.now()
      });
    }
    if (!adminState.data.globalElo[targetUid]) adminState.data.globalElo[targetUid] = { uid: targetUid, ...p };
    adminState.data.globalElo[targetUid].specialBadges = list;
    toast(idx >= 0 ? `Removed ${icon}` : `Granted ${icon}`, "em");
    openAdminBadgeEditor(targetUid);
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

/* --- HANDLE MODERATION --- */
function openAdminHandleEditor(targetUid) {
  if (!isAdminAccount()) return;
  const p = adminState.data.publicProfiles[targetUid] || {};
  const g = adminState.data.globalElo[targetUid] || {};
  const curHandle = p.handle || g.handle || "";
  openSheet(`
    <div class="sheet-title">
      <span>Moderate Handle · ${esc(p.name || g.name || "Player")}</span>
      <button class="icon-btn" onclick="renderAdminPanel()">${uiIcon("close", 15)}</button>
    </div>
    <form class="card" onsubmit="event.preventDefault(); adminUpdateUserHandle('${targetUid}', document.getElementById('adm-new-handle').value);">
      <label class="field-label">Current Handle: ${curHandle ? "@" + esc(curHandle) : "None"}</label>
      <input class="input mb-2" id="adm-new-handle" value="${esc(curHandle)}" placeholder="new_handle (leave blank to release)" maxlength="20">
      <div class="grid-2">
        <button type="submit" class="btn btn-sm btn-primary">Save Handle</button>
        <button type="button" class="btn btn-sm btn-danger" onclick="adminUpdateUserHandle('${targetUid}', '')">Release Handle</button>
      </div>
    </form>
    <button class="btn btn-sm btn-ghost btn-block" onclick="renderAdminPanel()">← Back to Admin Panel</button>
  `);
}

async function adminUpdateUserHandle(targetUid, rawNew) {
  if (!isAdminAccount()) return;
  const newHandle = cleanHandle(rawNew);
  if (rawNew.trim() && newHandle.length < 3) { toast("Handle must be 3–20 chars", "am"); return; }
  try {
    const { db } = await ensureFirebaseApp();
    const p = adminState.data.publicProfiles[targetUid] || {};
    const g = adminState.data.globalElo[targetUid] || {};
    const oldHandle = cleanHandle(p.handle || g.handle || "");
    if (oldHandle === "veight" && newHandle !== "veight") {
      toast("Cannot release or rename the primary @veight admin handle", "cr");
      return;
    }

    if (newHandle && newHandle !== oldHandle) {
      const existing = await db.ref(`handles/${newHandle}`).once("value");
      if (existing.exists() && existing.val() !== targetUid) {
        toast(`@${newHandle} is already taken`, "cr");
        return;
      }
    }

    const updates = {};
    if (oldHandle && oldHandle !== newHandle) updates[`handles/${oldHandle}`] = null;
    if (newHandle) updates[`handles/${newHandle}`] = targetUid;
    if (p.uid) updates[`publicProfiles/${targetUid}/handle`] = newHandle;
    if (g.uid) updates[`globalElo/${targetUid}/handle`] = newHandle;
    await db.ref().update(updates);

    toast(newHandle ? `Updated handle to @${newHandle}` : `Released @${oldHandle}`, "em");
    await loadAdminSnapshot(true);
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

/* --- ACTIVE ROOM MONITOR --- */
async function adminForceCloseRoom(path, code) {
  if (!isAdminAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    await db.ref(`${path}/${code}`).remove();
    if (path === "onlineMatches") delete adminState.data.onlineMatches[code];
    else delete adminState.data.rooms[code];
    toast(`Closed ${path === "onlineMatches" ? "Online" : "TV"} room ${code}`, "am");
    renderAdminPanel();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function adminClearStaleRooms() {
  if (!isAdminAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    const cutoff = Date.now() - 6 * 3600000; // older than 6 hours
    const updates = {};
    let count = 0;
    Object.entries(adminState.data.onlineMatches || {}).forEach(([code, r]) => {
      if (!r || r.status === "finished" || (r.updatedAt || r.createdAt || 0) < cutoff) {
        updates[`onlineMatches/${code}`] = null;
        count++;
      }
    });
    Object.entries(adminState.data.rooms || {}).forEach(([code, r]) => {
      const screens = r && r.screens ? Object.keys(r.screens).length : 0;
      let stateTs = 0;
      try { stateTs = r && r.state ? (JSON.parse(r.state).ts || 0) : 0; } catch (_) {}
      if (screens === 0 && (!stateTs || stateTs < cutoff)) {
        updates[`rooms/${code}`] = null;
        count++;
      }
    });
    if (!count) { toast("No stale or finished rooms found", "am"); return; }
    await db.ref().update(updates);
    toast(`Cleared ${count} stale room${count === 1 ? "" : "s"}`, "em");
    await loadAdminSnapshot(true);
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

function renderAdminUsersRowsHTML() {
  const d = adminState.data;
  const userUids = Array.from(new Set([
    ...Object.keys(d.publicProfiles || {}),
    ...Object.keys(d.globalElo || {})
  ]));
  const q = (adminState.search || "").trim().toLowerCase();
  const rows = userUids.map(uid => {
    const p = d.publicProfiles[uid] || {};
    const g = d.globalElo[uid] || {};
    return {
      uid,
      name: p.name || g.name || "Player",
      handle: p.handle || g.handle || "",
      color: p.color || g.color || "#71e3ed",
      rating: typeof g.rating === "number" ? g.rating : ELO_START,
      matches: g.matches || 0,
      specialBadges: Array.isArray(g.specialBadges) ? g.specialBadges : []
    };
  }).filter(u => !q || u.name.toLowerCase().includes(q) || u.handle.toLowerCase().includes(q))
    .sort((a, b) => b.rating - a.rating || b.matches - a.matches);

  return rows.length ? rows.map(u => `
    <div class="order-item" style="border-left:3px solid ${safeHexColor(u.color, "#71e3ed")};">
      <div style="min-width:0; flex:1;">
        <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          ${esc(u.name)} ${u.handle ? `<span class="muted">@${esc(u.handle)}</span>` : ""} ${u.specialBadges.map(b => esc(b)).join("")}
        </div>
        <div class="text-xs muted num">Elo ${u.rating} · ${u.matches} rated</div>
      </div>
      <div class="row" style="gap:4px; flex-shrink:0;">
        <button class="btn btn-xs btn-ghost" data-uid="${esc(u.uid)}" onclick="openAdminBadgeEditor(this.dataset.uid)">Badges</button>
        <button class="btn btn-xs btn-ghost" data-uid="${esc(u.uid)}" onclick="openAdminHandleEditor(this.dataset.uid)">@</button>
      </div>
    </div>
  `).join("") : `<div class="card text-xs muted">No matching users.</div>`;
}

function updateAdminUsersList() {
  const el = document.getElementById("adm-users-list");
  if (el) el.innerHTML = renderAdminUsersRowsHTML();
}

/* --- ADMIN PANEL RENDERER --- */
function renderAdminPanel() {
  if (!isAdminAccount()) return;
  const d = adminState.data;
  const t = adminState.tab;

  const userUids = Array.from(new Set([
    ...Object.keys(d.publicProfiles || {}),
    ...Object.keys(d.globalElo || {})
  ]));
  const matchCount = Object.keys(d.globalEloMatches || {}).length;
  const onlineList = Object.entries(d.onlineMatches || {});
  const tvList = Object.entries(d.rooms || {});
  const seasonsList = Object.values(d.seasons || {}).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));

  const tabsHTML = `
    <div class="seg mb-2">
      <button class="seg-btn ${t === "overview" ? "active-em" : ""}" onclick="adminState.tab='overview'; renderAdminPanel();">Overview</button>
      <button class="seg-btn ${t === "users" ? "active-em" : ""}" onclick="adminState.tab='users'; renderAdminPanel();">Users (${userUids.length})</button>
      <button class="seg-btn ${t === "elo" ? "active-em" : ""}" onclick="adminState.tab='elo'; renderAdminPanel();">Elo</button>
      <button class="seg-btn ${t === "rooms" ? "active-em" : ""}" onclick="adminState.tab='rooms'; renderAdminPanel();">Rooms (${onlineList.length + tvList.length})</button>
    </div>
  `;

  let bodyHTML = "";
  if (adminState.loading) {
    bodyHTML = `<div class="card text-xs muted" style="text-align:center; padding:24px;">Loading live Firebase data…</div>`;
  } else if (t === "overview") {
    bodyHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-lbl">Official Users</div><div class="kpi-val num" style="color:var(--accent);">${userUids.length}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Global Matches</div><div class="kpi-val num">${matchCount}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Online Rooms</div><div class="kpi-val num" style="color:var(--violet);">${onlineList.length}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">TV Rooms</div><div class="kpi-val num" style="color:var(--amber-text);">${tvList.length}</div></div>
      </div>
      <div class="card">
        <div class="card-title"><span>Admin Preferences</span><span class="pill pill-sky">@veight</span></div>
        <div class="toggle-row" style="padding-top:2px;">
          <div>
            <div class="fw-bold text-sm">Reveal Unranked Placement Elo</div>
            <div class="text-xs muted">Show hidden placement ratings &amp; deltas for players with &lt;5 matches</div>
          </div>
          <div class="switch ${ui.account?.showUnrankedElo ? "on" : ""}" onclick="toggleAdminShowUnrankedElo()"></div>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>Database Snapshot &amp; Tools</span><span class="pill pill-em">${seasonsList.length} season${seasonsList.length === 1 ? "" : "s"}</span></div>
        <div class="text-xs muted mb-2">Export all Global Elo ratings, matches, public profiles, handles, seasons, and live config as JSON.</div>
        <div class="grid-2">
          <button class="btn btn-sm btn-primary" onclick="exportGlobalDbSnapshot()">${uiIcon("download", 13)} Export JSON</button>
          <button class="btn btn-sm" onclick="loadAdminSnapshot(false)">${uiIcon("rotateCcw", 13)} Refresh</button>
        </div>
      </div>
    `;
  } else if (t === "users") {
    bodyHTML = `
      <input class="input mb-2" id="adm-user-search" placeholder="Filter by name or @handle…" value="${esc(adminState.search)}" oninput="adminState.search=this.value; updateAdminUsersList();">
      <div id="adm-users-list">${renderAdminUsersRowsHTML()}</div>
    `;
  } else if (t === "elo") {
    const c = d.eloConfig || {};
    bodyHTML = `
      <div class="card">
        <div class="card-title"><span>Live Elo Tuning &amp; Event Multiplier</span><span class="pill pill-am">${Number(c.eventMultiplier || 1).toFixed(2)}×</span></div>
        <div class="grid-2 mb-2">
          <div>
            <label class="field-label">Event Multiplier</label>
            <select class="select" id="adm-evt-mult">
              ${[1, 1.25, 1.5, 2].map(v => `<option value="${v}" ${Number(c.eventMultiplier || 1) === v ? "selected" : ""}>${v}×${v === 1 ? " (Normal)" : ""}</option>`).join("")}
            </select>
          </div>
          <div>
            <label class="field-label">Event Label</label>
            <input class="input" id="adm-evt-label" value="${esc(c.eventLabel || "")}" placeholder="e.g. Double Elo Weekend" maxlength="32">
          </div>
        </div>
        <div class="grid-2 mb-2">
          <div>
            <label class="field-label">Placement Games</label>
            <input class="input num" id="adm-prov" type="number" min="1" max="15" value="${Number(c.provisionalMatches || 5)}">
          </div>
          <div>
            <label class="field-label">Max Leg Mult</label>
            <input class="input num" id="adm-len-cap" type="number" step="0.1" min="1.2" max="3.0" value="${Number(c.maxLenMult || 2.0)}">
          </div>
        </div>
        <div class="grid-3 mb-2">
          <div>
            <label class="field-label">Single Out</label>
            <input class="input num" id="adm-so-mult" type="number" step="0.05" value="${Number(c.straightOutMult || 0.75)}">
          </div>
          <div>
            <label class="field-label">Master Out</label>
            <input class="input num" id="adm-mo-mult" type="number" step="0.05" value="${Number(c.masterOutMult || 0.95)}">
          </div>
          <div>
            <label class="field-label">Double In</label>
            <input class="input num" id="adm-di-mult" type="number" step="0.02" value="${Number(c.doubleInMult || 1.08)}">
          </div>
        </div>
        <button class="btn btn-sm btn-primary btn-block" onclick="adminSaveEloConfig()">Save Live Elo Config</button>
      </div>

      <div class="card">
        <div class="card-title"><span>Season Archive &amp; Reset</span><span class="pill pill-cr">Caution</span></div>
        <div class="grid-2 mb-2">
          <div>
            <label class="field-label">Season Name</label>
            <input class="input" id="adm-season-name" value="Season ${seasonsList.length + 1}" maxlength="28">
          </div>
          <div>
            <label class="field-label">Reset Type</label>
            <select class="select" id="adm-season-mode">
              <option value="soft">Soft Reset (35% carry)</option>
              <option value="hard">Hard Reset (1000)</option>
            </select>
          </div>
        </div>
        <label class="row text-xs muted mb-2" style="cursor:pointer;">
          <input type="checkbox" id="adm-season-champ" checked style="accent-color:var(--accent);">
          <span>Award 🏆 special badge to #1 ranked player</span>
        </label>
        <button class="btn btn-sm btn-danger btn-block" onclick="adminConfirmSeasonReset()">Archive Season &amp; Reset Ladder</button>
      </div>

      ${seasonsList.length ? `
        <div class="card">
          <div class="card-title"><span>Archived Seasons (${seasonsList.length})</span></div>
          ${seasonsList.map(s => {
            const top = (s.standings || [])[0];
            return `
              <div class="order-item">
                <div>
                  <div class="fw-bold text-sm">${esc(s.name)}</div>
                  <div class="text-xs muted num">${new Date(s.endedAt).toLocaleDateString()} · ${s.matchCount || 0} matches${top ? ` · 🏆 ${esc(top.name)} (${top.rating})` : ""}</div>
                </div>
                <span class="pill num">${(s.standings || []).length} players</span>
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}
    `;
  } else if (t === "rooms") {
    bodyHTML = `
      <div class="row-between mb-2">
        <span class="text-xs muted">Live Firebase rooms</span>
        <button class="btn btn-xs btn-danger" onclick="adminClearStaleRooms()">Clear Stale / Finished</button>
      </div>
      <div class="card">
        <div class="card-title"><span>Online 1v1 Matches (${onlineList.length})</span></div>
        ${onlineList.length ? onlineList.map(([code, r]) => `
          <div class="order-item">
            <div style="min-width:0; flex:1;">
              <div class="fw-bold text-sm num">${esc(code)} <span class="pill ${r.status === "playing" ? "pill-em" : r.status === "waiting" ? "pill-am" : ""}">${esc(r.status || "?")}</span></div>
              <div class="text-xs muted">${esc(r.host?.name || "Host")} vs ${esc(r.guest?.name || "Waiting…")}</div>
            </div>
            <button class="btn btn-xs btn-danger" data-code="${esc(code)}" onclick="adminForceCloseRoom('onlineMatches', this.dataset.code)">Close</button>
          </div>
        `).join("") : `<div class="text-xs muted">No active online matches.</div>`}
      </div>
      <div class="card">
        <div class="card-title"><span>TV Broadcast Rooms (${tvList.length})</span></div>
        ${tvList.length ? tvList.map(([code, r]) => {
          const screens = r && r.screens ? Object.keys(r.screens).length : 0;
          return `
            <div class="order-item">
              <div>
                <div class="fw-bold text-sm num">${esc(code)}</div>
                <div class="text-xs muted num">${screens} screen${screens === 1 ? "" : "s"} connected</div>
              </div>
              <button class="btn btn-xs btn-danger" data-code="${esc(code)}" onclick="adminForceCloseRoom('rooms', this.dataset.code)">Close</button>
            </div>
          `;
        }).join("") : `<div class="text-xs muted">No active TV rooms.</div>`}
      </div>
    `;
  }

  openSheet(`
    <div class="sheet-title">
      <span>🛠️ Admin Panel (@veight) <span class="pill num" style="font-size:10px;">v${APP_VERSION}</span></span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    ${tabsHTML}
    ${bodyHTML}
  `);
}
