"use strict";

/* ============================================================================
   1. CONSTANTS, STORAGE & INITIAL STATE
   ============================================================================ */
const APP_VERSION = "2.14.0";
const STORAGE_KEY = "ochepro_state_v4";
const UI_PREFS_KEY = "ochepro_ui_prefs_v1";
const ACCOUNT_META_KEY = "ochepro_account_meta_v1";
const PENDING_INBOX_KEY = "ochepro_pending_inbox_v1";
const PENDING_GLOBAL_ELO_KEY = "ochepro_pending_global_elo_v1";
const TV_STORAGE_KEY = "ochepro_tv_live_v1";
const TV_CHANNEL_NAME = "ochepro_tv_channel_v1";
const TV_HOST_ROOM_KEY = "ochepro_tv_host_room_v1";
const TV_ROOM_CODE_LEN = 5;

const PLAYER_COLORS = [
  "#71e3ed", "#9c85ff", "#e0b94d", "#e88a77", "#6fc095",
  "#ee9a5e", "#6ea8fe", "#e382b0", "#9ed979", "#c4b6ff"
];

const UI_ICONS = {
  tv:       '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/>',
  stats:    '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  undo:     '<path d="M3 10h11a5 5 0 0 1 0 10H9"/><path d="M7 6 3 10l4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.74 0-1.25.4-1.51 1z"/>',
  target:   '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  trophy:   '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.8 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.2.6 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0V2z"/>',
  radio:    '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5M19.1 4.9c3.9 3.9 3.9 10.3 0 14.2"/><circle cx="12" cy="12" r="2"/>',
  close:    '<path d="M18 6 6 18M6 6l12 12"/>',
  expand:   '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  share:    '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
  copy:     '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  repeat:   '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  image:    '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  sliders:  '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  list:     '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  trend:    '<path d="M22 7 13.5 15.5l-5-5L2 17"/><path d="M16 7h6v6"/>',
  clock:    '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt:     '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 15h8"/>',
  prev:     '<path d="m15 18-6-6 6-6"/>',
  next:     '<path d="m9 18 6-6-6-6"/>',
  check:       '<path d="M20 6 9 17l-5-5"/>',
  chevronUp:   '<path d="m18 15-6-6-6 6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  rotateCcw:   '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  user:        '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  cloud:       '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  link:        '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  logout:      '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>'
};

function uiIcon(name, size = 14) {
  const path = UI_ICONS[name];
  if (!path) return "";
  return `<svg class="ui-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

const HUD_STAT_CARDS = [
  { id: "avg",      icon: "trend",  label: "Averages",       title: "MATCH / SET / LEG AVERAGES" },
  { id: "winprob",  icon: "bolt",   label: "Win Prob",       title: "LIVE WIN PROBABILITY" },
  { id: "first9",   icon: "bolt",   label: "First 9",        title: "FIRST 9 & SCORING AVG" },
  { id: "checkout", icon: "target", label: "Checkouts",      title: "CHECKOUT % & HIGH FINISH" },
  { id: "tons",     icon: "stats",  label: "100+ Counts",    title: "100+ / 140+ / 180" },
  { id: "bands",    icon: "list",   label: "Visit Bands",    title: "SCORING BANDS & BUSTS" },
  { id: "leg",      icon: "clock",  label: "Leg Pace",       title: "DARTS PER LEG" },
  { id: "throw",    icon: "repeat", label: "Holds / Breaks", title: "HOLDS & BREAKS" },
  { id: "darts",    icon: "target", label: "Beds Hit",       title: "TREBLES, DOUBLES & BULLS" },
  { id: "recent",   icon: "list",   label: "Recent Visits",  title: "LAST 5 VISITS" },
  { id: "leglog",   icon: "clock",  label: "Leg Log",        title: "COMPLETED LEGS" }
];

// Shared normalized geometry constants (radius 1.0 = edge of surround)
const SEG_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R_INNER_BULL = 0.052;
const R_OUTER_BULL = 0.118;
const R_TREBLE_IN  = 0.432;
const R_TREBLE_OUT = 0.506;
const R_DOUBLE_IN  = 0.720;
const R_DOUBLE_OUT = 0.794;
const R_NUM_RING   = 0.896;

function uid(prefix = "id") {
  return prefix + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function defaultState() {
  return {
    players: [
      { id: "p_1", name: "Player 1", color: "#71e3ed", createdAt: Date.now() },
      { id: "p_2", name: "Player 2", color: "#9c85ff", createdAt: Date.now() }
    ],
    archivedPlayers: [],
    savedMatches: [],
    completedMatches: [],
    savedCricketMatches: [],
    completedCricketMatches: [],
    deletedLiveMatchIds: [],
    savedPartyGame: null,
    tournaments: [],
    practiceHistory: [],
    koth: null
  };
}

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        players: Array.isArray(parsed.players) && parsed.players.length ? parsed.players : defaultState().players,
        archivedPlayers: Array.isArray(parsed.archivedPlayers) ? parsed.archivedPlayers : [],
        savedMatches: Array.isArray(parsed.savedMatches) ? parsed.savedMatches : [],
        completedMatches: Array.isArray(parsed.completedMatches) ? parsed.completedMatches : [],
        savedCricketMatches: Array.isArray(parsed.savedCricketMatches) ? parsed.savedCricketMatches : [],
        completedCricketMatches: Array.isArray(parsed.completedCricketMatches) ? parsed.completedCricketMatches : [],
        deletedLiveMatchIds: Array.isArray(parsed.deletedLiveMatchIds) ? parsed.deletedLiveMatchIds : [],
        savedPartyGame: parsed.savedPartyGame && typeof parsed.savedPartyGame === "object" ? parsed.savedPartyGame : null,
        tournaments: Array.isArray(parsed.tournaments) ? parsed.tournaments : [],
        practiceHistory: Array.isArray(parsed.practiceHistory) ? parsed.practiceHistory : [],
        koth: parsed.koth && typeof parsed.koth === "object" ? parsed.koth : null
      };
    }
  } catch (e) {
    console.error("Failed to load state:", e);
  }
  return defaultState();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (typeof scheduleAccountSync === "function") scheduleAccountSync();
  } catch (e) {
    console.error("Failed to save state:", e);
    toast("Storage full. Export a backup", "cr");
  }
}

const ui = {
  tab: "play",
  activeMatchId: null,
  activeCricketId: null,
  inputMode: "keypad", // keypad | dbd | board
  cricketInputMode: "buttons", // buttons | board
  keypadBuf: "",
  kbBuf: "", // Physical keyboard digit buffer for Dart-by-Dart/Board
  visitDarts: [],
  dbdMult: 1,
  bullUp: null,
  botTimer: null,
  installPrompt: null,
  account: {
    ready: false,
    authMode: "signin", // signin | signup
    user: null,         // { uid, email, displayName, providerId }
    profile: null,      // { uid, email, handle, name, color, flag, seed, favDouble, customCheckouts, primaryPlayerId }
    syncStatus: "guest", // guest | syncing | synced | offline | error
    lastSyncedAt: 0,
    pendingSync: false,
    incomingLinkRequests: [],
    approvedLinks: [],
    globalEloMap: {},
    showUnrankedElo: false,
    error: "",
    busy: false
  },
  playersSubTab: "roster", // roster | global
  liveStatsTab: "overview", // overview | scoring | co | legs | heat
  liveStatsPlayerId: null,
  setup: {
    gameMode: "x01", // x01 | cricket
    cricketVariant: "standard", // standard | cutthroat
    playFormat: "singles", // singles | teams
    teams: [
      { name: "Team 1", color: "#71e3ed", memberIds: [state.players[0]?.id].filter(Boolean) },
      { name: "Team 2", color: "#9c85ff", memberIds: [state.players[1]?.id].filter(Boolean) }
    ],
    startScore: 501,
    isCustom: false,
    customScore: 301,
    selectedPlayers: [state.players[0]?.id, state.players[1]?.id].filter(Boolean),
    useBot: false,
    botMode: "fixed", // fixed | adaptive | ghost
    botAvg: 65,
    ghostMatchId: "",
    ghostPlayerId: "",
    inMode: "straight",
    outMode: "double",
    formatType: "firstTo", // firstTo | bestOf
    legs: 3,
    sets: 1,
    alternateThrow: true,
    twoClearLegs: false,
    suddenDeathCap: 0,
    coPrompt: true,
    tvLayout: "off" // off | clean | stats | hud
  },
  tv: {
    isTVMode: false,
    inTabPreview: false,
    cleanObs: false,
    layout: "clean",
    shareLayout: "clean", // clean | stats | hud | obs
    payload: null,
    winRef: null,
    channel: null,
    lastCalloutId: null,
    activeCallout: null,
    calloutTimer: null,
    hudBg: "dark", // dark | stage | chroma | transparent
    hudPos: "br", // br | bl | tl | tr
    hudScale: 1,
    hudDrawerMode: "auto", // auto | pinned | off
    hudDrawerIndex: 0,
    hudDrawerOpen: false,
    hudAdminCollapsed: false,
    hudAutoTimer: null,
    hudCloseTimer: null,
    visitFlash: null,
    lastVisitFlashId: null,
    visitFlashTimer: null,
    legRecap: null,
    lastLegRecapId: null,
    legRecapTimer: null,
    qrOverlay: false,
    lastSyncAt: 0,
    tourneyBoardId: "",
    branding: { eventName: "", logoUrl: "", accent: "" },
    taleOfTape: false,
    lowerThird: null, // { tag, title, sub, accent }
    wakeLock: null,
    wireless: {
      roomRef: null,
      unsubs: [],
      session: 0,
      viewerCount: 0,
      roomCode: "",
      status: "off", // off | hosting | connecting | reconnecting | connected | error
      role: null, // phone | tv
      errorMsg: "",
      manualDisconnect: false,
      lastRoomCode: ""
    }
  },
  practice: {
    playerId: state.players[0]?.id || "",
    mode: "atc", // atc | bobs27 | c121 | jdc | target99
    inputMode: "buttons", // buttons | board
    atcTargetMode: "single", // single | double | treble
    atcIncludeBull: true,
    atcSkip: false,
    bobsIncludeBull: true,
    bobsClassicBust: true,
    c121Start: 121,
    c121Darts: 9,
    c121Floor: 121,
    c121OutMode: "double",
    c121Keypad: "",
    t99Target: "T20",
    t99TotalDarts: 99,
    active: null
  },
  tourney: {
    selectedId: null,
    view: "list", // list | create | detail
    draft: {
      name: "",
      type: "roundRobin", // roundRobin | singleElim | doubleElim
      playerIds: [],
      startScore: 501,
      inMode: "straight",
      outMode: "double",
      formatType: "firstTo",
      legs: 3,
      sets: 1,
      twoClearLegs: false,
      suddenDeathCap: 0,
      stageOverrides: {}
    }
  },
  stats: {
    subTab: "overview", // overview | trends | h2h | heatmap
    playerId: "all",
    h2hP1: state.players[0]?.id || "",
    h2hP2: state.players[1]?.id || state.players[0]?.id || "",
    matchType: "all",
    startScore: "all",
    outMode: "all",
    timeframe: "all",
    heatMode: "thermal" // thermal | segment
  }
};

function getPlayer(id) {
  if (typeof id === "string" && id.startsWith("bot_")) {
    if (id === "bot_adaptive") {
      return {
        id,
        name: "Adaptive Bot",
        color: "#9c85ff",
        flag: "",
        seed: "",
        isBot: true,
        isAdaptiveBot: true,
        botAvg: 60,
        favDouble: "D16",
        customCheckouts: {}
      };
    }
    const avg = parseInt(id.slice(4), 10) || 65;
    return {
      id,
      name: `DartBot (${avg})`,
      color: "#9c85ff",
      flag: "",
      seed: "",
      isBot: true,
      botAvg: avg,
      favDouble: "D16",
      customCheckouts: {}
    };
  }
  if (typeof id === "string" && id.startsWith("ghost::")) {
    const parts = id.split("::");
    const gMatchId = parts[1] || "";
    const gPlayerId = parts[2] || "";
    const orig = state.players.find(p => p.id === gPlayerId)
      || (state.archivedPlayers || []).find(p => p.id === gPlayerId);
    const origName = orig ? orig.name : "Ghost";
    return {
      id,
      name: `Ghost · ${origName}`,
      color: "#9c85ff",
      flag: "👻",
      seed: "",
      isBot: true,
      isGhost: true,
      ghostMatchId: gMatchId,
      ghostPlayerId: gPlayerId,
      favDouble: orig?.favDouble || "D16",
      customCheckouts: {}
    };
  }
  return state.players.find(p => p.id === id)
    || (state.archivedPlayers || []).find(p => p.id === id)
    || { id: id || "unknown", name: "Unknown", color: "#929baa" };
}

function getActiveMatch() {
  if (!ui.activeMatchId) return null;
  return state.savedMatches.find(m => m.id === ui.activeMatchId) || null;
}

function registerTeamProfile(team) {
  const members = (team.memberIds || []).filter(Boolean);
  const memberNames = members.map(id => getPlayer(id).name);
  const name = (team.name || "").trim() || memberNames.join(" & ") || "Team";
  const color = team.color || "#71e3ed";
  const id = "team_" + members.join("_") + "_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12);
  if (!Array.isArray(state.archivedPlayers)) state.archivedPlayers = [];
  state.archivedPlayers = state.archivedPlayers.filter(x => x.id !== id);
  state.archivedPlayers.push({
    id,
    name,
    color,
    flag: "",
    seed: "",
    isTeam: true,
    memberIds: [...members]
  });
  return id;
}

let lastSavedUIPrefs = "";

function loadUIPrefs() {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return;
    const prefs = JSON.parse(raw);
    if (["keypad", "dbd", "board"].includes(prefs.inputMode)) {
      ui.inputMode = prefs.inputMode;
    }
    if (["buttons", "board"].includes(prefs.cricketInputMode)) {
      ui.cricketInputMode = prefs.cricketInputMode;
    }
    if (prefs.setup && typeof prefs.setup === "object") {
      const s = prefs.setup;
      if (["x01", "cricket"].includes(s.gameMode)) ui.setup.gameMode = s.gameMode;
      if (["standard", "cutthroat"].includes(s.cricketVariant)) ui.setup.cricketVariant = s.cricketVariant;
      if (["singles", "teams"].includes(s.playFormat)) ui.setup.playFormat = s.playFormat;
      if (Array.isArray(s.teams) && s.teams.length >= 2) {
        ui.setup.teams = s.teams.slice(0, 4).map((t, idx) => ({
          name: typeof t.name === "string" ? t.name : `Team ${idx + 1}`,
          color: typeof t.color === "string" ? t.color : PLAYER_COLORS[idx % PLAYER_COLORS.length],
          memberIds: Array.isArray(t.memberIds) ? t.memberIds.filter(id => state.players.some(p => p.id === id)) : []
        }));
      }
      if (typeof s.startScore === "number" && s.startScore > 1) ui.setup.startScore = s.startScore;
      if (typeof s.isCustom === "boolean") ui.setup.isCustom = s.isCustom;
      if (typeof s.customScore === "number" && s.customScore > 1) ui.setup.customScore = s.customScore;
      if (Array.isArray(s.selectedPlayers)) {
        const valid = s.selectedPlayers.filter(id => state.players.some(p => p.id === id));
        if (valid.length) ui.setup.selectedPlayers = valid;
      }
      if (typeof s.useBot === "boolean") ui.setup.useBot = s.useBot;
      if (typeof s.botAvg === "number") ui.setup.botAvg = s.botAvg;
      if (["straight", "double", "master"].includes(s.inMode)) ui.setup.inMode = s.inMode;
      if (["straight", "double", "master"].includes(s.outMode)) ui.setup.outMode = s.outMode;
      if (["firstTo", "bestOf"].includes(s.formatType)) ui.setup.formatType = s.formatType;
      if (typeof s.legs === "number" && s.legs >= 1) ui.setup.legs = s.legs;
      if (typeof s.sets === "number" && s.sets >= 1) ui.setup.sets = s.sets;
      if (typeof s.alternateThrow === "boolean") ui.setup.alternateThrow = s.alternateThrow;
      if (typeof s.twoClearLegs === "boolean") ui.setup.twoClearLegs = s.twoClearLegs;
      if (typeof s.suddenDeathCap === "number" && s.suddenDeathCap >= 0) ui.setup.suddenDeathCap = s.suddenDeathCap;
      if (typeof s.coPrompt === "boolean") ui.setup.coPrompt = s.coPrompt;
      if (["off", "clean", "stats", "hud"].includes(s.tvLayout)) ui.setup.tvLayout = s.tvLayout;
    }
    if (prefs.tvBranding && typeof prefs.tvBranding === "object") {
      ui.tv.branding = {
        eventName: typeof prefs.tvBranding.eventName === "string" ? prefs.tvBranding.eventName : "",
        logoUrl: typeof prefs.tvBranding.logoUrl === "string" ? prefs.tvBranding.logoUrl : "",
        accent: typeof prefs.tvBranding.accent === "string" ? prefs.tvBranding.accent : ""
      };
    }
    if (typeof prefs.theme === "string" && ["default", "oled", "contrast"].includes(prefs.theme)) {
      ui.theme = prefs.theme;
    }
    if (prefs.settings && typeof prefs.settings === "object") {
      const st = prefs.settings;
      ui.settings = {
        confirmThirdDart: !!st.confirmThirdDart,
        leftHanded: !!st.leftHanded,
        soundFx: !!st.soundFx,
        haptics: st.haptics !== false,
        coachHints: ["all", "checkoutOnly", "off"].includes(st.coachHints) ? st.coachHints : "all",
        scoreSize: ["compact", "standard", "large"].includes(st.scoreSize) ? st.scoreSize : "standard",
        keepScreenAwake: st.keepScreenAwake !== false
      };
    }
    if (typeof prefs.activeMatchId === "string" && state.savedMatches.some(m => m.id === prefs.activeMatchId)) {
      ui.activeMatchId = prefs.activeMatchId;
    } else if (typeof prefs.activeCricketId === "string" && (state.savedCricketMatches || []).some(m => m.id === prefs.activeCricketId)) {
      ui.activeCricketId = prefs.activeCricketId;
    }
  } catch (_) {}
}

function saveUIPrefs() {
  if (ui.tv.isTVMode) return;
  try {
    const payload = JSON.stringify({
      theme: ui.theme || "default",
      settings: ui.settings || null,
      activeMatchId: ui.activeMatchId || null,
      activeCricketId: ui.activeCricketId || null,
      inputMode: ui.inputMode,
      cricketInputMode: ui.cricketInputMode,
      tvBranding: ui.tv.branding,
      setup: {
        gameMode: ui.setup.gameMode,
        cricketVariant: ui.setup.cricketVariant,
        playFormat: ui.setup.playFormat,
        teams: ui.setup.teams,
        startScore: ui.setup.startScore,
        isCustom: ui.setup.isCustom,
        customScore: ui.setup.customScore,
        selectedPlayers: ui.setup.selectedPlayers,
        useBot: ui.setup.useBot,
        botAvg: ui.setup.botAvg,
        inMode: ui.setup.inMode,
        outMode: ui.setup.outMode,
        formatType: ui.setup.formatType,
        legs: ui.setup.legs,
        sets: ui.setup.sets,
        alternateThrow: ui.setup.alternateThrow,
        twoClearLegs: ui.setup.twoClearLegs,
        suddenDeathCap: ui.setup.suddenDeathCap,
        coPrompt: ui.setup.coPrompt,
        tvLayout: ui.setup.tvLayout
      }
    });
    if (payload === lastSavedUIPrefs) return;
    lastSavedUIPrefs = payload;
    localStorage.setItem(UI_PREFS_KEY, payload);
  } catch (_) {}
}

loadUIPrefs();

function applyAppTheme(mode) {
  const t = ["default", "oled", "contrast"].includes(mode) ? mode : (ui.theme || "default");
  ui.theme = t;
  if (typeof document !== "undefined" && document.documentElement) {
    if (t === "default") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
  }
}

function cycleAppTheme() {
  const order = ["default", "oled", "contrast"];
  const labels = { default: "Midnight Theme", oled: "OLED Pure Black", contrast: "High-Contrast Bar Mode" };
  const next = order[(order.indexOf(ui.theme || "default") + 1) % order.length];
  applyAppTheme(next);
  saveUIPrefs();
  if (typeof toast === "function") toast(labels[next], "em");
  if (typeof render === "function") render();
}

if (!ui.settings) {
  ui.settings = {
    confirmThirdDart: false,
    leftHanded: false,
    soundFx: false,
    haptics: true,
    coachHints: "all",
    scoreSize: "standard",
    keepScreenAwake: true
  };
}

function applyAppSettings() {
  const s = ui.settings || {};
  if (typeof document !== "undefined" && document.documentElement) {
    if (s.leftHanded) document.documentElement.setAttribute("data-handed", "left");
    else document.documentElement.removeAttribute("data-handed");
    if (s.scoreSize && s.scoreSize !== "standard") document.documentElement.setAttribute("data-score-size", s.scoreSize);
    else document.documentElement.removeAttribute("data-score-size");
  }
  if (typeof updateWakeLockState === "function") updateWakeLockState();
}

function updateAppSetting(key, val) {
  if (!ui.settings) applyAppSettings();
  ui.settings[key] = val;
  applyAppSettings();
  saveUIPrefs();
  if (typeof render === "function") render();
}

applyAppTheme(ui.theme);
applyAppSettings();
