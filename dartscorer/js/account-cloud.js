"use strict";

/* ============================================================================
   FIREBASE USER ACCOUNTS, CLOUD SYNC & MULTI-USER GUEST LINKING
   - 100% optional: guest mode works offline in localStorage with zero sign-in
   - Online (Firebase RTDB): profile, handle, players, archivedPlayers,
     completedMatches, completedCricketMatches, tournaments, practiceHistory,
     and shared inboxMatches for linked friends
   - Local-only (localStorage): active/in-progress matches (savedMatches,
     savedCricketMatches), undo stacks, UI/TV/HUD preferences
   ============================================================================ */

let firebaseAppPromise = null;
let accountSyncTimer = null;
let accountInboxUnsub = null;
let accountLinkReqUnsub = null;
let accountApprovedUnsub = null;
let accountGlobalEloUnsub = null;
let accountSiteConfigUnsub = null;
let pendingApprovalUnsubs = [];
let accountSyncInFlight = false;
let accountSheetOpen = false;

function isFileProtocol() {
  return typeof window !== "undefined" && window.location && window.location.protocol === "file:";
}

function ensureFirebaseApp() {
  if (firebaseAppPromise) return firebaseAppPromise;
  firebaseAppPromise = new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      if (window.firebase && firebase.auth && firebase.database) return resolve();
      if (Date.now() - started > 8000) return reject(new Error("Firebase SDK did not load (check internet)"));
      setTimeout(check, 120);
    };
    check();
  }).then(() => {
    if (Object.values(FIREBASE_CONFIG).includes("PASTE_HERE")) {
      throw new Error("Fill in js/firebase-config.js");
    }
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    return { auth: firebase.auth(), db: firebase.database() };
  });
  firebaseAppPromise.catch(() => { firebaseAppPromise = null; });
  return firebaseAppPromise;
}

function cleanHandle(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 20);
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/invalid-email") return "Enter a valid email address.";
  if (code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential") {
    return "Incorrect email or password.";
  }
  if (code === "auth/email-already-in-use") return "An account with that email already exists.";
  if (code === "auth/weak-password") return "Password must be at least 6 characters.";
  if (code === "auth/popup-closed-by-user") return "Sign-in popup was closed.";
  if (code === "auth/popup-blocked") return "Popup blocked by browser. Allow popups for this site.";
  if (code === "auth/unauthorized-domain") return "This domain is not authorized in Firebase Console → Authentication → Settings.";
  if (code === "auth/operation-not-supported-in-this-environment") {
    return "Sign-in requires HTTPS or localhost (not file://).";
  }
  if (code === "auth/network-request-failed") return "Network error. Check your internet connection.";
  if (code === "PERMISSION_DENIED" || /permission_denied/i.test(err?.message || "")) {
    return "Firebase Database rules blocked access. Paste firebase-rules.json in Firebase Console.";
  }
  return err?.message || "Account error.";
}

function isSignedInAccount() {
  return !!(ui.account && ui.account.user && ui.account.user.uid);
}

function isAdminAccount() {
  return isSignedInAccount() && cleanHandle(ui.account.profile?.handle || "") === "veight";
}

function canSeeUnrankedElo() {
  return isAdminAccount() && !!ui.account?.showUnrankedElo;
}

function toggleAdminShowUnrankedElo() {
  if (!isAdminAccount()) return;
  ui.account.showUnrankedElo = !ui.account.showUnrankedElo;
  saveAccountMeta({ showUnrankedElo: ui.account.showUnrankedElo });
  toast(ui.account.showUnrankedElo ? "Showing hidden placement Elo" : "Hiding placement Elo", "em");
  if (typeof renderAdminPanel === "function") renderAdminPanel();
  render();
}

function getSelfPlayer() {
  if (!isSignedInAccount()) return null;
  const uid = ui.account.user.uid;
  const prefId = ui.account.profile?.primaryPlayerId;
  return state.players.find(p => p.linkedUid === uid)
    || (prefId ? state.players.find(p => p.id === prefId) : null)
    || null;
}

function loadAccountMeta() {
  try {
    const raw = localStorage.getItem(ACCOUNT_META_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function saveAccountMeta(patch) {
  try {
    const next = { ...loadAccountMeta(), ...patch };
    localStorage.setItem(ACCOUNT_META_KEY, JSON.stringify(next));
  } catch (_) {}
}

function loadPendingInboxQueue() {
  try {
    const raw = localStorage.getItem(PENDING_INBOX_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function savePendingInboxQueue(list) {
  try {
    localStorage.setItem(PENDING_INBOX_KEY, JSON.stringify(list || []));
  } catch (_) {}
}

function loadPendingGlobalEloQueue() {
  try {
    const raw = localStorage.getItem(PENDING_GLOBAL_ELO_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function savePendingGlobalEloQueue(list) {
  try {
    localStorage.setItem(PENDING_GLOBAL_ELO_KEY, JSON.stringify(list || []));
  } catch (_) {}
}

const CLOUD_DEVICE_ID = "dev_" + Math.random().toString(36).slice(2, 10);
let accountLiveSyncUnsub = null;

function stopLiveSyncListener() {
  if (accountLiveSyncUnsub) {
    try { accountLiveSyncUnsub(); } catch (_) {}
    accountLiveSyncUnsub = null;
  }
}

function startLiveSyncListener(db, uid) {
  stopLiveSyncListener();
  const ref = db.ref(`users/${uid}/syncData`);
  const handler = (snap) => {
    const raw = snap.val();
    if (typeof raw !== "string" || !raw) return;
    try {
      const cloudObj = JSON.parse(raw);
      if (!cloudObj || cloudObj.deviceId === CLOUD_DEVICE_ID) return;
      const prevActiveId = ui.activeMatchId;
      const prevActiveCrkId = ui.activeCricketId;
      const prevMatch = prevActiveId ? (state.savedMatches || []).find(m => m.id === prevActiveId) : null;
      const prevSig = prevMatch ? `${prevMatch.updatedAt || 0}:${(prevMatch.visits || []).length}` : "";

      mergeLocalAndCloudState(cloudObj);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

      if (prevActiveId) {
        const curMatch = (state.savedMatches || []).find(m => m.id === prevActiveId);
        if (!curMatch) {
          const done = state.completedMatches.find(m => m.id === prevActiveId);
          ui.activeMatchId = null;
          ui.visitDarts = [];
          ui.keypadBuf = "";
          if (done) toast(`Match finished on another device — ${getPlayer(done.winnerId).name} wins!`, "em");
          else toast("Match ended on another device", "am");
        } else if (`${curMatch.updatedAt || 0}:${(curMatch.visits || []).length}` !== prevSig) {
          ui.visitDarts = [];
          ui.keypadBuf = "";
        }
      }
      if (prevActiveCrkId && !(state.savedCricketMatches || []).some(m => m.id === prevActiveCrkId)) {
        ui.activeCricketId = null;
        toast("Cricket match ended on another device", "am");
      }

      const activeTag = (document.activeElement?.tagName || "").toUpperCase();
      const editingInput = activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";
      const modalOpen = !!(document.getElementById("sheet-root")?.innerHTML || document.getElementById("confirm-root")?.innerHTML);
      const draggingLoupe = typeof activeLoupeEl !== "undefined" && !!activeLoupeEl;
      if (!ui.tv.isTVMode && !editingInput && !modalOpen && !draggingLoupe) render();
    } catch (_) {}
  };
  ref.on("value", handler);
  accountLiveSyncUnsub = () => ref.off("value", handler);
}

function stopGlobalEloListener() {
  if (accountGlobalEloUnsub) {
    try { accountGlobalEloUnsub(); } catch (_) {}
    accountGlobalEloUnsub = null;
  }
  if (accountSiteConfigUnsub) {
    try { accountSiteConfigUnsub(); } catch (_) {}
    accountSiteConfigUnsub = null;
  }
}

function startGlobalEloListener(db) {
  stopGlobalEloListener();
  const ref = db.ref("globalElo");
  const handler = (snap) => {
    const val = snap.val();
    ui.account.globalEloMap = val && typeof val === "object" ? val : {};
    if (!ui.tv.isTVMode && !getActiveMatch() && !getActiveCricket() && !ui.practice.active && !ui.bullUp) {
      if (ui.tab === "players" || ui.tab === "stats") render();
    }
  };
  ref.on("value", handler);
  accountGlobalEloUnsub = () => ref.off("value", handler);

  const cfgRef = db.ref("siteConfig/eloConfig");
  const cfgHandler = (snap) => {
    const val = snap.val();
    ui.account.eloConfig = val && typeof val === "object" ? val : null;
    if (!ui.tv.isTVMode && ui.tab === "players") render();
  };
  cfgRef.on("value", cfgHandler);
  accountSiteConfigUnsub = () => cfgRef.off("value", cfgHandler);
}

async function ensureMyGlobalEloProfile(db, profile) {
  if (!profile || !profile.uid) return;
  const ref = db.ref(`globalElo/${profile.uid}`);
  const snap = await ref.once("value");
  const cur = snap.val();
  const sp = typeof getSelfPlayer === "function" ? getSelfPlayer() : null;
  const myBadges = sp && typeof computePlayerBadges === "function"
    ? computePlayerBadges(sp.id).filter(b => b.unlocked).map(b => b.icon)
    : (Array.isArray(cur?.badges) ? cur.badges : []);
  const metaPatch = {
    uid: profile.uid,
    handle: profile.handle || cur?.handle || "",
    name: profile.name || cur?.name || "Player",
    color: safeHexColor(profile.color || cur?.color, "#71e3ed"),
    flag: profile.flag !== undefined ? (profile.flag || "") : (cur?.flag || ""),
    avatarDataUrl: safeAvatarDataUrl(profile.avatarDataUrl !== undefined ? (profile.avatarDataUrl || "") : (cur?.avatarDataUrl || "")),
    avatarEmoji: profile.avatarEmoji !== undefined ? (profile.avatarEmoji || "") : (cur?.avatarEmoji || ""),
    badges: myBadges,
    updatedAt: Date.now()
  };
  if (cur && typeof cur === "object") {
    // Update metadata only so concurrent Elo submissions are never clobbered
    await ref.update(metaPatch);
  } else {
    await ref.set({
      ...metaPatch,
      rating: ELO_START,
      peak: ELO_START,
      matches: 0,
      wins: 0,
      lastDelta: 0,
      lastMatchId: "",
      history: []
    });
  }
}

async function processGlobalEloSubmission(entry) {
  if (!entry || !entry.match || !entry.uidA || !entry.uidB || entry.uidA === entry.uidB) return { done: true };
  const { db } = await ensureFirebaseApp();
  const myUid = ui.account.user.uid;
  const m = entry.match;

  // Deduplicate on server so a match is never rated twice
  const existingSnap = await db.ref(`globalEloMatches/${m.id}`).once("value");
  if (existingSnap.exists()) {
    const rec = existingSnap.val();
    const pA = m.players[0], pB = m.players[1];
    const targetMatch = (state.completedMatches || []).find(x => x.id === m.id);
    if (targetMatch && rec) {
      targetMatch.globalEloDelta = {
        [pA.id]: { before: rec.p1Before, after: rec.p1After, delta: rec.p1Delta },
        [pB.id]: { before: rec.p2Before, after: rec.p2After, delta: rec.p2Delta }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
    return { done: true };
  }

  const [snapA, snapB, pubASnap, pubBSnap] = await Promise.all([
    db.ref(`globalElo/${entry.uidA}`).once("value"),
    db.ref(`globalElo/${entry.uidB}`).once("value"),
    db.ref(`publicProfiles/${entry.uidA}`).once("value"),
    db.ref(`publicProfiles/${entry.uidB}`).once("value")
  ]);

  const gA = snapA.val() || {};
  const gB = snapB.val() || {};
  const pubA = pubASnap.val() || {};
  const pubB = pubBSnap.val() || {};

  const beforeA = typeof gA.rating === "number" ? gA.rating : ELO_START;
  const beforeB = typeof gB.rating === "number" ? gB.rating : ELO_START;
  const matchesA = gA.matches || 0;
  const matchesB = gB.matches || 0;

  const step = calculateMatchEloStep(beforeA, matchesA, beforeB, matchesB, m);
  const now = Date.now();
  const pA = m.players[0];
  const pB = m.players[1];
  const winnerUid = step.aWon ? entry.uidA : entry.uidB;

  const prevHistA = Array.isArray(gA.history) ? gA.history.slice(-39) : [];
  const prevHistB = Array.isArray(gB.history) ? gB.history.slice(-39) : [];
  prevHistA.push({ matchId: m.id, ts: m.completedAt || now, rating: step.afterA, delta: step.deltaA });
  prevHistB.push({ matchId: m.id, ts: m.completedAt || now, rating: step.afterB, delta: step.deltaB });

  const nextA = {
    uid: entry.uidA,
    handle: pubA.handle || gA.handle || entry.handleA || "",
    name: pubA.name || gA.name || entry.nameA || "Player",
    color: pubA.color || gA.color || "#71e3ed",
    flag: pubA.flag !== undefined ? (pubA.flag || "") : (gA.flag || ""),
    avatarDataUrl: pubA.avatarDataUrl !== undefined ? (pubA.avatarDataUrl || "") : (gA.avatarDataUrl || ""),
    avatarEmoji: pubA.avatarEmoji !== undefined ? (pubA.avatarEmoji || "") : (gA.avatarEmoji || ""),
    rating: step.afterA,
    peak: Math.max(gA.peak || ELO_START, step.afterA),
    matches: matchesA + 1,
    wins: (gA.wins || 0) + (step.aWon ? 1 : 0),
    lastDelta: step.deltaA,
    lastMatchId: m.id,
    lastOnlineRoom: m.meta?.onlineRoom || "",
    history: prevHistA,
    badges: Array.isArray(gA.badges) ? gA.badges : [],
    specialBadges: Array.isArray(gA.specialBadges) ? gA.specialBadges : [],
    updatedAt: now
  };

  const nextB = {
    uid: entry.uidB,
    handle: pubB.handle || gB.handle || entry.handleB || "",
    name: pubB.name || gB.name || entry.nameB || "Player",
    color: pubB.color || gB.color || "#9c85ff",
    flag: pubB.flag !== undefined ? (pubB.flag || "") : (gB.flag || ""),
    avatarDataUrl: pubB.avatarDataUrl !== undefined ? (pubB.avatarDataUrl || "") : (gB.avatarDataUrl || ""),
    avatarEmoji: pubB.avatarEmoji !== undefined ? (pubB.avatarEmoji || "") : (gB.avatarEmoji || ""),
    rating: step.afterB,
    peak: Math.max(gB.peak || ELO_START, step.afterB),
    matches: matchesB + 1,
    wins: (gB.wins || 0) + (!step.aWon ? 1 : 0),
    lastDelta: step.deltaB,
    lastMatchId: m.id,
    lastOnlineRoom: m.meta?.onlineRoom || "",
    history: prevHistB,
    badges: Array.isArray(gB.badges) ? gB.badges : [],
    specialBadges: Array.isArray(gB.specialBadges) ? gB.specialBadges : [],
    updatedAt: now
  };

  const matchRecord = {
    id: m.id,
    completedAt: m.completedAt || now,
    submittedBy: myUid,
    p1Uid: entry.uidA,
    p2Uid: entry.uidB,
    winnerUid,
    p1Before: step.beforeA,
    p1After: step.afterA,
    p1Delta: step.deltaA,
    p2Before: step.beforeB,
    p2After: step.afterB,
    p2Delta: step.deltaB,
    matchType: m.matchType || "casual",
    onlineRoomCode: m.meta?.onlineRoom || "",
    legsA: step.legsA,
    legsB: step.legsB
  };

  const updates = {};
  updates[`globalEloMatches/${m.id}`] = matchRecord;
  updates[`globalElo/${entry.uidA}`] = nextA;
  updates[`globalElo/${entry.uidB}`] = nextB;
  await db.ref().update(updates);

  const targetMatch = (state.completedMatches || []).find(x => x.id === m.id);
  if (targetMatch) {
    targetMatch.globalEloDelta = {
      [pA.id]: { before: step.beforeA, after: step.afterA, delta: step.deltaA },
      [pB.id]: { before: step.beforeB, after: step.afterB, delta: step.deltaB }
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // Live-update Match Complete Elo strip if still open
  const stripEl = document.getElementById("match-complete-elo-strip");
  if (stripEl && stripEl.dataset.matchId === m.id) {
    const provTarget = getProvisionalTarget();
    const provA = nextA.matches < provTarget;
    const provB = nextB.matches < provTarget;
    const reveal = canSeeUnrankedElo();
    stripEl.innerHTML = `
      <div class="card-title" style="margin-bottom:6px;">
        <span>Global Elo Rating</span>
        <div class="row" style="gap:5px;">
          ${typeof isAdminAccount === "function" && isAdminAccount() ? `<button class="btn btn-xs btn-amber" onclick="openAdminEloBreakdownSheet('${m.id}')">🛡️ Why?</button>` : ""}
          <span class="pill pill-em">Official</span>
        </div>
      </div>
      <div class="grid-2 num">
        <div class="kpi-card" style="padding:7px 9px;">
          <div class="text-xs fw-bold" style="color:${nextA.color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(nextA.name)}</div>
          <div class="row-between mt-1">
            ${provA && !reveal ? `<span class="pill">Unranked</span><span class="text-xs muted">${nextA.matches}/${provTarget}</span>` : `<span class="fw-black" style="font-size:17px; font-family:var(--font-display);">${step.beforeA} → ${step.afterA}${provA ? "?" : ""}</span>${formatEloDeltaBadge(step.deltaA)}`}
          </div>
        </div>
        <div class="kpi-card" style="padding:7px 9px;">
          <div class="text-xs fw-bold" style="color:${nextB.color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(nextB.name)}</div>
          <div class="row-between mt-1">
            ${provB && !reveal ? `<span class="pill">Unranked</span><span class="text-xs muted">${nextB.matches}/${provTarget}</span>` : `<span class="fw-black" style="font-size:17px; font-family:var(--font-display);">${step.beforeB} → ${step.afterB}${provB ? "?" : ""}</span>${formatEloDeltaBadge(step.deltaB)}`}
          </div>
        </div>
      </div>
    `;
  }

  const fmtD = (d) => `${d > 0 ? "+" : ""}${d}`;
  toast(`Global Elo: ${nextA.name} ${fmtD(step.deltaA)} · ${nextB.name} ${fmtD(step.deltaB)}`, "em");
  return { done: true };
}

async function flushPendingGlobalElo() {
  if (!isSignedInAccount()) return;
  const queue = loadPendingGlobalEloQueue();
  if (!queue.length) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  const remaining = [];
  for (const item of queue) {
    try {
      await processGlobalEloSubmission(item);
    } catch (err) {
      if (!/permission_denied/i.test(err?.message || "")) {
        remaining.push(item);
      } else {
        console.warn("Global Elo submission denied (unapproved link or duplicate):", err);
      }
    }
  }
  savePendingGlobalEloQueue(remaining);
}

function queueGlobalEloForMatch(completedMatch) {
  if (!isSignedInAccount() || !completedMatch || typeof isRatedEloMatch !== "function") return;
  if (!isRatedEloMatch(completedMatch)) return;
  const pA = completedMatch.players[0];
  const pB = completedMatch.players[1];
  const infoA = getPlayer(pA.id);
  const infoB = getPlayer(pB.id);
  if (!infoA?.linkedUid || !infoB?.linkedUid || infoA.linkedUid === infoB.linkedUid) return;

  const queue = loadPendingGlobalEloQueue();
  if (!queue.some(x => x.match?.id === completedMatch.id)) {
    const cleanMatch = JSON.parse(JSON.stringify(completedMatch));
    cleanMatch.undoStack = [];
    queue.push({
      uidA: infoA.linkedUid,
      uidB: infoB.linkedUid,
      handleA: infoA.linkedHandle || "",
      handleB: infoB.linkedHandle || "",
      nameA: infoA.name || "Player",
      nameB: infoB.name || "Player",
      match: cleanMatch
    });
    savePendingGlobalEloQueue(queue);
  }
  flushPendingGlobalElo();
}

/* ============================================================================
   PLAYER ID REMAPPING (MERGE LOCAL GUEST INTO OFFICIAL PLAYER)
   ============================================================================ */
function remapPlayerIdInX01Match(m, oldId, newId) {
  if (!m || oldId === newId) return;
  if (Array.isArray(m.players)) {
    const hasNew = m.players.some(p => p.id === newId);
    m.players.forEach(p => {
      if (p.id === oldId && !hasNew) p.id = newId;
      if (Array.isArray(p.memberIds)) {
        p.memberIds = Array.from(new Set(p.memberIds.map(mid => mid === oldId ? newId : mid)));
      }
    });
  }
  if (Array.isArray(m.visits)) {
    m.visits.forEach(v => { if (v.playerId === oldId) v.playerId = newId; });
  }
  if (Array.isArray(m.legHistory)) {
    m.legHistory.forEach(l => {
      if (l.winnerId === oldId) l.winnerId = newId;
      if (l.starterId === oldId) l.starterId = newId;
    });
  }
  if (m.globalEloDelta && m.globalEloDelta[oldId] && !m.globalEloDelta[newId]) {
    m.globalEloDelta[newId] = m.globalEloDelta[oldId];
    delete m.globalEloDelta[oldId];
  }
  if (m.winnerId === oldId) m.winnerId = newId;
}

function remapPlayerIdInCricketMatch(m, oldId, newId) {
  if (!m || oldId === newId) return;
  if (Array.isArray(m.players)) {
    const hasNew = m.players.some(p => p.id === newId);
    m.players.forEach(p => {
      if (p.id === oldId && !hasNew) p.id = newId;
      if (Array.isArray(p.memberIds)) {
        p.memberIds = Array.from(new Set(p.memberIds.map(mid => mid === oldId ? newId : mid)));
      }
    });
  }
  if (m.winnerId === oldId) m.winnerId = newId;
}

function remapPlayerIdEverywhere(oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;
  (state.savedMatches || []).forEach(m => remapPlayerIdInX01Match(m, oldId, newId));
  (state.completedMatches || []).forEach(m => remapPlayerIdInX01Match(m, oldId, newId));
  (state.savedCricketMatches || []).forEach(m => remapPlayerIdInCricketMatch(m, oldId, newId));
  (state.completedCricketMatches || []).forEach(m => remapPlayerIdInCricketMatch(m, oldId, newId));
  (state.practiceHistory || []).forEach(h => { if (h.playerId === oldId) h.playerId = newId; });
  if (state.koth) {
    const k = state.koth;
    if (k.kingId === oldId) k.kingId = newId;
    if (k.challengerId === oldId) k.challengerId = newId;
    if (k.bestStreakPlayerId === oldId) k.bestStreakPlayerId = newId;
    if (Array.isArray(k.queue)) k.queue = Array.from(new Set(k.queue.map(id => id === oldId ? newId : id)));
    if (k.stats && k.stats[oldId]) {
      k.stats[newId] = k.stats[newId] || k.stats[oldId];
      delete k.stats[oldId];
    }
    if (Array.isArray(k.history)) {
      k.history.forEach(h => {
        if (h.winnerId === oldId) h.winnerId = newId;
        if (h.loserId === oldId) h.loserId = newId;
      });
    }
  }
  if (ui.tourney?.draft?.playerIds) {
    ui.tourney.draft.playerIds = Array.from(new Set(ui.tourney.draft.playerIds.map(id => id === oldId ? newId : id)));
  }
  const remapFx = (fx) => {
    if (!fx) return;
    if (fx.p1 === oldId) fx.p1 = newId;
    if (fx.p2 === oldId) fx.p2 = newId;
    if (fx.winnerId === oldId) fx.winnerId = newId;
  };
  (state.tournaments || []).forEach(t => {
    if (Array.isArray(t.playerIds)) t.playerIds = t.playerIds.map(id => id === oldId ? newId : id);
    if (t.winnerId === oldId) t.winnerId = newId;
    (t.fixtures || []).forEach(remapFx);
    (t.rounds || []).forEach(rnd => (rnd || []).forEach(remapFx));
    (t.wb || []).forEach(rnd => (rnd || []).forEach(remapFx));
    (t.lb || []).forEach(rnd => (rnd || []).forEach(remapFx));
    (t.gf || []).forEach(rnd => (rnd || []).forEach(remapFx));
  });
  if (Array.isArray(ui.setup.selectedPlayers)) {
    ui.setup.selectedPlayers = [...new Set(ui.setup.selectedPlayers.map(id => id === oldId ? newId : id))];
  }
  (ui.setup.teams || []).forEach(tm => {
    if (Array.isArray(tm.memberIds)) {
      tm.memberIds = [...new Set(tm.memberIds.map(id => id === oldId ? newId : id))];
    }
  });
  if (ui.practice.playerId === oldId) ui.practice.playerId = newId;
  if (ui.stats.playerId === oldId) ui.stats.playerId = newId;
  if (ui.stats.h2hP1 === oldId) ui.stats.h2hP1 = newId;
  if (ui.stats.h2hP2 === oldId) ui.stats.h2hP2 = newId;
  state.archivedPlayers = (state.archivedPlayers || []).filter(p => p.id !== oldId);
}

/* ============================================================================
   SMART MERGE BY ID (LOCAL + CLOUD)
   ============================================================================ */
function isUnusedDefaultGuest(p) {
  if (!p) return false;
  if (p.id !== "p_1" && p.id !== "p_2") return false;
  if (p.name !== "Player 1" && p.name !== "Player 2") return false;
  if (p.linkedUid) return false;
  const used =
    (state.completedMatches || []).some(m => m.players?.some(x => x.id === p.id)) ||
    (state.savedMatches || []).some(m => m.players?.some(x => x.id === p.id)) ||
    (state.completedCricketMatches || []).some(m => m.players?.some(x => x.id === p.id)) ||
    (state.savedCricketMatches || []).some(m => m.players?.some(x => x.id === p.id)) ||
    (state.practiceHistory || []).some(h => h.playerId === p.id);
  return !used;
}

function mergeById(localArr, cloudArr, scoreFn) {
  const map = new Map();
  (cloudArr || []).forEach(item => {
    if (item && item.id) map.set(item.id, item);
  });
  (localArr || []).forEach(item => {
    if (!item || !item.id) return;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else if (scoreFn) {
      map.set(item.id, scoreFn(item) >= scoreFn(prev) ? item : prev);
    }
  });
  return Array.from(map.values());
}

function mergeLocalAndCloudState(cloudData) {
  if (!cloudData || typeof cloudData !== "object") return;

  const cloudPlayers = Array.isArray(cloudData.players) ? cloudData.players : [];
  const localPlayers = (state.players || []).filter(p => !(cloudPlayers.length && isUnusedDefaultGuest(p)));

  const mergedPlayers = mergeById(localPlayers, cloudPlayers, p => (p.updatedAt || p.createdAt || 0) + (p.linkedUid ? 1e12 : 0));
  const activeIds = new Set(mergedPlayers.map(p => p.id));

  const mergedArchived = mergeById(state.archivedPlayers, cloudData.archivedPlayers)
    .filter(p => !activeIds.has(p.id));

  const mergedX01 = mergeById(
    state.completedMatches,
    cloudData.completedMatches,
    m => m.completedAt || m.updatedAt || m.createdAt || 0
  ).sort((a, b) => (b.completedAt || b.createdAt || 0) - (a.completedAt || a.createdAt || 0));

  const mergedCricket = mergeById(
    state.completedCricketMatches,
    cloudData.completedCricketMatches,
    m => m.completedAt || m.updatedAt || m.createdAt || 0
  ).sort((a, b) => (b.completedAt || b.createdAt || 0) - (a.completedAt || a.createdAt || 0));

  const mergedTourneys = mergeById(
    state.tournaments,
    cloudData.tournaments,
    t => t.updatedAt || t.createdAt || 0
  ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const mergedPractice = mergeById(
    state.practiceHistory,
    cloudData.practiceHistory,
    h => h.completedAt || h.ts || 0
  ).sort((a, b) => (b.completedAt || b.ts || 0) - (a.completedAt || a.ts || 0));

  const mergedDeleted = Array.from(new Set([
    ...(Array.isArray(state.deletedLiveMatchIds) ? state.deletedLiveMatchIds : []),
    ...(Array.isArray(cloudData.deletedLiveMatchIds) ? cloudData.deletedLiveMatchIds : [])
  ])).slice(-40);
  const doneOrDeleted = new Set([
    ...mergedX01.map(m => m.id),
    ...mergedCricket.map(m => m.id),
    ...mergedDeleted
  ]);

  const localSavedMap = new Map((state.savedMatches || []).map(m => [m.id, m]));
  const mergedSavedX01 = mergeById(
    state.savedMatches,
    cloudData.savedMatches,
    m => m.updatedAt || m.createdAt || 0
  )
    .filter(m => !doneOrDeleted.has(m.id))
    .map(m => {
      const loc = localSavedMap.get(m.id);
      if (loc && (loc.updatedAt || 0) >= (m.updatedAt || 0) && Array.isArray(loc.undoStack)) {
        return { ...m, undoStack: loc.undoStack };
      }
      return { ...m, undoStack: Array.isArray(m.undoStack) ? m.undoStack : [] };
    })
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

  const mergedSavedCricket = mergeById(
    state.savedCricketMatches,
    cloudData.savedCricketMatches,
    m => m.updatedAt || m.createdAt || 0
  )
    .filter(m => !doneOrDeleted.has(m.id))
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

  state.players = mergedPlayers.length ? mergedPlayers : defaultState().players;
  state.archivedPlayers = mergedArchived;
  state.completedMatches = mergedX01;
  state.completedCricketMatches = mergedCricket;
  state.savedMatches = mergedSavedX01;
  state.savedCricketMatches = mergedSavedCricket;
  state.deletedLiveMatchIds = mergedDeleted;
  state.tournaments = mergedTourneys;
  state.practiceHistory = mergedPractice;

  // Keep valid setup selections
  const validSel = (ui.setup.selectedPlayers || []).filter(id => state.players.some(p => p.id === id));
  ui.setup.selectedPlayers = validSel.length ? validSel : state.players.slice(0, 2).map(p => p.id);
  if (!state.players.some(p => p.id === ui.practice.playerId)) {
    ui.practice.playerId = state.players[0]?.id || "";
  }
}

function buildCloudSyncPayload() {
  return {
    version: 2,
    deviceId: CLOUD_DEVICE_ID,
    updatedAt: Date.now(),
    players: state.players || [],
    archivedPlayers: state.archivedPlayers || [],
    savedMatches: (state.savedMatches || []).map(m => ({ ...m, undoStack: [] })),
    savedCricketMatches: (state.savedCricketMatches || []).map(m => ({ ...m, undoStack: [] })),
    deletedLiveMatchIds: (state.deletedLiveMatchIds || []).slice(-30),
    completedMatches: state.completedMatches || [],
    completedCricketMatches: state.completedCricketMatches || [],
    tournaments: state.tournaments || [],
    practiceHistory: state.practiceHistory || []
  };
}

/* ============================================================================
   ACCOUNT SYNC & PUBLIC PROFILE HELPERS
   ============================================================================ */
function buildPublicProfile(profile) {
  const sp = typeof getSelfPlayer === "function" ? getSelfPlayer() : null;
  const pubStats = sp && typeof buildPublicStatsSnapshot === "function"
    ? buildPublicStatsSnapshot(sp.id)
    : (profile.publicStats || null);
  return {
    uid: profile.uid,
    handle: profile.handle || "",
    name: profile.name || "Player",
    nickname: profile.nickname || "",
    pronouns: profile.pronouns || "",
    bio: profile.bio || "",
    color: profile.color || "#71e3ed",
    flag: profile.flag || "",
    seed: profile.seed || "",
    favDouble: profile.favDouble || "",
    sigCheckout: profile.sigCheckout || "",
    gearBarrels: profile.gearBarrels || "",
    gearWeight: profile.gearWeight || "",
    gearSetup: profile.gearSetup || "",
    bannerId: profile.bannerId || "cyan",
    bannerColor1: profile.bannerColor1 || "",
    bannerColor2: profile.bannerColor2 || "",
    nameColor: profile.nameColor || "",
    avatarEmoji: profile.avatarEmoji || "",
    avatarDataUrl: profile.avatarDataUrl || "",
    hideStats: !!profile.hideStats,
    publicStats: pubStats,
    updatedAt: Date.now()
  };
}

async function claimUniqueHandle(db, uid, desiredRaw, oldHandle = "") {
  let base = cleanHandle(desiredRaw);
  if (base.length < 3) base = ("player" + uid.slice(0, 5)).toLowerCase();
  const prev = cleanHandle(oldHandle);
  if (prev && prev === base) return prev;

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = attempt === 0 ? base : `${base.slice(0, 15)}${Math.floor(100 + Math.random() * 900)}`;
    const ref = db.ref("handles/" + candidate);
    const snap = await ref.once("value");
    if (!snap.exists() || snap.val() === uid) {
      if (!snap.exists()) await ref.set(uid);
      if (prev && prev !== candidate) {
        db.ref("handles/" + prev).remove().catch(() => {});
      }
      return candidate;
    }
    if (attempt === 0 && oldHandle) {
      throw new Error(`Handle @${candidate} is already taken.`);
    }
  }
  const fallback = `u_${uid.slice(0, 8).toLowerCase()}`;
  await db.ref("handles/" + fallback).set(uid);
  return fallback;
}

function scheduleAccountSync(immediate = false) {
  if (!isSignedInAccount()) return;
  ui.account.pendingSync = true;
  saveAccountMeta({ pendingSync: true });
  clearTimeout(accountSyncTimer);
  if (immediate) {
    syncAccountNow(false);
  } else {
    accountSyncTimer = setTimeout(() => syncAccountNow(false), 1400);
  }
}

async function syncAccountNow(manual = false) {
  if (!isSignedInAccount()) return;
  if (accountSyncInFlight) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    ui.account.syncStatus = "offline";
    ui.account.pendingSync = true;
    saveAccountMeta({ pendingSync: true });
    refreshAccountUI();
    return;
  }

  accountSyncInFlight = true;
  ui.account.syncStatus = "syncing";
  ui.account.error = "";
  refreshAccountUI();

  try {
    const { db } = await ensureFirebaseApp();
    const uid = ui.account.user.uid;

    // Keep public profile synced with self player if linked
    const selfPlayer = getSelfPlayer();
    if (selfPlayer && ui.account.profile) {
      const p = ui.account.profile;
      p.name = selfPlayer.name;
      p.color = selfPlayer.color;
      p.flag = selfPlayer.flag || "";
      p.seed = selfPlayer.seed || "";
      p.favDouble = selfPlayer.favDouble || "";
      p.customCheckouts = selfPlayer.customCheckouts || {};
      p.primaryPlayerId = selfPlayer.id;
      p.updatedAt = Date.now();
      await Promise.all([
        db.ref(`users/${uid}/profile`).set(p),
        db.ref(`publicProfiles/${uid}`).set(buildPublicProfile(p)),
        ensureMyGlobalEloProfile(db, p)
      ]);
    }

    const payload = buildCloudSyncPayload();
    await db.ref(`users/${uid}/syncData`).set(JSON.stringify(payload));

    ui.account.syncStatus = "synced";
    ui.account.lastSyncedAt = Date.now();
    ui.account.pendingSync = false;
    saveAccountMeta({ lastSyncedAt: ui.account.lastSyncedAt, pendingSync: false });
    await flushPendingFriendMatches();
    await flushPendingGlobalElo();
    if (manual) toast("Synced to cloud", "em");
  } catch (err) {
    console.error("Cloud sync failed:", err);
    ui.account.syncStatus = navigator.onLine === false ? "offline" : "error";
    ui.account.error = friendlyAuthError(err);
    ui.account.pendingSync = true;
    saveAccountMeta({ pendingSync: true });
    if (manual) toast(ui.account.error, "cr");
  } finally {
    accountSyncInFlight = false;
    refreshAccountUI();
  }
}

/* ============================================================================
   MULTI-USER FRIEND LINKING & SHARED MATCH DELIVERY
   ============================================================================ */
async function lookupAccountByHandle(rawHandle) {
  const handle = cleanHandle(rawHandle);
  if (handle.length < 3) throw new Error("Enter a handle (at least 3 characters).");
  const { db } = await ensureFirebaseApp();
  // handles/ and publicProfiles/ are publicly readable — never call signInAnonymously() here
  const uidSnap = await db.ref("handles/" + handle).once("value");
  if (!uidSnap.exists()) throw new Error(`No official account found for @${handle}.`);
  const uid = uidSnap.val();
  const profSnap = await db.ref("publicProfiles/" + uid).once("value");
  if (!profSnap.exists()) throw new Error(`Profile for @${handle} is unavailable.`);
  return profSnap.val();
}

async function linkPlayerToOfficialAccount(playerId, rawHandle, pullAppearance = true) {
  const p = state.players.find(x => x.id === playerId);
  if (!p) return;
  try {
    const pub = await lookupAccountByHandle(rawHandle);
    const existingWithUid = state.players.find(x => x.id !== playerId && (x.linkedUid === pub.uid || x.pendingLinkUid === pub.uid));
    if (existingWithUid) {
      toast(`@${pub.handle} is already linked or pending on ${existingWithUid.name}`, "am");
      return;
    }

    const isSelfTarget = isSignedInAccount() && pub.uid === ui.account.user.uid;
    if (isSelfTarget) {
      p.linkedUid = pub.uid;
      p.linkedHandle = pub.handle;
      p.isSelf = true;
      delete p.pendingLinkUid;
      delete p.pendingLinkHandle;
      delete p.pendingLinkPull;
      p.updatedAt = Date.now();
      if (pullAppearance) {
        if (pub.name) p.name = pub.name;
        if (pub.color) p.color = pub.color;
        if (pub.flag !== undefined) p.flag = pub.flag || "";
        if (pub.seed !== undefined) p.seed = pub.seed || "";
        if (pub.favDouble !== undefined) p.favDouble = pub.favDouble || "";
      }
      if (ui.account.profile) ui.account.profile.primaryPlayerId = p.id;
      saveState();
      toast(`Linked ${p.name} to your account (@${pub.handle})`, "em");
      closeSheet();
      render();
      return;
    }

    // Linking ANOTHER user requires being signed in so they know who to confirm
    if (!isSignedInAccount()) {
      toast("Sign in to your account first to send a link request", "am");
      return;
    }

    const { db } = await ensureFirebaseApp();
    const myUid = ui.account.user.uid;
    const myHandle = ui.account.profile?.handle || "";
    const myName = ui.account.profile?.name || ui.account.user.displayName || "Player";

    // Check if they already approved us previously
    const approvedSnap = await db.ref(`users/${pub.uid}/approvedLinks/${myUid}`).once("value");
    if (approvedSnap.exists()) {
      p.linkedUid = pub.uid;
      p.linkedHandle = pub.handle;
      p.isSelf = false;
      delete p.pendingLinkUid;
      delete p.pendingLinkHandle;
      delete p.pendingLinkPull;
      p.updatedAt = Date.now();
      if (pullAppearance) {
        if (pub.name) p.name = pub.name;
        if (pub.color) p.color = pub.color;
        if (pub.flag !== undefined) p.flag = pub.flag || "";
        if (pub.seed !== undefined) p.seed = pub.seed || "";
        if (pub.favDouble !== undefined) p.favDouble = pub.favDouble || "";
      }
      saveState();
      toast(`Linked ${p.name} to @${pub.handle}`, "em");
      syncPastMatchesToLinkedFriend(p.id, false);
      closeSheet();
      render();
      return;
    }

    // Send confirmation request to the other user's account
    await db.ref(`users/${pub.uid}/linkRequests/${myUid}`).set({
      fromUid: myUid,
      fromHandle: myHandle,
      fromName: myName,
      localPlayerId: p.id,
      localPlayerName: p.name,
      createdAt: Date.now()
    });

    p.pendingLinkUid = pub.uid;
    p.pendingLinkHandle = pub.handle;
    p.pendingLinkPull = !!pullAppearance;
    p.updatedAt = Date.now();
    saveState();
    watchPendingLinkApprovals();
    toast(`Link request sent to @${pub.handle} — waiting for confirmation`, "em");
    closeSheet();
    render();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function cancelPendingLinkRequest(playerId) {
  const p = state.players.find(x => x.id === playerId);
  if (!p || !p.pendingLinkUid) return;
  const targetUid = p.pendingLinkUid;
  const targetHandle = p.pendingLinkHandle || "";
  try {
    if (isSignedInAccount()) {
      const { db } = await ensureFirebaseApp();
      await db.ref(`users/${targetUid}/linkRequests/${ui.account.user.uid}`).remove().catch(() => {});
    }
  } catch (_) {}
  delete p.pendingLinkUid;
  delete p.pendingLinkHandle;
  delete p.pendingLinkPull;
  p.updatedAt = Date.now();
  saveState();
  watchPendingLinkApprovals();
  toast(`Cancelled link request to @${targetHandle}`, "am");
  closeSheet();
  render();
}

function stopPendingApprovalWatchers() {
  pendingApprovalUnsubs.forEach(fn => { try { fn(); } catch (_) {} });
  pendingApprovalUnsubs = [];
}

async function finalizeApprovedPendingPlayer(p) {
  if (!p || !p.pendingLinkUid) return;
  const targetUid = p.pendingLinkUid;
  const targetHandle = p.pendingLinkHandle || "";
  const pull = p.pendingLinkPull !== false;
  try {
    const { db } = await ensureFirebaseApp();
    const profSnap = await db.ref(`publicProfiles/${targetUid}`).once("value");
    const pub = profSnap.val() || {};
    p.linkedUid = targetUid;
    p.linkedHandle = pub.handle || targetHandle;
    p.isSelf = false;
    delete p.pendingLinkUid;
    delete p.pendingLinkHandle;
    delete p.pendingLinkPull;
    if (pull) {
      if (pub.name) p.name = pub.name;
      if (pub.color) p.color = pub.color;
      if (pub.flag !== undefined) p.flag = pub.flag || "";
      if (pub.seed !== undefined) p.seed = pub.seed || "";
      if (pub.favDouble !== undefined) p.favDouble = pub.favDouble || "";
    }
    p.updatedAt = Date.now();
    saveState();
    toast(`@${p.linkedHandle} confirmed your link request!`, "em");
    syncPastMatchesToLinkedFriend(p.id, false);
    watchPendingLinkApprovals();
    render();
  } catch (err) {
    console.error("Failed to finalize approved link:", err);
  }
}

async function syncPastMatchesToLinkedFriend(playerId, manual = false) {
  if (!isSignedInAccount()) {
    if (manual) toast("Sign in first to sync matches", "am");
    return;
  }
  const p = state.players.find(x => x.id === playerId);
  if (!p || !p.linkedUid || p.linkedUid === ui.account.user.uid) return;

  const x01Past = (state.completedMatches || [])
    .filter(m => Array.isArray(m.players) && m.players.some(pl => pl.id === playerId))
    .slice()
    .sort((a, b) => (a.completedAt || a.createdAt || 0) - (b.completedAt || b.createdAt || 0));

  const crkPast = (state.completedCricketMatches || [])
    .filter(m => Array.isArray(m.players) && m.players.some(pl => pl.id === playerId))
    .slice()
    .sort((a, b) => (a.completedAt || a.createdAt || 0) - (b.completedAt || b.createdAt || 0));

  const total = x01Past.length + crkPast.length;
  if (!total) {
    if (manual) toast(`No past completed matches found for ${p.name}`, "am");
    return;
  }

  for (const m of x01Past) {
    await deliverSharedMatchToLinkedFriends(m, "x01");
    queueGlobalEloForMatch(m);
  }
  for (const m of crkPast) {
    await deliverSharedMatchToLinkedFriends(m, "cricket");
  }
  await flushPendingFriendMatches();
  await flushPendingGlobalElo();

  toast(`Synced ${total} past match${total === 1 ? "" : "es"} to @${p.linkedHandle || p.name}`, "em");
  render();
}

async function checkPendingLinkStatus(playerId, silent = false) {
  const p = state.players.find(x => x.id === playerId);
  if (!p || !p.pendingLinkUid || !isSignedInAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    const myUid = ui.account.user.uid;
    const [appSnap, reqSnap] = await Promise.all([
      db.ref(`users/${p.pendingLinkUid}/approvedLinks/${myUid}`).once("value"),
      db.ref(`users/${p.pendingLinkUid}/linkRequests/${myUid}`).once("value")
    ]);
    if (appSnap.exists()) {
      await finalizeApprovedPendingPlayer(p);
      closeSheet();
    } else if (!reqSnap.exists()) {
      const h = p.pendingLinkHandle || "user";
      delete p.pendingLinkUid;
      delete p.pendingLinkHandle;
      delete p.pendingLinkPull;
      p.updatedAt = Date.now();
      saveState();
      watchPendingLinkApprovals();
      toast(`@${h} declined your link request`, "am");
      closeSheet();
      render();
    } else if (!silent) {
      toast(`Still waiting for @${p.pendingLinkHandle} to confirm`, "am");
    }
  } catch (err) {
    if (!silent) toast(friendlyAuthError(err), "cr");
  }
}

async function watchPendingLinkApprovals() {
  stopPendingApprovalWatchers();
  if (!isSignedInAccount()) return;
  const pendingPlayers = (state.players || []).filter(p => p.pendingLinkUid);
  if (!pendingPlayers.length) return;
  try {
    const { db } = await ensureFirebaseApp();
    const myUid = ui.account.user.uid;
    pendingPlayers.forEach(pl => {
      const pid = pl.id;
      const targetUid = pl.pendingLinkUid;
      const appRef = db.ref(`users/${targetUid}/approvedLinks/${myUid}`);
      const fn = (snap) => {
        if (snap.exists()) {
          const cur = state.players.find(x => x.id === pid);
          if (cur && cur.pendingLinkUid === targetUid) {
            finalizeApprovedPendingPlayer(cur);
          }
        }
      };
      appRef.on("value", fn);
      pendingApprovalUnsubs.push(() => appRef.off("value", fn));
    });
  } catch (_) {}
}

function stopLinkRequestListeners() {
  if (accountLinkReqUnsub) { try { accountLinkReqUnsub(); } catch (_) {} accountLinkReqUnsub = null; }
  if (accountApprovedUnsub) { try { accountApprovedUnsub(); } catch (_) {} accountApprovedUnsub = null; }
  stopPendingApprovalWatchers();
}

function startLinkRequestListeners(db, userId) {
  stopLinkRequestListeners();

  let initialReqLoad = true;
  const reqRef = db.ref(`users/${userId}/linkRequests`);
  const reqHandler = (snap) => {
    const val = snap.val();
    const list = val && typeof val === "object"
      ? Object.entries(val).map(([k, v]) => ({ id: k, ...(v || {}) })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      : [];
    const prevIds = new Set((ui.account.incomingLinkRequests || []).map(x => x.id));
    ui.account.incomingLinkRequests = list;
    if (!initialReqLoad) {
      const fresh = list.filter(x => !prevIds.has(x.id));
      if (fresh.length) {
        const who = fresh[0].fromHandle ? `@${fresh[0].fromHandle}` : (fresh[0].fromName || "Someone");
        toast(`${who} wants to link a guest player — confirm in Account`, "em");
      }
    }
    initialReqLoad = false;
    refreshAccountUI();
  };
  reqRef.on("value", reqHandler);
  accountLinkReqUnsub = () => reqRef.off("value", reqHandler);

  const appRef = db.ref(`users/${userId}/approvedLinks`);
  const appHandler = (snap) => {
    const val = snap.val();
    ui.account.approvedLinks = val && typeof val === "object"
      ? Object.entries(val).map(([k, v]) => ({ id: k, ...(v || {}) })).sort((a, b) => (b.approvedAt || 0) - (a.approvedAt || 0))
      : [];
    refreshAccountUI();
  };
  appRef.on("value", appHandler);
  accountApprovedUnsub = () => appRef.off("value", appHandler);

  watchPendingLinkApprovals();
}

async function approveLinkRequest(fromUid) {
  if (!isSignedInAccount() || !fromUid) return;
  const req = (ui.account.incomingLinkRequests || []).find(r => r.fromUid === fromUid || r.id === fromUid);
  try {
    const { db } = await ensureFirebaseApp();
    const myUid = ui.account.user.uid;
    await db.ref(`users/${myUid}/approvedLinks/${fromUid}`).set({
      fromUid,
      fromHandle: req?.fromHandle || "",
      fromName: req?.fromName || "Player",
      approvedAt: Date.now()
    });
    await db.ref(`users/${myUid}/linkRequests/${fromUid}`).remove();
    toast(`Approved link with ${req?.fromHandle ? "@" + req.fromHandle : (req?.fromName || "user")}`, "em");
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function declineLinkRequest(fromUid) {
  if (!isSignedInAccount() || !fromUid) return;
  const req = (ui.account.incomingLinkRequests || []).find(r => r.fromUid === fromUid || r.id === fromUid);
  try {
    const { db } = await ensureFirebaseApp();
    await db.ref(`users/${ui.account.user.uid}/linkRequests/${fromUid}`).remove();
    toast(`Declined request from ${req?.fromHandle ? "@" + req.fromHandle : (req?.fromName || "user")}`, "am");
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function revokeApprovedLink(fromUid) {
  if (!isSignedInAccount() || !fromUid) return;
  const item = (ui.account.approvedLinks || []).find(a => a.fromUid === fromUid || a.id === fromUid);
  try {
    const { db } = await ensureFirebaseApp();
    await db.ref(`users/${ui.account.user.uid}/approvedLinks/${fromUid}`).remove();
    toast(`Revoked access for ${item?.fromHandle ? "@" + item.fromHandle : (item?.fromName || "user")}`, "am");
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function refreshLinkedPlayerProfile(playerId) {
  const p = state.players.find(x => x.id === playerId);
  if (!p || !p.linkedUid) return;
  try {
    const { db } = await ensureFirebaseApp();
    const snap = await db.ref("publicProfiles/" + p.linkedUid).once("value");
    if (!snap.exists()) { toast("Official profile not found", "am"); return; }
    const pub = snap.val();
    p.linkedHandle = pub.handle || p.linkedHandle;
    if (pub.name) p.name = pub.name;
    if (pub.color) p.color = pub.color;
    p.flag = pub.flag || "";
    p.seed = pub.seed || "";
    p.favDouble = pub.favDouble || "";
    p.updatedAt = Date.now();
    saveState();
    toast(`Refreshed @${p.linkedHandle}`, "em");
    render();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

function unlinkPlayerFromOfficialAccount(playerId) {
  const p = state.players.find(x => x.id === playerId);
  if (!p) return;
  const wasSelf = isSignedInAccount() && p.linkedUid === ui.account.user.uid;
  delete p.linkedUid;
  delete p.linkedHandle;
  delete p.isSelf;
  p.updatedAt = Date.now();
  if (wasSelf && ui.account.profile && ui.account.profile.primaryPlayerId === p.id) {
    ui.account.profile.primaryPlayerId = "";
  }
  saveState();
  toast(`${p.name} is now a local guest`, "am");
  closeSheet();
  render();
}

function notifyMatchCompleted(completedMatch, matchType = "x01") {
  if (!completedMatch) return;
  if (isSignedInAccount()) {
    scheduleAccountSync(true);
    deliverSharedMatchToLinkedFriends(completedMatch, matchType);
    if (matchType === "x01") {
      const isOnlineGuest = !!(completedMatch.meta?.onlineRoom && completedMatch.meta.hostUid && completedMatch.meta.hostUid !== ui.account.user.uid);
      if (isOnlineGuest) {
        watchOnlineMatchGlobalEloResult(completedMatch);
      } else {
        queueGlobalEloForMatch(completedMatch);
      }
    }
  }
}

async function watchOnlineMatchGlobalEloResult(completedMatch) {
  if (!completedMatch || !completedMatch.id) return;
  try {
    const { db } = await ensureFirebaseApp();
    const ref = db.ref(`globalEloMatches/${completedMatch.id}`);
    const fn = (snap) => {
      if (!snap.exists()) return;
      ref.off("value", fn);
      const rec = snap.val();
      const stripEl = document.getElementById("match-complete-elo-strip");
      if (!stripEl || stripEl.dataset.matchId !== completedMatch.id) return;
      const gMap = ui.account?.globalEloMap || {};
      const g1 = gMap[rec.p1Uid] || { name: "Player 1", color: "#71e3ed", matches: 0 };
      const g2 = gMap[rec.p2Uid] || { name: "Player 2", color: "#9c85ff", matches: 0 };
      const provTarget = getProvisionalTarget();
      const prov1 = (g1.matches || 0) < provTarget;
      const prov2 = (g2.matches || 0) < provTarget;
      const reveal = canSeeUnrankedElo();
      stripEl.innerHTML = `
        <div class="card-title" style="margin-bottom:6px;"><span>Global Elo Rating</span><span class="pill pill-em">Official</span></div>
        <div class="grid-2 num">
          <div class="kpi-card" style="padding:7px 9px;">
            <div class="text-xs fw-bold" style="color:${g1.color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(g1.name)}</div>
            <div class="row-between mt-1">
              ${prov1 && !reveal ? `<span class="pill">Unranked</span><span class="text-xs muted">${g1.matches || 0}/${provTarget}</span>` : `<span class="fw-black" style="font-size:17px; font-family:var(--font-display);">${rec.p1Before} → ${rec.p1After}${prov1 ? "?" : ""}</span>${formatEloDeltaBadge(rec.p1Delta)}`}
            </div>
          </div>
          <div class="kpi-card" style="padding:7px 9px;">
            <div class="text-xs fw-bold" style="color:${g2.color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(g2.name)}</div>
            <div class="row-between mt-1">
              ${prov2 && !reveal ? `<span class="pill">Unranked</span><span class="text-xs muted">${g2.matches || 0}/${provTarget}</span>` : `<span class="fw-black" style="font-size:17px; font-family:var(--font-display);">${rec.p2Before} → ${rec.p2After}${prov2 ? "?" : ""}</span>${formatEloDeltaBadge(rec.p2Delta)}`}
            </div>
          </div>
        </div>
      `;
    };
    ref.on("value", fn);
    setTimeout(() => { try { ref.off("value", fn); } catch (_) {} }, 15000);
  } catch (_) {}
}

async function deliverSharedMatchToLinkedFriends(completedMatch, matchType) {
  if (!isSignedInAccount() || !completedMatch || !Array.isArray(completedMatch.players)) return;
  const myUid = ui.account.user.uid;
  const myHandle = ui.account.profile?.handle || "";
  const myName = ui.account.profile?.name || ui.account.user.displayName || "Player";

  const linkedFriends = [];
  completedMatch.players.forEach(mp => {
    const info = getPlayer(mp.id);
    if (info && info.linkedUid && info.linkedUid !== myUid) {
      linkedFriends.push({ targetUid: info.linkedUid, localPlayerId: mp.id, handle: info.linkedHandle || "" });
    }
  });
  if (!linkedFriends.length) return;

  const playersMeta = completedMatch.players.map(mp => {
    const info = getPlayer(mp.id);
    return {
      id: mp.id,
      name: info.name,
      color: info.color,
      flag: info.flag || "",
      seed: info.seed || "",
      linkedUid: info.linkedUid || "",
      linkedHandle: info.linkedHandle || ""
    };
  });

  const cleanCopy = JSON.parse(JSON.stringify(completedMatch));
  cleanCopy.undoStack = [];

  const pending = loadPendingInboxQueue();
  linkedFriends.forEach(fr => {
    const packet = {
      targetUid: fr.targetUid,
      matchId: completedMatch.id,
      record: {
        id: completedMatch.id,
        type: matchType,
        fromUid: myUid,
        fromHandle: myHandle,
        fromName: myName,
        recipientLocalId: fr.localPlayerId,
        sentAt: Date.now(),
        payload: JSON.stringify(cleanCopy),
        playersMeta: JSON.stringify(playersMeta)
      }
    };
    if (!pending.some(x => x.targetUid === packet.targetUid && x.matchId === packet.matchId)) {
      pending.push(packet);
    }
  });
  savePendingInboxQueue(pending);
  await flushPendingFriendMatches();
}

async function flushPendingFriendMatches() {
  if (!isSignedInAccount()) return;
  const queue = loadPendingInboxQueue();
  if (!queue.length) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  try {
    const { db } = await ensureFirebaseApp();
    const remaining = [];
    for (const item of queue) {
      try {
        await db.ref(`users/${item.targetUid}/inboxMatches/${item.matchId}`).set(item.record);
      } catch (err) {
        // If already exists (duplicate) drop it; otherwise keep for retry
        if (!/permission_denied/i.test(err?.message || "")) {
          remaining.push(item);
        }
      }
    }
    savePendingInboxQueue(remaining);
  } catch (_) {}
}

function stopInboxListener() {
  if (accountInboxUnsub) {
    try { accountInboxUnsub(); } catch (_) {}
    accountInboxUnsub = null;
  }
}

function startInboxListener(db, userId) {
  stopInboxListener();
  const ref = db.ref(`users/${userId}/inboxMatches`);
  const handler = async (snap) => {
    const val = snap.val();
    if (!val || typeof val !== "object") return;
    const entries = Object.entries(val);
    if (!entries.length) return;

    // Ensure recipient has a self player ID to map incoming matches into
    let selfPlayer = getSelfPlayer();
    if (!selfPlayer) {
      const p = ui.account.profile || {};
      selfPlayer = {
        id: p.primaryPlayerId || uid("p"),
        name: p.name || ui.account.user?.displayName || "Me",
        color: p.color || "#71e3ed",
        flag: p.flag || "",
        seed: p.seed || "",
        favDouble: p.favDouble || "",
        customCheckouts: p.customCheckouts || {},
        linkedUid: userId,
        linkedHandle: p.handle || "",
        isSelf: true,
        createdAt: Date.now()
      };
      state.players.unshift(selfPlayer);
      if (ui.account.profile) ui.account.profile.primaryPlayerId = selfPlayer.id;
    }

    let importedCount = 0;
    const senders = new Set();

    for (const [matchId, rec] of entries) {
      try {
        const matchObj = JSON.parse(rec.payload || "null");
        const metaList = JSON.parse(rec.playersMeta || "[]");
        if (!matchObj || !matchObj.id) continue;

        const targetList = rec.type === "cricket" ? state.completedCricketMatches : state.completedMatches;
        if (!targetList.some(m => m.id === matchObj.id)) {
          // Remap recipient's local player ID to their own selfPlayer.id
          if (rec.recipientLocalId && rec.recipientLocalId !== selfPlayer.id) {
            if (rec.type === "cricket") remapPlayerIdInCricketMatch(matchObj, rec.recipientLocalId, selfPlayer.id);
            else remapPlayerIdInX01Match(matchObj, rec.recipientLocalId, selfPlayer.id);
          }

          // Remap any opponent that is already linked in our local roster by linkedUid,
          // or add unknown opponents to archivedPlayers so names/colors display nicely
          (metaList || []).forEach(om => {
            if (!om || !om.id || om.id === rec.recipientLocalId) return;
            const localLinked = om.linkedUid
              ? state.players.find(p => p.linkedUid === om.linkedUid)
              : null;
            if (localLinked && localLinked.id !== om.id) {
              if (rec.type === "cricket") remapPlayerIdInCricketMatch(matchObj, om.id, localLinked.id);
              else remapPlayerIdInX01Match(matchObj, om.id, localLinked.id);
            } else if (!state.players.some(p => p.id === om.id) && !(state.archivedPlayers || []).some(p => p.id === om.id)) {
              state.archivedPlayers.push({
                id: om.id,
                name: om.name || "Opponent",
                color: om.color || "#9c85ff",
                flag: om.flag || "",
                seed: om.seed || "",
                linkedUid: om.linkedUid || "",
                linkedHandle: om.linkedHandle || ""
              });
            }
          });

          targetList.unshift(matchObj);
          targetList.sort((a, b) => (b.completedAt || b.createdAt || 0) - (a.completedAt || a.createdAt || 0));
          importedCount++;
          if (rec.fromHandle) senders.add("@" + rec.fromHandle);
          else if (rec.fromName) senders.add(rec.fromName);
        }

        // Remove processed inbox item
        await db.ref(`users/${userId}/inboxMatches/${matchId}`).remove().catch(() => {});
      } catch (err) {
        console.error("Failed to import inbox match:", err);
      }
    }

    if (importedCount > 0) {
      saveState();
      const fromText = senders.size ? ` from ${Array.from(senders).join(", ")}` : "";
      toast(`Synced ${importedCount} shared match${importedCount === 1 ? "" : "es"}${fromText}`, "em");
      render();
    }
  };
  ref.on("value", handler);
  accountInboxUnsub = () => ref.off("value", handler);
}

/* ============================================================================
   AUTH LIFECYCLE (BOOTSTRAP, SIGN IN, SIGN UP, GOOGLE, SIGN OUT)
   ============================================================================ */
async function onSignedInUser(fbUser) {
  if (typeof cloudReady !== "undefined") cloudReady = null;
  const { db } = await ensureFirebaseApp();
  const uid = fbUser.uid;

  ui.account.user = {
    uid,
    email: fbUser.email || "",
    displayName: fbUser.displayName || "",
    providerId: fbUser.providerData?.[0]?.providerId || "password"
  };
  const cachedMeta = loadAccountMeta();
  if (!ui.account.profile && cachedMeta.cachedProfile && cachedMeta.cachedProfile.uid === uid) {
    ui.account.profile = cachedMeta.cachedProfile;
  }
  ui.account.syncStatus = "syncing";
  ui.account.error = "";
  refreshAccountUI();

  try {
    const [profSnap, dataSnap, pubSnap] = await Promise.all([
      db.ref(`users/${uid}/profile`).once("value"),
      db.ref(`users/${uid}/syncData`).once("value"),
      db.ref(`publicProfiles/${uid}`).once("value")
    ]);

    let profile = profSnap.val();
    const pubLive = pubSnap.val();
    const pendingSignup = window.__pendingSignupProfile || null;
    window.__pendingSignupProfile = null;

    if (!profile) {
      const baseName = (pendingSignup?.name || fbUser.displayName || (fbUser.email ? fbUser.email.split("@")[0] : "") || "Player").slice(0, 22);
      const desiredHandle = pendingSignup?.handle || baseName;
      const handle = await claimUniqueHandle(db, uid, desiredHandle);
      profile = {
        uid,
        email: fbUser.email || "",
        handle,
        name: baseName,
        color: "#71e3ed",
        flag: "",
        seed: "",
        favDouble: "",
        customCheckouts: {},
        primaryPlayerId: "",
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await Promise.all([
        db.ref(`users/${uid}/profile`).set(profile),
        db.ref(`publicProfiles/${uid}`).set(buildPublicProfile(profile))
      ]);
    } else if (pubLive && typeof pubLive.handle === "string" && pubLive.handle !== profile.handle) {
      // Reconcile if an admin moderated this user's handle
      profile.handle = pubLive.handle;
      await db.ref(`users/${uid}/profile/handle`).set(profile.handle).catch(() => {});
    } else if (!profile.handle) {
      profile.handle = await claimUniqueHandle(db, uid, profile.name || fbUser.displayName || fbUser.email?.split("@")[0]);
      await Promise.all([
        db.ref(`users/${uid}/profile/handle`).set(profile.handle),
        db.ref(`publicProfiles/${uid}`).set(buildPublicProfile(profile))
      ]);
    }

    ui.account.profile = profile;

    // Prevent cross-account local data pollution when switching between different accounts in the same browser
    const meta = loadAccountMeta();
    const switchedAccount = !!(meta.lastAccountUid && meta.lastAccountUid !== uid);
    saveAccountMeta({
      lastAccountUid: uid,
      cachedProfile: {
        uid,
        handle: profile.handle || "",
        name: profile.name || "",
        color: profile.color || "#71e3ed",
        flag: profile.flag || "",
        avatarDataUrl: profile.avatarDataUrl || "",
        avatarEmoji: profile.avatarEmoji || "",
        primaryPlayerId: profile.primaryPlayerId || ""
      }
    });

    // Smart merge cloud syncData with local state (or replace cleanly if switching accounts)
    if (dataSnap.exists() && typeof dataSnap.val() === "string") {
      try {
        const cloudObj = JSON.parse(dataSnap.val());
        if (switchedAccount) {
          state.players = Array.isArray(cloudObj.players) && cloudObj.players.length ? cloudObj.players : defaultState().players;
          state.archivedPlayers = Array.isArray(cloudObj.archivedPlayers) ? cloudObj.archivedPlayers : [];
          state.completedMatches = Array.isArray(cloudObj.completedMatches) ? cloudObj.completedMatches : [];
          state.completedCricketMatches = Array.isArray(cloudObj.completedCricketMatches) ? cloudObj.completedCricketMatches : [];
          state.practiceHistory = Array.isArray(cloudObj.practiceHistory) ? cloudObj.practiceHistory : [];
          state.tournaments = Array.isArray(cloudObj.tournaments) ? cloudObj.tournaments : [];
          state.savedMatches = Array.isArray(cloudObj.savedMatches) ? cloudObj.savedMatches : [];
          state.savedCricketMatches = Array.isArray(cloudObj.savedCricketMatches) ? cloudObj.savedCricketMatches : [];
          state.deletedLiveMatchIds = Array.isArray(cloudObj.deletedLiveMatchIds) ? cloudObj.deletedLiveMatchIds : [];
          state.koth = null;
          if (typeof resetPlayerSelections === "function") resetPlayerSelections();
        } else {
          mergeLocalAndCloudState(cloudObj);
        }
      } catch (e) {
        console.error("Failed to parse cloud syncData:", e);
      }
    } else if (switchedAccount) {
      const fresh = defaultState();
      state.players = fresh.players;
      state.archivedPlayers = [];
      state.completedMatches = [];
      state.completedCricketMatches = [];
      state.practiceHistory = [];
      state.tournaments = [];
      state.savedMatches = [];
      state.savedCricketMatches = [];
      state.koth = null;
      if (typeof resetPlayerSelections === "function") resetPlayerSelections();
    }

    // Ensure self player link if primaryPlayerId already exists in merged players
    if (profile.primaryPlayerId) {
      const sp = state.players.find(p => p.id === profile.primaryPlayerId);
      if (sp) {
        sp.linkedUid = uid;
        sp.linkedHandle = profile.handle;
        sp.isSelf = true;
      }
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    await ensureMyGlobalEloProfile(db, profile).catch(() => {});
    startGlobalEloListener(db);
    startLiveSyncListener(db, uid);
    startInboxListener(db, uid);
    startLinkRequestListeners(db, uid);
    await syncAccountNow(false);

    // If user hasn't claimed a local guest player as "Me" yet, offer picker when Account sheet is open or just signed in
    if (!getSelfPlayer() && window.__justSignedInExplicitly) {
      window.__justSignedInExplicitly = false;
      openClaimSelfSheet();
    } else {
      window.__justSignedInExplicitly = false;
      if (accountSheetOpen) openAccountSheet();
      render();
    }
  } catch (err) {
    console.error("Account load error:", err);
    ui.account.syncStatus = "error";
    ui.account.error = friendlyAuthError(err);
    refreshAccountUI();
  }
}

function initAccountSystem() {
  if (ui.tv.isTVMode) return;
  const meta = loadAccountMeta();
  ui.account.lastSyncedAt = meta.lastSyncedAt || 0;
  ui.account.pendingSync = !!meta.pendingSync;
  ui.account.showUnrankedElo = !!meta.showUnrankedElo;

  window.addEventListener("online", () => {
    if (isSignedInAccount() && (ui.account.pendingSync || ui.account.syncStatus === "offline")) {
      syncAccountNow(false);
    }
  });
  window.addEventListener("offline", () => {
    if (isSignedInAccount()) {
      ui.account.syncStatus = "offline";
      refreshAccountUI();
    }
  });

  ensureFirebaseApp().then(({ auth, db }) => {
    auth.getRedirectResult().catch(() => {});
    startGlobalEloListener(db);
    auth.onAuthStateChanged(fbUser => {
      ui.account.ready = true;
      if (fbUser && !fbUser.isAnonymous) {
        onSignedInUser(fbUser);
      } else {
        stopLiveSyncListener();
        stopInboxListener();
        stopLinkRequestListeners();
        ui.account.user = null;
        ui.account.profile = null;
        ui.account.incomingLinkRequests = [];
        ui.account.approvedLinks = [];
        ui.account.syncStatus = "guest";
        ui.account.error = "";
        refreshAccountUI();
      }
    });
  }).catch(() => {
    ui.account.ready = true;
    ui.account.syncStatus = "guest";
  });
}

async function submitEmailAuth(mode) {
  const email = (document.getElementById("acc-email")?.value || "").trim();
  const pass = document.getElementById("acc-pass")?.value || "";
  const name = (document.getElementById("acc-name")?.value || "").trim();
  const handle = cleanHandle(document.getElementById("acc-handle")?.value || "");

  if (!email || !pass) { toast("Enter email and password", "am"); return; }
  if (mode === "signup" && pass.length < 6) { toast("Password must be at least 6 characters", "am"); return; }

  ui.account.busy = true;
  ui.account.error = "";
  openAccountSheet();

  try {
    const { auth } = await ensureFirebaseApp();
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    window.__justSignedInExplicitly = true;
    if (mode === "signup") {
      window.__pendingSignupProfile = { name, handle };
      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      if (name && cred.user) {
        await cred.user.updateProfile({ displayName: name }).catch(() => {});
      }
      toast("Account created", "em");
    } else {
      await auth.signInWithEmailAndPassword(email, pass);
      toast("Signed in", "em");
    }
  } catch (err) {
    window.__justSignedInExplicitly = false;
    window.__pendingSignupProfile = null;
    ui.account.error = friendlyAuthError(err);
    toast(ui.account.error, "cr");
  } finally {
    ui.account.busy = false;
    if (accountSheetOpen) openAccountSheet();
  }
}

async function signInWithGoogleAccount() {
  if (window.location.protocol === "file:") {
    ui.account.error = "Google Sign-In requires https:// (veight.dev) or localhost. Open the live site or use Email/Password.";
    toast(ui.account.error, "am");
    if (accountSheetOpen) openAccountSheet();
    return;
  }

  ui.account.busy = true;
  ui.account.error = "";
  openAccountSheet();

  try {
    const { auth } = await ensureFirebaseApp();
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    window.__justSignedInExplicitly = true;
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await auth.signInWithPopup(provider);
    toast("Signed in with Google", "em");
  } catch (err) {
    if (err?.code === "auth/popup-blocked") {
      try {
        const { auth } = await ensureFirebaseApp();
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        await auth.signInWithRedirect(provider);
        return;
      } catch (redErr) {
        err = redErr;
      }
    }
    window.__justSignedInExplicitly = false;
    ui.account.error = friendlyAuthError(err);
    if (err?.code !== "auth/popup-closed-by-user") toast(ui.account.error, "cr");
  } finally {
    ui.account.busy = false;
    if (accountSheetOpen) openAccountSheet();
  }
}

async function sendAccountPasswordReset() {
  const email = (document.getElementById("acc-email")?.value || "").trim();
  if (!email) { toast("Enter your email first", "am"); return; }
  try {
    const { auth } = await ensureFirebaseApp();
    await auth.sendPasswordResetEmail(email);
    toast("Password reset email sent", "em");
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function signOutOfficialAccount() {
  try {
    const { auth } = await ensureFirebaseApp();
    stopLiveSyncListener();
    stopInboxListener();
    stopLinkRequestListeners();
    clearTimeout(accountSyncTimer);
    await auth.signOut();
    if (typeof cloudReady !== "undefined") cloudReady = null;
    saveAccountMeta({ cachedProfile: null });
    ui.account.user = null;
    ui.account.profile = null;
    ui.account.incomingLinkRequests = [];
    ui.account.approvedLinks = [];
    ui.account.syncStatus = "guest";
    ui.account.error = "";
    toast("Signed out — local data kept in guest mode", "am");
    closeSheet();
    render();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function saveAccountHandle() {
  if (!isSignedInAccount() || !ui.account.profile) return;
  const raw = document.getElementById("acc-edit-handle")?.value || "";
  const wanted = cleanHandle(raw);
  if (wanted.length < 3) { toast("Handle must be 3–20 letters/numbers", "am"); return; }
  try {
    const { db } = await ensureFirebaseApp();
    const uid = ui.account.user.uid;
    const oldHandle = ui.account.profile.handle || "";
    const finalHandle = await claimUniqueHandle(db, uid, wanted, oldHandle);
    ui.account.profile.handle = finalHandle;
    ui.account.profile.updatedAt = Date.now();
    const sp = getSelfPlayer();
    if (sp) sp.linkedHandle = finalHandle;
    await Promise.all([
      db.ref(`users/${uid}/profile`).set(ui.account.profile),
      db.ref(`publicProfiles/${uid}`).set(buildPublicProfile(ui.account.profile)),
      ensureMyGlobalEloProfile(db, ui.account.profile)
    ]);
    saveState();
    toast(`Handle updated to @${finalHandle}`, "em");
    openAccountSheet();
    render();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

function claimLocalPlayerAsSelf(localPlayerId) {
  if (!isSignedInAccount() || !ui.account.profile) return;
  const userId = ui.account.user.uid;
  const profile = ui.account.profile;
  const existingSelf = getSelfPlayer();

  if (localPlayerId === "__new__") {
    const np = {
      id: profile.primaryPlayerId || uid("p"),
      name: profile.name || "Player",
      color: profile.color || "#71e3ed",
      flag: profile.flag || "",
      seed: profile.seed || "",
      favDouble: profile.favDouble || "",
      customCheckouts: profile.customCheckouts || {},
      linkedUid: userId,
      linkedHandle: profile.handle || "",
      isSelf: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.players.unshift(np);
    profile.primaryPlayerId = np.id;
    saveState();
    syncAccountNow(false);
    toast(`Created your player profile (${np.name})`, "em");
    closeSheet();
    render();
    return;
  }

  const chosen = state.players.find(p => p.id === localPlayerId);
  if (!chosen) return;

  if (existingSelf && existingSelf.id !== chosen.id) {
    // Merge local guest history into existing official self player!
    remapPlayerIdEverywhere(chosen.id, existingSelf.id);
    state.players = state.players.filter(p => p.id !== chosen.id);
    existingSelf.linkedUid = userId;
    existingSelf.linkedHandle = profile.handle || "";
    existingSelf.isSelf = true;
    existingSelf.updatedAt = Date.now();
    profile.primaryPlayerId = existingSelf.id;
    toast(`Merged ${chosen.name} into ${existingSelf.name}`, "em");
  } else {
    chosen.linkedUid = userId;
    chosen.linkedHandle = profile.handle || "";
    chosen.isSelf = true;
    chosen.updatedAt = Date.now();
    profile.primaryPlayerId = chosen.id;
    profile.name = chosen.name;
    profile.color = chosen.color;
    profile.flag = chosen.flag || "";
    profile.seed = chosen.seed || "";
    profile.favDouble = chosen.favDouble || "";
    profile.customCheckouts = chosen.customCheckouts || {};
    toast(`Linked ${chosen.name} as your official profile`, "em");
  }

  saveState();
  syncAccountNow(false);
  closeSheet();
  render();
}

/* ============================================================================
   UI SHEETS (ACCOUNT, CLAIM LOCAL GUEST, LINK FRIEND)
   ============================================================================ */
function refreshAccountUI() {
  if (!ui.tv.isTVMode && !getActiveMatch() && !getActiveCricket() && !ui.practice.active && !ui.bullUp) {
    renderDefaultHeader();
  }
  if (accountSheetOpen && document.getElementById("account-sheet-marker")) {
    openAccountSheet();
  }
}

function formatSyncTime(ts) {
  if (!ts) return "Never";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 10) return "Just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function openAccountSheet() {
  accountSheetOpen = true;
  const a = ui.account;
  const onFile = isFileProtocol();

  if (isSignedInAccount()) {
    const p = a.profile || {};
    const selfPlayer = getSelfPlayer();
    const unlinkedGuests = state.players.filter(pl => !pl.linkedUid && !pl.pendingLinkUid);
    const linkedFriends = state.players.filter(pl => pl.linkedUid && pl.linkedUid !== a.user.uid);
    const incomingReqs = a.incomingLinkRequests || [];
    const approvedList = a.approvedLinks || [];
    const statusPill =
      a.syncStatus === "syncing" ? `<span class="pill pill-am">Syncing…</span>` :
      a.syncStatus === "synced"  ? `<span class="pill pill-em">Synced · ${formatSyncTime(a.lastSyncedAt)}</span>` :
      a.syncStatus === "offline" ? `<span class="pill pill-am">Offline (queued)</span>` :
      a.syncStatus === "error"   ? `<span class="pill pill-cr">Sync error</span>` :
                                   `<span class="pill">Connected</span>`;

    openSheet(`
      <div id="account-sheet-marker"></div>
      <div class="sheet-title">
        <span>${uiIcon("settings", 16)} Settings &amp; Account</span>
        <button class="icon-btn" onclick="accountSheetOpen=false; closeSheet()">${uiIcon("close", 15)}</button>
      </div>

      ${typeof renderAppSettingsCardHTML === "function" ? renderAppSettingsCardHTML("openAccountSheet()") : ""}

      ${incomingReqs.length ? `
        <div class="card" style="border-color:var(--amber-bd);">
          <div class="card-title">
            <span style="color:var(--amber-text);">Pending Link Requests</span>
            <span class="pill pill-am">${incomingReqs.length}</span>
          </div>
          ${incomingReqs.map(r => `
            <div class="order-item" style="flex-direction:column; align-items:stretch; gap:8px;">
              <div>
                <div class="fw-bold text-sm">${esc(r.fromName || "Player")} ${r.fromHandle ? `<span class="muted">(@${esc(r.fromHandle)})</span>` : ""}</div>
                <div class="text-xs muted">Wants to link their guest player <strong>${esc(r.localPlayerName || "Guest")}</strong> to your account so matches they score sync to your stats.</div>
              </div>
              <div class="grid-2">
                <button class="btn btn-xs btn-primary" onclick="approveLinkRequest('${esc(r.fromUid || r.id)}')">Confirm Link</button>
                <button class="btn btn-xs btn-danger" onclick="declineLinkRequest('${esc(r.fromUid || r.id)}')">Decline</button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      <div class="card">
        <div class="row-between mb-1">
          <div>
            <div class="fw-black" style="font-size:16px;">${esc(p.name || a.user.displayName || "Player")}</div>
            <div class="text-xs muted">${esc(a.user.email || "")}</div>
          </div>
          ${statusPill}
        </div>
        ${a.error ? `<div class="text-xs mt-1" style="color:var(--crimson-text);">${esc(a.error)}</div>` : ""}
        <div class="divider"></div>
        <label class="field-label">Your Handle (friends use this to link matches to you)</label>
        <div class="row mb-2" style="gap:6px;">
          <input class="input" id="acc-edit-handle" value="${esc(p.handle || "")}" placeholder="yourhandle" maxlength="20">
          <button class="btn btn-sm" onclick="saveAccountHandle()">Save</button>
        </div>
        ${p.handle ? `
          <div class="grid-2">
            <button class="btn btn-xs btn-primary" onclick="accountSheetOpen=false; openPublicProfile('${a.user.uid}')">${uiIcon("user", 12)} My Profile</button>
            <button class="btn btn-xs btn-ghost" onclick="openMyLinkQRSheet()">Link QR (@${esc(p.handle)})</button>
          </div>
        ` : `<button class="btn btn-xs btn-primary btn-block" onclick="accountSheetOpen=false; openPublicProfile('${a.user.uid}')">${uiIcon("user", 12)} View / Edit My Profile</button>`}
      </div>

      <div class="card">
        <div class="card-title">
          <span>Your Player Slot</span>
          ${selfPlayer ? `<span class="pill pill-em">Linked</span>` : `<span class="pill pill-am">Not linked</span>`}
        </div>
        ${selfPlayer ? `
          <div class="order-item" style="border-left:3px solid ${selfPlayer.color}; margin-bottom:8px;">
            <div class="row">
              <span class="dot" style="background:${selfPlayer.color};"></span>
              <div>
                <div class="fw-bold text-sm">${esc(selfPlayer.name)}</div>
                <div class="text-xs muted">@${esc(p.handle || "")} · Stats &amp; Elo synced</div>
              </div>
            </div>
            <button class="btn btn-xs btn-ghost" onclick="accountSheetOpen=false; openPlayerEditor('${selfPlayer.id}')">Edit</button>
          </div>
          ${unlinkedGuests.length ? `<button class="btn btn-xs btn-ghost btn-block" onclick="openClaimSelfSheet()">Merge a local guest player into ${esc(selfPlayer.name)}</button>` : ""}
        ` : `
          <div class="text-xs muted mb-2">Pick which local player on this device is you so your past matches &amp; stats sync under your official account.</div>
          <button class="btn btn-sm btn-primary btn-block" onclick="openClaimSelfSheet()">Link Local Player as Me</button>
        `}
      </div>

      ${approvedList.length ? `
        <div class="card">
          <div class="card-title">
            <span>Approved Scorers</span>
            <span class="pill pill-em">${approvedList.length}</span>
          </div>
          <div class="text-xs muted mb-2">These accounts can sync matches they score for you directly to your stats.</div>
          ${approvedList.map(al => `
            <div class="order-item">
              <div>
                <div class="fw-bold text-sm">${esc(al.fromName || "Player")}</div>
                <div class="text-xs muted">${al.fromHandle ? "@" + esc(al.fromHandle) : "Official account"}</div>
              </div>
              <button class="btn btn-xs btn-danger" onclick="revokeApprovedLink('${esc(al.fromUid || al.id)}')">Revoke</button>
            </div>
          `).join("")}
        </div>
      ` : ""}

      <div class="card">
        <div class="card-title">
          <span>What Syncs Online</span>
          <span class="pill pill-sky">${linkedFriends.length} friend${linkedFriends.length === 1 ? "" : "s"} linked</span>
        </div>
        <div class="text-xs muted mb-2">
          <strong>Cloud:</strong> Profile, roster, finished X01 &amp; Cricket matches, practice history, tournaments, and matches played on friends' devices.<br>
          <strong>Local only:</strong> In-progress matches, undo history, keypad &amp; TV preferences.
        </div>
        <div class="grid-2 ${isAdminAccount() ? "mb-2" : ""}">
          <button class="btn btn-sm btn-primary" onclick="syncAccountNow(true)" ${a.syncStatus === "syncing" ? "disabled" : ""}>${uiIcon("cloud", 14)} Sync Now</button>
          <button class="btn btn-sm btn-danger" onclick="signOutOfficialAccount()">${uiIcon("logout", 14)} Sign Out</button>
        </div>
        ${isAdminAccount() ? `
          <div class="grid-2">
            <button class="btn btn-xs btn-amber" onclick="accountSheetOpen=false; openAdminPanel()">🛠️ Admin Panel</button>
            <button class="btn btn-xs btn-ghost" onclick="confirmRecalculateGlobalElo()">${uiIcon("rotateCcw", 12)} Recalc Elo</button>
          </div>
        ` : ""}
      </div>
      <div class="text-xs muted num" style="text-align:center; padding:8px 0 2px;">Veight Darts · v${APP_VERSION}</div>
    `);
    return;
  }

  // Guest view (Sign in / Create account)
  const isSignup = a.authMode === "signup";
  openSheet(`
    <div id="account-sheet-marker"></div>
    <div class="sheet-title">
      <span>${uiIcon("settings", 16)} Settings &amp; Account</span>
      <button class="icon-btn" onclick="accountSheetOpen=false; closeSheet()">${uiIcon("close", 15)}</button>
    </div>

    ${typeof renderAppSettingsCardHTML === "function" ? renderAppSettingsCardHTML("openAccountSheet()") : ""}

    <div class="card">
      <div class="row-between mb-1">
        <span class="fw-bold text-sm">Playing as Guest</span>
        <span class="pill">Local Only</span>
      </div>
      <div class="text-xs muted">
        No account required — everything already saves on this device. Sign in to sync finished matches, Elo, practice &amp; tournaments across devices, or let friends link matches to your profile.
      </div>
    </div>

    ${onFile ? `
      <div class="card" style="border-color:var(--amber-bd); background:var(--amber-bg);">
        <div class="text-xs" style="color:var(--amber-text);">
          <strong>Local file mode detected (file://):</strong> Firebase Sign-In requires running over HTTPS (your deployed site) or localhost. Guest mode continues to work offline.
        </div>
      </div>
    ` : ""}

    <div class="seg mb-2">
      <button class="seg-btn ${!isSignup ? "active-em" : ""}" onclick="ui.account.authMode='signin'; ui.account.error=''; openAccountSheet();">Sign In</button>
      <button class="seg-btn ${isSignup ? "active-em" : ""}" onclick="ui.account.authMode='signup'; ui.account.error=''; openAccountSheet();">Create Account</button>
    </div>

    <form class="card" onsubmit="event.preventDefault(); submitEmailAuth('${isSignup ? "signup" : "signin"}');">
      ${isSignup ? `
        <div class="grid-2 mb-2">
          <div>
            <label class="field-label">Display Name</label>
            <input class="input" id="acc-name" placeholder="e.g. Veight" maxlength="22">
          </div>
          <div>
            <label class="field-label">Handle (@)</label>
            <input class="input" id="acc-handle" placeholder="e.g. veight" maxlength="20">
          </div>
        </div>
      ` : ""}
      <label class="field-label">Email</label>
      <input class="input mb-2" id="acc-email" type="email" placeholder="you@example.com" autocomplete="email">
      <label class="field-label">Password</label>
      <input class="input mb-2" id="acc-pass" type="password" placeholder="${isSignup ? "At least 6 characters" : "Password"}" autocomplete="${isSignup ? "new-password" : "current-password"}">
      ${a.error ? `<div class="text-xs mb-2" style="color:var(--crimson-text);">${esc(a.error)}</div>` : ""}
      <button type="submit" class="btn btn-primary btn-block mb-2" ${a.busy ? "disabled" : ""}>
        ${a.busy ? "Please wait…" : (isSignup ? "Create Official Account" : "Sign In with Email")}
      </button>
      ${!isSignup ? `<button type="button" class="btn btn-xs btn-ghost btn-block mb-2" onclick="sendAccountPasswordReset()">Forgot password?</button>` : ""}
      <div class="divider"></div>
      <button type="button" class="btn btn-block" onclick="signInWithGoogleAccount()" ${a.busy ? "disabled" : ""}>
        Continue with Google
      </button>
    </form>
    <div class="text-xs muted num" style="text-align:center; padding:8px 0 2px;">Veight Darts · v${APP_VERSION}</div>
  `);
}

function openClaimSelfSheet() {
  if (!isSignedInAccount()) return;
  accountSheetOpen = false;
  const selfPlayer = getSelfPlayer();
  const candidates = state.players.filter(p => !p.linkedUid);

  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("link", 16)} ${selfPlayer ? "Merge Local Guest" : "Which Player Are You?"}</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="text-xs muted mb-2">
      ${selfPlayer
        ? `Pick a local guest player to merge into <strong>${esc(selfPlayer.name)}</strong>. All their past matches and practice sessions will move to your official profile.`
        : `Choose a local player on this device to link with <strong>@${esc(ui.account.profile?.handle || "")}</strong>, or create a new slot. You can skip this and do it later.`}
    </div>
    ${candidates.map(p => {
      const played = state.completedMatches.filter(m => m.players.some(x => x.id === p.id)).length;
      return `
        <div class="order-item" style="border-left:3px solid ${p.color}; cursor:pointer;" onclick="claimLocalPlayerAsSelf('${p.id}')">
          <div class="row">
            <span class="dot" style="background:${p.color};"></span>
            <div>
              <div class="fw-bold text-sm">${esc(p.name)}</div>
              <div class="text-xs muted num">${played} completed match${played === 1 ? "" : "es"}</div>
            </div>
          </div>
          <span class="pill pill-em">${selfPlayer ? "Merge" : "That's me"}</span>
        </div>
      `;
    }).join("")}
    ${!selfPlayer ? `
      <button class="btn btn-sm btn-primary btn-block mt-2" onclick="claimLocalPlayerAsSelf('__new__')">+ Create Fresh Player for @${esc(ui.account.profile?.handle || "me")}</button>
    ` : ""}
    <button class="btn btn-xs btn-ghost btn-block mt-1" onclick="closeSheet(); render();">Skip for now</button>
  `);
}

function openLinkGuestSheet(playerId) {
  const p = state.players.find(x => x.id === playerId);
  if (!p) return;
  accountSheetOpen = false;
  const isSelf = isSignedInAccount() && p.linkedUid === ui.account.user.uid;
  const signedIn = isSignedInAccount();

  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("link", 16)} ${p.linkedUid ? "Linked Official Account" : p.pendingLinkUid ? "Pending Confirmation" : "Link Guest to Account"}</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    ${p.linkedUid ? `
      <div class="card">
        <div class="row-between mb-1">
          <div class="row">
            <span class="dot" style="background:${p.color};"></span>
            <strong>${esc(p.name)}</strong>
          </div>
          <span class="pill ${isSelf ? "pill-em" : "pill-sky"}">${isSelf ? "YOU" : "@" + esc(p.linkedHandle || "linked")}</span>
        </div>
        <div class="text-xs muted mb-2">
          ${isSelf
            ? "This player is linked to your official account. Matches and practice sessions sync automatically."
            : `Confirmed link with <strong>@${esc(p.linkedHandle || "")}</strong>. Completed X01 &amp; Cricket matches played on this device automatically sync to their official account.`}
        </div>
        ${!isSelf ? `<button class="btn btn-sm btn-primary btn-block mb-2" onclick="syncPastMatchesToLinkedFriend('${p.id}', true)">${uiIcon("cloud", 14)} Sync Past Matches to @${esc(p.linkedHandle || "friend")}</button>` : ""}
        <div class="grid-2">
          <button class="btn btn-sm" onclick="refreshLinkedPlayerProfile('${p.id}')">Refresh Profile</button>
          <button class="btn btn-sm btn-danger" onclick="unlinkPlayerFromOfficialAccount('${p.id}')">Unlink</button>
        </div>
      </div>
    ` : p.pendingLinkUid ? `
      <div class="card" style="border-color:var(--amber-bd);">
        <div class="row-between mb-1">
          <div class="row">
            <span class="dot" style="background:${p.color};"></span>
            <strong>${esc(p.name)}</strong>
          </div>
          <span class="pill pill-am">Pending @${esc(p.pendingLinkHandle || "")}</span>
        </div>
        <div class="text-xs muted mb-2">
          Waiting for <strong>@${esc(p.pendingLinkHandle || "")}</strong> to open their <strong>Account</strong> sheet and confirm this link request. Once confirmed, matches will sync to their stats automatically.
        </div>
        <div class="grid-2">
          <button class="btn btn-sm btn-primary" onclick="checkPendingLinkStatus('${p.id}')">Check Status</button>
          <button class="btn btn-sm btn-danger" onclick="cancelPendingLinkRequest('${p.id}')">Cancel Request</button>
        </div>
      </div>
    ` : `
      <div class="card">
        <div class="text-xs muted mb-2">
          Send a link request to connect local guest <strong>${esc(p.name)}</strong> with an official account by their <strong>@handle</strong>. They must confirm it in their Account before matches sync to their stats.
        </div>
        ${!signedIn ? `
          <div class="text-xs mb-2" style="color:var(--amber-text);">
            Sign in to your account first so your friend can see who is requesting the link.
          </div>
          <button class="btn btn-primary btn-block" onclick="openAccountSheet()">${uiIcon("user", 14)} Sign In First</button>
        ` : `
          <form onsubmit="event.preventDefault(); linkPlayerToOfficialAccount('${p.id}', document.getElementById('link-handle-input').value, document.getElementById('link-pull-profile').checked);">
            <label class="field-label">Friend's Handle</label>
            <input class="input mb-2" id="link-handle-input" placeholder="@handle" maxlength="21">
            <label class="row text-xs muted mb-2" style="cursor:pointer;">
              <input type="checkbox" id="link-pull-profile" checked style="accent-color:var(--accent);">
              <span>Update name, color, flag &amp; fav double once confirmed</span>
            </label>
            <button type="submit" class="btn btn-primary btn-block">
              ${uiIcon("link", 14)} Send Link Request
            </button>
          </form>
        `}
      </div>
    `}
  `);
}

function buildMyLinkShareUrl(handle) {
  try {
    const u = new URL("index.html", window.location.href);
    u.search = "";
    u.hash = "";
    u.searchParams.set("link", cleanHandle(handle));
    return u.toString();
  } catch (_) {
    return `https://www.veight.dev/dartscorer/?link=${encodeURIComponent(cleanHandle(handle))}`;
  }
}

function openMyLinkQRSheet() {
  if (!isSignedInAccount() || !ui.account.profile?.handle) return;
  accountSheetOpen = false;
  const handle = ui.account.profile.handle;
  const url = buildMyLinkShareUrl(handle);
  let qrSvg = "";
  try {
    if (typeof qrcode === "function") {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      qrSvg = qr.createSvgTag({ cellSize: 4, margin: 2 });
    }
  } catch (_) {}

  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("link", 16)} Friend Link QR (@${esc(handle)})</span>
      <button class="icon-btn" onclick="openAccountSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="card" style="text-align:center;">
      <div class="text-xs muted mb-2">Have a friend scan this QR code at the oche to send you a link request for their guest player slot.</div>
      ${qrSvg ? `<div class="tv-qr-box">${qrSvg}</div>` : `<div class="pill pill-em mb-2">@${esc(handle)}</div>`}
      <div class="tv-url-row mt-2">
        <input class="input" id="my-link-url" value="${esc(url)}" readonly>
        <button class="btn btn-xs btn-primary" onclick="navigator.clipboard?.writeText(document.getElementById('my-link-url').value).then(()=>toast('Link copied','em')).catch(()=>toast('Copy failed','am'))">${uiIcon("copy", 12)} Copy</button>
      </div>
    </div>
    <button class="btn btn-sm btn-ghost btn-block" onclick="openAccountSheet()">← Back to Account</button>
  `);
}

function openIncomingLinkParamSheet(rawHandle) {
  const handle = cleanHandle(rawHandle);
  if (handle.length < 3) return;
  const guests = (state.players || []).filter(p => !p.linkedUid && !p.pendingLinkUid);
  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("link", 16)} Link @${esc(handle)}</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="text-xs muted mb-2">Pick which local guest player on your device should be linked to <strong>@${esc(handle)}</strong> (they will confirm it in their Account):</div>
    ${guests.length ? guests.map(p => `
      <div class="order-item" style="border-left:3px solid ${p.color}; cursor:pointer;" onclick="linkPlayerToOfficialAccount('${p.id}', '${esc(handle)}', true)">
        <div class="row"><span class="dot" style="background:${p.color};"></span><span class="fw-bold text-sm">${esc(p.name)}</span></div>
        <span class="pill pill-em">Send Request</span>
      </div>
    `).join("") : `
      <div class="card text-xs muted">All players on this device are already linked. Create a new player first, then link @${esc(handle)}.</div>
    `}
    <button class="btn btn-xs btn-ghost btn-block mt-1" onclick="closeSheet()">Cancel</button>
  `);
}

function confirmRecalculateGlobalElo() {
  if (!isAdminAccount()) return;
  openConfirm({
    title: "Recalculate Global Elo?",
    message: "This resets and replays all Global Rated 1v1 X01 matches on this device in chronological order using the current Elo formula (length, start score, In/Out rules, and placements).",
    confirmText: "Recalculate",
    onConfirm: recalculateGlobalEloFromHistory
  });
}

async function recalculateGlobalEloFromHistory() {
  if (!isAdminAccount()) return;
  const rated = (state.completedMatches || [])
    .filter(m => {
      if (!isRatedEloMatch(m)) return false;
      const iA = getPlayer(m.players[0].id);
      const iB = getPlayer(m.players[1].id);
      return !!(iA?.linkedUid && iB?.linkedUid && iA.linkedUid !== iB.linkedUid);
    })
    .slice()
    .sort((a, b) => (a.completedAt || a.createdAt || 0) - (b.completedAt || b.createdAt || 0));

  if (!rated.length) {
    toast("No Global Rated 1v1 X01 matches found to recalculate", "am");
    return;
  }

  try {
    const { db } = await ensureFirebaseApp();
    const myUid = ui.account.user.uid;
    const touchedUids = new Set();
    rated.forEach(m => {
      touchedUids.add(getPlayer(m.players[0].id).linkedUid);
      touchedUids.add(getPlayer(m.players[1].id).linkedUid);
    });

    // Reset touched players' globalElo records to 1000 / 0 matches
    const pubProfiles = {};
    for (const targetUid of touchedUids) {
      const snap = await db.ref(`publicProfiles/${targetUid}`).once("value");
      pubProfiles[targetUid] = snap.val() || {};
      const curSnap = await db.ref(`globalElo/${targetUid}`).once("value");
      const cur = curSnap.val() || {};
      await db.ref(`globalElo/${targetUid}`).set({
        uid: targetUid,
        handle: pubProfiles[targetUid].handle || cur.handle || "",
        name: pubProfiles[targetUid].name || cur.name || "Player",
        color: safeHexColor(pubProfiles[targetUid].color || cur.color, "#71e3ed"),
        flag: pubProfiles[targetUid].flag !== undefined ? (pubProfiles[targetUid].flag || "") : (cur.flag || ""),
        avatarDataUrl: safeAvatarDataUrl(pubProfiles[targetUid].avatarDataUrl !== undefined ? (pubProfiles[targetUid].avatarDataUrl || "") : (cur.avatarDataUrl || "")),
        avatarEmoji: pubProfiles[targetUid].avatarEmoji !== undefined ? (pubProfiles[targetUid].avatarEmoji || "") : (cur.avatarEmoji || ""),
        rating: ELO_START,
        peak: ELO_START,
        matches: 0,
        wins: 0,
        lastDelta: 0,
        lastMatchId: "",
        history: [],
        badges: Array.isArray(cur.badges) ? cur.badges : [],
        specialBadges: Array.isArray(cur.specialBadges) ? cur.specialBadges : [],
        updatedAt: Date.now()
      });
    }

    // Clear old globalEloMatches for these matches and replay chronologically
    let replayed = 0;
    for (const m of rated) {
      const pA = m.players[0];
      const pB = m.players[1];
      const infoA = getPlayer(pA.id);
      const infoB = getPlayer(pB.id);
      delete m.globalEloDelta;
      await db.ref(`globalEloMatches/${m.id}`).remove().catch(() => {});
      await processGlobalEloSubmission({
        uidA: infoA.linkedUid,
        uidB: infoB.linkedUid,
        handleA: infoA.linkedHandle || "",
        handleB: infoB.linkedHandle || "",
        nameA: infoA.name || "Player",
        nameB: infoB.name || "Player",
        match: m
      });
      replayed++;
    }

    saveState();
    toast(`Recalculated Global Elo across ${replayed} match${replayed === 1 ? "" : "es"}`, "em");
    if (accountSheetOpen) openAccountSheet();
    render();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}
