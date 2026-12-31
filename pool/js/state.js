"use strict";

/* ============================================================================
   STATE & LOCAL-FIRST PERSISTENCE
   Works offline immediately in localStorage with a default local club.
   When signed into Firebase, seamlessly syncs Cloud Firestore clubs.
   ============================================================================ */

const POOL_STORAGE_KEY = "veight_pool_state_v1";

function getCurrentSeason() {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${now.getFullYear()}-Q${q}`;
}

function genId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}${rand}`;
}

function genInviteCode(len = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function createDefaultLocalClub() {
  const clubId = "local_default";
  const m1 = genId("mem");
  const now = Date.now();
  return {
    id: clubId,
    name: "My Pool Club",
    inviteCode: genInviteCode(6),
    isLocal: true,
    createdBy: null,
    activeSeason: getCurrentSeason(),
    defaultRules: {
      pool: "wpa_8ball",
      snookerReds: 15
    },
    members: {
      [m1]: {
        id: m1,
        uid: null,
        displayName: "Me",
        avatarUrl: "",
        isGuest: true,
        isPlaceholder: true,
        claimCode: genInviteCode(6),
        role: "admin",
        stats: createEmptyAllStats(),
        updatedAt: now
      }
    },
    matches: [],
    h2h: {},
    auditLog: [],
    tournaments: []
  };
}

const appState = {
  theme: "midnight", // "midnight" (veight.dev default) | "oled" | "contrast"
  activeClubId: "local_default",
  clubs: {},
  activeSnooker: null,
  activeKiller: null,
  spectatingMatch: null,
  ui: {
    tab: "leaderboard", // leaderboard | feed | play | h2h | profile
    lbMode: "8ball",    // 8ball | 9ball | snooker | overall
    lbRankedOnly: false,
    seasonFilter: "all", // "all" | "2026-Q4" etc.
    h2hPlayerA: null,
    h2hPlayerB: null,
    profileMemberId: null,
    profileMode: "8ball",
    playSubView: "hub", // hub | pool_log | snooker_setup | killer_setup | tourney_setup | tourney_view
    activeTourneyId: null,
    poolDraft: null
  },
  cloud: {
    initialized: false,
    firestoreReady: false,
    user: null,
    userProfile: null,
    syncStatus: "offline", // offline | syncing | synced | error
    errorMsg: "",
    liveMatches: []
  }
};

function loadLocalState() {
  try {
    const raw = localStorage.getItem(POOL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.clubs && Object.keys(parsed.clubs).length > 0) {
        appState.clubs = parsed.clubs;
        appState.activeClubId = parsed.activeClubId && parsed.clubs[parsed.activeClubId]
          ? parsed.activeClubId
          : Object.keys(parsed.clubs)[0];
        if (parsed.theme && ["midnight", "oled", "contrast"].includes(parsed.theme)) {
          appState.theme = parsed.theme;
        } else {
          appState.theme = "midnight";
        }
        if (parsed.activeSnooker) appState.activeSnooker = parsed.activeSnooker;
        if (parsed.activeKiller) appState.activeKiller = parsed.activeKiller;
        if (parsed.ui) {
          appState.ui.lbMode = parsed.ui.lbMode || "8ball";
          appState.ui.lbRankedOnly = !!parsed.ui.lbRankedOnly;
          appState.ui.seasonFilter = parsed.ui.seasonFilter || "all";
        }
        applyTheme(appState.theme);
        return;
      }
    }
  } catch (err) {
    console.warn("Could not load local pool state:", err);
  }
  const defClub = createDefaultLocalClub();
  appState.clubs = { [defClub.id]: defClub };
  appState.activeClubId = defClub.id;
  applyTheme(appState.theme);
  saveLocalState();
}

function saveLocalState() {
  try {
    const toSave = {
      theme: appState.theme,
      activeClubId: appState.activeClubId,
      clubs: appState.clubs,
      activeSnooker: appState.activeSnooker,
      activeKiller: appState.activeKiller,
      ui: {
        lbMode: appState.ui.lbMode,
        lbRankedOnly: appState.ui.lbRankedOnly,
        seasonFilter: appState.ui.seasonFilter
      }
    };
    localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(toSave));
  } catch (err) {
    console.warn("Could not save local pool state:", err);
  }
}

function applyTheme(theme) {
  appState.theme = ["midnight", "oled", "contrast"].includes(theme) ? theme : "midnight";
  if (appState.theme === "midnight") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", appState.theme);
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content",
      appState.theme === "midnight" ? "#0b0e14" : "#000000"
    );
  }
}

function getActiveClub() {
  let club = appState.clubs[appState.activeClubId];
  if (!club) {
    const firstId = Object.keys(appState.clubs)[0];
    if (firstId) {
      appState.activeClubId = firstId;
      club = appState.clubs[firstId];
    } else {
      club = createDefaultLocalClub();
      appState.clubs[club.id] = club;
      appState.activeClubId = club.id;
    }
  }
  if (!club.members) club.members = {};
  if (!club.matches) club.matches = [];
  if (!club.h2h) club.h2h = {};
  if (!club.auditLog) club.auditLog = [];
  if (!club.tournaments) club.tournaments = [];
  return club;
}

function getClubMembersList(club) {
  const c = club || getActiveClub();
  return Object.values(c.members || {}).sort((a, b) =>
    (a.displayName || "").localeCompare(b.displayName || "")
  );
}

function getMemberById(memberId, club) {
  const c = club || getActiveClub();
  return (c.members && c.members[memberId]) || null;
}

function getMemberName(memberId, club) {
  const m = getMemberById(memberId, club);
  return m ? m.displayName : "Unknown";
}

function getAvailableSeasons(club) {
  const c = club || getActiveClub();
  const set = new Set([c.activeSeason || getCurrentSeason()]);
  for (const m of (c.matches || [])) {
    if (m.season) set.add(m.season);
  }
  return Array.from(set).sort().reverse();
}

/* Rebuild all member stats and H2H for a club from its completed matches */
function recalculateClub(club) {
  const c = club || getActiveClub();
  const { members, h2h } = recomputeClubStatsFromMatches(c.members, c.matches, "all");
  c.members = members;
  c.h2h = h2h;
  saveLocalState();
}

function addGuestMember(displayName) {
  const name = String(displayName || "").trim();
  if (!name) return null;
  const club = getActiveClub();
  const id = genId("mem");
  const member = {
    id,
    uid: null,
    displayName: name.slice(0, 28),
    avatarUrl: "",
    isGuest: true,
    claimCode: genInviteCode(6),
    role: "member",
    stats: createEmptyAllStats(),
    updatedAt: Date.now()
  };
  club.members[id] = member;
  club.auditLog.unshift({
    id: genId("aud"),
    at: Date.now(),
    action: "add_guest",
    by: appState.cloud.user?.displayName || "Local",
    summary: `Added guest player ${member.displayName}`
  });
  saveLocalState();
  if (typeof syncClubMemberToCloud === "function") syncClubMemberToCloud(club, member);
  return member;
}

function getMemberMatchCount(memberId, club) {
  const c = club || getActiveClub();
  return (c.matches || []).filter(m => (m.playerIds || []).includes(memberId)).length;
}

function getSignedInMember(club) {
  const c = club || getActiveClub();
  const uid = appState.cloud.user?.uid;
  if (!uid) return null;
  return Object.values(c.members || {}).find(m => m.uid === uid) || null;
}

/* Auto-links the signed-in user into the active club and cleans up untouched
   dummy placeholders ("Player 1", "Player 2", "Me") with 0 matches. */
function reconcileSignedInUserInClub(user, club) {
  if (!user) return;
  const c = club || getActiveClub();
  if (!c) return;

  const dummyNames = new Set(["Player 1", "Player 2", "Me"]);
  const existingLinked = Object.values(c.members || {}).find(m => m.uid === user.uid);

  // Remove untouched dummy guests that have 0 matches
  for (const m of Object.values(c.members || {})) {
    if (m.isGuest && (m.isPlaceholder || dummyNames.has(m.displayName)) && getMemberMatchCount(m.id, c) === 0) {
      delete c.members[m.id];
    }
  }

  if (existingLinked) {
    // Keep display name/avatar fresh if still blank
    if (!existingLinked.avatarUrl && user.photoURL) existingLinked.avatarUrl = user.photoURL;
    appState.ui.profileMemberId = existingLinked.id;
  } else if (c.isLocal) {
    const id = "u_" + user.uid.slice(0, 14);
    c.members[id] = {
      id,
      uid: user.uid,
      displayName: (user.displayName || "Player").slice(0, 28),
      avatarUrl: user.photoURL || "",
      isGuest: false,
      role: "admin",
      stats: createEmptyAllStats(),
      updatedAt: Date.now()
    };
    appState.ui.profileMemberId = id;
  }

  saveLocalState();
}

function deleteMemberById(memberId) {
  const club = getActiveClub();
  const m = club.members[memberId];
  if (!m) return false;
  const name = m.displayName;
  const matchCount = getMemberMatchCount(memberId, club);

  delete club.members[memberId];
  if (matchCount > 0) {
    club.matches = (club.matches || []).filter(mat => !(mat.playerIds || []).includes(memberId));
  }
  if (appState.ui.profileMemberId === memberId) appState.ui.profileMemberId = null;
  if (appState.ui.h2hPlayerA === memberId) appState.ui.h2hPlayerA = null;
  if (appState.ui.h2hPlayerB === memberId) appState.ui.h2hPlayerB = null;

  club.auditLog.unshift({
    id: genId("aud"),
    at: Date.now(),
    action: "delete_member",
    by: appState.cloud.user?.displayName || "Local",
    summary: `Removed player ${name}${matchCount > 0 ? ` (${matchCount} match${matchCount === 1 ? "" : "es"} removed)` : ""}`
  });

  recalculateClub(club);
  if (typeof deleteClubMemberFromCloud === "function") {
    deleteClubMemberFromCloud(club, memberId);
  }
  return true;
}

/* 1-tap claim of a guest profile by the currently signed-in user.
   If the user already has a linked slot in this club, merges the guest's
   historical matches into their slot and deletes the duplicate guest. */
async function claimGuestDirectly(guestId) {
  const user = appState.cloud.user;
  if (!user) {
    showToast("Sign in first to claim a guest profile.");
    openAccountSheet();
    return false;
  }
  const club = getActiveClub();
  const guest = club.members[guestId];
  if (!guest || !guest.isGuest) {
    showToast("This profile is already linked.");
    return false;
  }

  const existingMe = getSignedInMember(club);
  if (existingMe && existingMe.id !== guest.id) {
    // Reassign all matches from guest.id -> existingMe.id
    for (const mat of (club.matches || [])) {
      if (!(mat.playerIds || []).includes(guest.id)) continue;
      // Skip self-play matches if guest played against existingMe
      if (mat.playerIds.includes(existingMe.id)) continue;
      mat.playerIds = mat.playerIds.map(pid => pid === guest.id ? existingMe.id : pid);
      if (mat.winnerId === guest.id) mat.winnerId = existingMe.id;
      if (mat.score && guest.id in mat.score) {
        mat.score[existingMe.id] = mat.score[guest.id];
        delete mat.score[guest.id];
      }
      if (mat.eloDelta && guest.id in mat.eloDelta) {
        mat.eloDelta[existingMe.id] = mat.eloDelta[guest.id];
        delete mat.eloDelta[guest.id];
      }
      for (const f of (mat.details?.frames || [])) {
        if (f.winnerId === guest.id) f.winnerId = existingMe.id;
        if (f.breakerId === guest.id) f.breakerId = existingMe.id;
        if (f.snookerComebackWinnerId === guest.id) f.snookerComebackWinnerId = existingMe.id;
        for (const mapKey of ["points", "highBreaks", "breaks", "foulsConceded"]) {
          if (f[mapKey] && guest.id in f[mapKey]) {
            f[mapKey][existingMe.id] = f[mapKey][guest.id];
            delete f[mapKey][guest.id];
          }
        }
      }
      if (typeof syncCompletedMatchTransaction === "function") {
        syncCompletedMatchTransaction(club, mat);
      }
    }
    delete club.members[guest.id];
    if (typeof deleteClubMemberFromCloud === "function") {
      await deleteClubMemberFromCloud(club, guest.id);
    }
    recalculateClub(club);
    if (typeof syncClubMemberToCloud === "function") {
      await syncClubMemberToCloud(club, club.members[existingMe.id]);
    }
    appState.ui.profileMemberId = existingMe.id;
    showToast(`Merged "${guest.displayName}" into your profile!`);
    return true;
  }

  // Otherwise claim the guest slot directly
  guest.uid = user.uid;
  guest.isGuest = false;
  guest.isPlaceholder = false;
  guest.avatarUrl = user.photoURL || guest.avatarUrl || "";
  guest.updatedAt = Date.now();
  appState.ui.profileMemberId = guest.id;
  saveLocalState();
  if (typeof syncClubMemberToCloud === "function") {
    await syncClubMemberToCloud(club, guest);
  }
  showToast(`Claimed "${guest.displayName}"! All stats are now linked to you.`);
  return true;
}

function renameMember(memberId, newName) {
  const name = String(newName || "").trim();
  if (!name) return false;
  const club = getActiveClub();
  const m = club.members[memberId];
  if (!m) return false;
  const old = m.displayName;
  m.displayName = name.slice(0, 28);
  m.updatedAt = Date.now();
  club.auditLog.unshift({
    id: genId("aud"),
    at: Date.now(),
    action: "rename_member",
    by: appState.cloud.user?.displayName || "Local",
    summary: `Renamed ${old} -> ${m.displayName}`
  });
  saveLocalState();
  if (typeof syncClubMemberToCloud === "function") syncClubMemberToCloud(club, m);
  return true;
}

function recordCompletedMatch(matchInput) {
  const club = getActiveClub();
  const [pA, pB] = matchInput.playerIds || [];
  const mode = matchInput.mode;
  const match = {
    id: matchInput.id || genId("mat"),
    clubId: club.id,
    season: matchInput.season || club.activeSeason || getCurrentSeason(),
    mode,
    status: "completed",
    verified: false,
    verifiedBy: null,
    playerIds: matchInput.playerIds || [],
    winnerId: matchInput.winnerId || null,
    raceTo: matchInput.raceTo || 1,
    score: matchInput.score || {},
    eloDelta: {},
    playedAt: matchInput.playedAt || Date.now(),
    loggedBy: appState.cloud.user?.uid || "local",
    loggedByName: appState.cloud.user?.displayName || "Local",
    details: matchInput.details || {}
  };

  // Compute Elo delta immediately for 1v1 modes
  if (["8ball", "9ball", "snooker"].includes(mode) && pA && pB && club.members[pA] && club.members[pB]) {
    const sA = getMemberModeStats(club.members[pA], mode);
    const sB = getMemberModeStats(club.members[pB], mode);
    const eloRes = computeMatchElo(
      sA.elo, sB.elo,
      (sA.wins || 0) + (sA.losses || 0),
      (sB.wins || 0) + (sB.losses || 0),
      match.winnerId === pA,
      match.raceTo
    );
    match.eloBefore = { [pA]: sA.elo, [pB]: sB.elo };
    match.eloDelta = { [pA]: eloRes.deltaA, [pB]: eloRes.deltaB };
  }

  // Replace if already exists (e.g. completing a live match) else prepend
  const idx = club.matches.findIndex(m => m.id === match.id);
  if (idx >= 0) club.matches[idx] = match;
  else club.matches.unshift(match);

  recalculateClub(club);
  if (typeof syncCompletedMatchTransaction === "function") {
    syncCompletedMatchTransaction(club, match);
  }
  return match;
}

function toggleVerifyMatch(matchId) {
  const club = getActiveClub();
  const match = club.matches.find(m => m.id === matchId);
  if (!match) return;
  match.verified = !match.verified;
  match.verifiedBy = match.verified ? (appState.cloud.user?.displayName || "Club Member") : null;
  club.auditLog.unshift({
    id: genId("aud"),
    at: Date.now(),
    action: match.verified ? "verify_match" : "unverify_match",
    by: appState.cloud.user?.displayName || "Local",
    summary: `${match.verified ? "Confirmed" : "Unconfirmed"} ${match.mode} match (${getMemberName(match.playerIds[0])} vs ${getMemberName(match.playerIds[1])})`
  });
  saveLocalState();
  if (typeof syncMatchPatchToCloud === "function") {
    syncMatchPatchToCloud(club, match.id, { verified: match.verified, verifiedBy: match.verifiedBy });
  }
}

function deleteMatchById(matchId) {
  const club = getActiveClub();
  const idx = club.matches.findIndex(m => m.id === matchId);
  if (idx < 0) return false;
  const [removed] = club.matches.splice(idx, 1);
  const p0 = getMemberName(removed.playerIds?.[0], club);
  const p1 = getMemberName(removed.playerIds?.[1], club);
  club.auditLog.unshift({
    id: genId("aud"),
    at: Date.now(),
    action: "delete_match",
    by: appState.cloud.user?.displayName || "Local",
    summary: `Deleted ${removed.mode} match: ${p0} vs ${p1} (${removed.score?.[removed.playerIds?.[0]] ?? 0}-${removed.score?.[removed.playerIds?.[1]] ?? 0})`
  });
  recalculateClub(club);
  if (typeof deleteMatchFromCloud === "function") {
    deleteMatchFromCloud(club, removed.id);
  }
  return true;
}

function getNemesisAndFavorite(memberId, club) {
  const c = club || getActiveClub();
  const h2hEntries = Object.values(c.h2h || {}).filter(h => (h.players || []).includes(memberId));
  let nemesis = null;
  let favorite = null;

  for (const h of h2hEntries) {
    const oppId = h.players[0] === memberId ? h.players[1] : h.players[0];
    const wins = h.total?.[memberId] || 0;
    const losses = h.total?.[oppId] || 0;
    const total = wins + losses;
    if (total < 3) continue;
    const winPct = wins / total;
    if (!nemesis || winPct < nemesis.winPct || (winPct === nemesis.winPct && total > nemesis.total)) {
      nemesis = { oppId, wins, losses, total, winPct };
    }
    if (!favorite || winPct > favorite.winPct || (winPct === favorite.winPct && total > favorite.total)) {
      favorite = { oppId, wins, losses, total, winPct };
    }
  }
  return { nemesis, favorite };
}
