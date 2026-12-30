"use strict";

/* ============================================================================
   DARTS ELO RATING ENGINE (0–2500, Human 1v1 X01, Stat-Weighted, From History)
   ============================================================================ */
const ELO_START = 1000;
const ELO_MIN = 0;
const ELO_MAX = 2500;
const ELO_PROVISIONAL_MATCHES = 5;

function getProvisionalTarget() {
  const n = Number(typeof ui !== "undefined" && ui.account?.eloConfig?.provisionalMatches);
  return Number.isFinite(n) && n >= 1 ? n : ELO_PROVISIONAL_MATCHES;
}

const ELO_TIERS = [
  { min: 2200, name: "Grandmaster", color: "#f4c44e" },
  { min: 1900, name: "Master",      color: "#eb8c86" },
  { min: 1650, name: "Diamond",     color: "#71e3ed" },
  { min: 1400, name: "Platinum",    color: "#6fc095" },
  { min: 1150, name: "Gold",        color: "#e0b94d" },
  { min: 900,  name: "Silver",      color: "#b0b7c3" },
  { min: 600,  name: "Bronze",      color: "#c2825a" },
  { min: 0,    name: "Iron",        color: "#7b8494" }
];

const ELO_UNRANKED_TIER = { min: 0, name: "Unranked", color: "#929baa" };

function getEloTier(rating, provisional = false) {
  if (provisional) return ELO_UNRANKED_TIER;
  for (const t of ELO_TIERS) {
    if (rating >= t.min) return t;
  }
  return ELO_TIERS[ELO_TIERS.length - 1];
}

function isRatedEloMatch(m) {
  if (!m || !Array.isArray(m.players) || m.players.length !== 2) return false;
  if (!m.winnerId) return false;
  const [pA, pB] = m.players;
  if (m.winnerId !== pA.id && m.winnerId !== pB.id) return false;
  for (const p of m.players) {
    if (String(p.id).startsWith("bot_") || String(p.id).startsWith("ghost::")) return false;
    if (Array.isArray(p.memberIds) && p.memberIds.length) return false;
    if (getPlayer(p.id).isTeam) return false;
  }
  return true;
}

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

function clampNum(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Shared stat-weighted Elo step used by both local Elo and server-side Global Elo
function calculateMatchEloStep(beforeA, matchesA, beforeB, matchesB, m, statsObj) {
  const pA = m.players[0];
  const pB = m.players[1];
  const stats = statsObj || computeMatchStats(m);
  const sA = stats[pA.id] || { avg3: 0, coPct: 0, coAtt: 0 };
  const sB = stats[pB.id] || { avg3: 0, coPct: 0, coAtt: 0 };

  const aWon = m.winnerId === pA.id;
  const winA = aWon ? 1 : 0;

  let legsA = 0, legsB = 0;
  if (Array.isArray(m.legHistory) && m.legHistory.length) {
    legsA = m.legHistory.filter(l => l.winnerId === pA.id).length;
    legsB = m.legHistory.filter(l => l.winnerId === pB.id).length;
  } else {
    legsA = pA.legsWon || 0;
    legsB = pB.legsWon || 0;
  }
  const totalLegs = Math.max(1, legsA + legsB);
  const legShareA = legsA / totalLegs;

  const avgShareA = sigmoid((sA.avg3 - sB.avg3) / 14);
  const hasCo = (sA.coAtt || 0) > 0 || (sB.coAtt || 0) > 0;
  const coShareA = hasCo ? sigmoid((sA.coPct - sB.coPct) / 22) : 0.5;

  const effA = 0.60 * winA + 0.18 * legShareA + 0.14 * avgShareA + 0.08 * coShareA;
  const effB = 1 - effA;

  const expA = 1 / (1 + Math.pow(10, (beforeB - beforeA) / 400));
  const expB = 1 - expA;

  const cfg = (typeof ui !== "undefined" && ui.account && ui.account.eloConfig) || {};
  const provTarget = getProvisionalTarget();
  const maxLen = Number(cfg.maxLenMult) || 2.00;
  const eventMult = clampNum(Number(cfg.eventMultiplier) || 1.0, 0.5, 3.0);

  const baseK = (n) => (n < 15 ? 30 : 22);
  const typeMult = m.matchType === "tournament" ? 1.2 : m.matchType === "league" ? 1.1 : 1.0;
  const lenMult = clampNum(0.60 + Math.log2(totalLegs) * 0.25, 0.60, maxLen);
  const startScore = Number(m.config?.startScore) || 501;
  const scoreMult = clampNum(Math.pow(startScore / 501, 0.35), 0.70, 1.40);
  const outMode = m.config?.outMode || "double";
  const inMode = m.config?.inMode || "straight";
  const straightOutM = Number(cfg.straightOutMult) || 0.75;
  const masterOutM = Number(cfg.masterOutMult) || 0.95;
  const doubleInM = Number(cfg.doubleInMult) || 1.08;
  const outMult = outMode === "straight" ? straightOutM : outMode === "master" ? masterOutM : 1.00;
  const inMult = inMode === "double" ? doubleInM : inMode === "master" ? 1.03 : 1.00;
  const matchScale = clampNum(lenMult * scoreMult * outMult * inMult * eventMult, 0.45, 3.00);

  // During the placement games, allow large calibration jumps based on absolute
  // darts performance (3DA + checkout % + match dominance + opponent strength),
  // discounted for Straight/Master Out so easier finishing can't cheese GM
  const outAvgAdj = outMode === "straight" ? 0.85 : outMode === "master" ? 0.94 : 1.00;
  const calcPlacementDelta = (before, oppBefore, sSelf, won, legShare) => {
    const avgTarget = clampNum(300 + (sSelf.avg3 || 0) * outAvgAdj * 16.5, 350, 2350);
    const coBonus = (sSelf.coAtt || 0) > 0 ? clampNum(((sSelf.coPct || 0) * outAvgAdj - 25) * 4.5, -120, 220) : 0;
    const resultAdj = (won ? 110 : -110) + (legShare - 0.5) * 140 + clampNum((oppBefore - ELO_START) * 0.25, -150, 250);
    const targetRating = clampNum(avgTarget + coBonus + resultAdj, ELO_MIN, ELO_MAX);
    const weight = clampNum(0.38 * matchScale * typeMult, 0.22, 0.65);
    return Math.round((targetRating - before) * weight);
  };

  let deltaA = matchesA < provTarget
    ? calcPlacementDelta(beforeA, beforeB, sA, aWon, legShareA)
    : Math.round(baseK(matchesA) * typeMult * matchScale * (effA - expA));
  let deltaB = matchesB < provTarget
    ? calcPlacementDelta(beforeB, beforeA, sB, !aWon, 1 - legShareA)
    : Math.round(baseK(matchesB) * typeMult * matchScale * (effB - expB));

  if (aWon) {
    if (deltaA < 1) deltaA = 1;
    if (deltaB > -1) deltaB = -1;
  } else {
    if (deltaB < 1) deltaB = 1;
    if (deltaA > -1) deltaA = -1;
  }

  const afterA = clampNum(beforeA + deltaA, ELO_MIN, ELO_MAX);
  const afterB = clampNum(beforeB + deltaB, ELO_MIN, ELO_MAX);
  return {
    aWon,
    legsA,
    legsB,
    beforeA,
    afterA,
    deltaA: afterA - beforeA,
    beforeB,
    afterB,
    deltaB: afterB - beforeB
  };
}

let eloCacheSig = "";
let eloCacheResult = null;

function getEloCacheSignature() {
  const cm = state.completedMatches || [];
  const first = cm[0];
  const last = cm[cm.length - 1];
  const pSig = (state.players || []).map(p => p.id).join(",");
  return `${cm.length}|${first ? first.id : ""}|${last ? last.id : ""}|${pSig}`;
}

function computeAllEloData() {
  const sig = getEloCacheSignature();
  if (eloCacheResult && sig === eloCacheSig) return eloCacheResult;

  const players = {};
  const ensure = (pid) => {
    if (!players[pid]) {
      players[pid] = {
        id: pid,
        rating: ELO_START,
        peak: ELO_START,
        matches: 0,
        wins: 0,
        lastDelta: 0,
        history: []
      };
    }
    return players[pid];
  };

  (state.players || []).forEach(p => ensure(p.id));

  const matchDeltas = {};
  const rated = (state.completedMatches || [])
    .filter(isRatedEloMatch)
    .slice()
    .sort((a, b) => (a.completedAt || a.createdAt || 0) - (b.completedAt || b.createdAt || 0));

  for (const m of rated) {
    const pA = m.players[0];
    const pB = m.players[1];
    const rA = ensure(pA.id);
    const rB = ensure(pB.id);

    const beforeA = rA.rating;
    const beforeB = rB.rating;
    const step = calculateMatchEloStep(beforeA, rA.matches, beforeB, rB.matches, m);
    const aWon = step.aWon;
    const afterA = step.afterA;
    const afterB = step.afterB;
    const realDeltaA = step.deltaA;
    const realDeltaB = step.deltaB;

    rA.rating = afterA;
    rA.peak = Math.max(rA.peak, afterA);
    rA.matches += 1;
    if (aWon) rA.wins += 1;
    rA.lastDelta = realDeltaA;
    rA.history.push({ matchId: m.id, ts: m.completedAt || m.createdAt || 0, rating: afterA, delta: realDeltaA, oppId: pB.id });

    rB.rating = afterB;
    rB.peak = Math.max(rB.peak, afterB);
    rB.matches += 1;
    if (!aWon) rB.wins += 1;
    rB.lastDelta = realDeltaB;
    rB.history.push({ matchId: m.id, ts: m.completedAt || m.createdAt || 0, rating: afterB, delta: realDeltaB, oppId: pA.id });

    matchDeltas[m.id] = {
      [pA.id]: { before: beforeA, after: afterA, delta: realDeltaA },
      [pB.id]: { before: beforeB, after: afterB, delta: realDeltaB }
    };
  }

  const provTarget = getProvisionalTarget();
  Object.values(players).forEach(rec => {
    rec.provisional = rec.matches < provTarget;
    rec.tier = getEloTier(rec.rating, rec.provisional);
  });

  // Compute leaderboard ranks across active roster (ranked players first)
  const activeRanked = (state.players || [])
    .map(p => players[p.id])
    .filter(Boolean)
    .sort((a, b) => Number(a.provisional) - Number(b.provisional) || b.rating - a.rating || b.matches - a.matches);

  let nextRank = 1;
  activeRanked.forEach(rec => {
    rec.rank = rec.provisional ? null : nextRank++;
  });

  eloCacheSig = sig;
  eloCacheResult = { players, matchDeltas, leaderboard: activeRanked };
  return eloCacheResult;
}

function getGlobalEloLeaderboard() {
  const map = ui.account?.globalEloMap || {};
  const provTarget = getProvisionalTarget();
  const list = Object.values(map)
    .filter(r => r && r.uid)
    .map(r => {
      const rating = typeof r.rating === "number" ? r.rating : ELO_START;
      const matches = r.matches || 0;
      const provisional = matches < provTarget;
      return {
        ...r,
        rating,
        peak: typeof r.peak === "number" ? r.peak : rating,
        matches,
        wins: r.wins || 0,
        lastDelta: r.lastDelta || 0,
        provisional,
        tier: getEloTier(rating, provisional),
        isGlobal: true
      };
    })
    .sort((a, b) => Number(a.provisional) - Number(b.provisional) || b.rating - a.rating || b.matches - a.matches);

  let nextRank = 1;
  return list.map(rec => ({ ...rec, rank: rec.provisional ? null : nextRank++ }));
}

function getPlayerElo(pid) {
  const pInfo = typeof getPlayer === "function" ? getPlayer(pid) : null;
  const localData = computeAllEloData();
  const localRec = localData.players[pid] || {
    id: pid,
    rating: ELO_START,
    peak: ELO_START,
    matches: 0,
    wins: 0,
    lastDelta: 0,
    provisional: true,
    rank: null,
    tier: getEloTier(ELO_START, true),
    history: []
  };

  if (pInfo && pInfo.linkedUid) {
    const gMap = ui.account?.globalEloMap || {};
    const g = gMap[pInfo.linkedUid];
    if (g) {
      const lb = getGlobalEloLeaderboard();
      const found = lb.find(x => x.uid === pInfo.linkedUid);
      const rating = typeof g.rating === "number" ? g.rating : ELO_START;
      const matches = g.matches || 0;
      const provisional = matches < getProvisionalTarget();
      const gHistory = Array.isArray(g.history) && g.history.length
        ? g.history
        : (matches > 0 ? [{ matchId: g.lastMatchId || "", ts: g.updatedAt || Date.now(), rating, delta: g.lastDelta || 0 }] : []);
      return {
        id: pid,
        uid: pInfo.linkedUid,
        rating,
        peak: typeof g.peak === "number" ? g.peak : rating,
        matches,
        wins: g.wins || 0,
        lastDelta: g.lastDelta || 0,
        provisional,
        rank: found ? found.rank : null,
        tier: getEloTier(rating, provisional),
        history: gHistory,
        isGlobal: true
      };
    }
    return {
      id: pid,
      uid: pInfo.linkedUid,
      rating: ELO_START,
      peak: ELO_START,
      matches: 0,
      wins: 0,
      lastDelta: 0,
      provisional: true,
      rank: null,
      tier: getEloTier(ELO_START, true),
      history: localRec.history || [],
      isGlobal: true
    };
  }

  return { ...localRec, isGlobal: false };
}

function formatEloShort(eloRec) {
  if (!eloRec) return "Unranked";
  if (eloRec.provisional) {
    if (typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo()) {
      return `${eloRec.rating}?`;
    }
    return "Unranked";
  }
  return String(eloRec.rating);
}

function getMatchEloDelta(matchId) {
  const m = (state.completedMatches || []).find(x => x.id === matchId);
  if (m && m.globalEloDelta) return m.globalEloDelta;
  const data = computeAllEloData();
  return data.matchDeltas[matchId] || null;
}

function getEloLeaderboard() {
  return computeAllEloData().leaderboard;
}

function formatEloDeltaBadge(delta) {
  if (!delta) return "";
  const sign = delta > 0 ? "+" : "";
  const cls = delta > 0 ? "pill-em" : "pill-cr";
  return `<span class="pill ${cls} num">${sign}${delta}</span>`;
}
