"use strict";

/* ============================================================================
   DARTS ELO RATING ENGINE (0–2500, Human 1v1 X01, Stat-Weighted, From History)
   ============================================================================ */
const ELO_START = 1000;
const ELO_MIN = 0;
const ELO_MAX = 2500;
const ELO_PROVISIONAL_MATCHES = 5;

const ELO_TIERS = [
  { min: 2200, name: "Grandmaster", color: "#f4c44e" },
  { min: 1900, name: "Master",      color: "#eb8c86" },
  { min: 1600, name: "Diamond",     color: "#7ea3c4" },
  { min: 1350, name: "Platinum",    color: "#5ec2b7" },
  { min: 1150, name: "Gold",        color: "#d69f3a" },
  { min: 950,  name: "Silver",      color: "#b0b7c3" },
  { min: 0,    name: "Bronze",      color: "#c2825a" }
];

function getEloTier(rating) {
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
    if (String(p.id).startsWith("bot_")) return false;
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
    const stats = computeMatchStats(m);
    const sA = stats[pA.id] || { avg3: 0, coPct: 0, coAtt: 0 };
    const sB = stats[pB.id] || { avg3: 0, coPct: 0, coAtt: 0 };

    const aWon = m.winnerId === pA.id;
    const winA = aWon ? 1 : 0;

    // Legs share (use legHistory when available, else legsWon / setsWon)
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

    // 3-Dart Average performance share (centered at 0.5, scale 14 pts)
    const avgShareA = sigmoid((sA.avg3 - sB.avg3) / 14);

    // Checkout % performance share (neutral 0.5 if neither had checkout attempts)
    const hasCo = (sA.coAtt || 0) > 0 || (sB.coAtt || 0) > 0;
    const coShareA = hasCo ? sigmoid((sA.coPct - sB.coPct) / 22) : 0.5;

    // Composite effective score in [0, 1] (zero-sum: effA + effB === 1)
    const effA = 0.60 * winA + 0.18 * legShareA + 0.14 * avgShareA + 0.08 * coShareA;
    const effB = 1 - effA;

    // Expected score from pre-match ratings
    const expA = 1 / (1 + Math.pow(10, (beforeB - beforeA) / 400));
    const expB = 1 - expA;

    // K-factor scaled by player experience, match type, and match length
    const baseK = (n) => (n < ELO_PROVISIONAL_MATCHES ? 42 : n < 15 ? 30 : 22);
    const typeMult = m.matchType === "tournament" ? 1.2 : m.matchType === "league" ? 1.1 : 1.0;
    const lenMult = clampNum(0.65 + Math.log2(totalLegs) * 0.22, 0.65, 1.35);

    const kA = baseK(rA.matches) * typeMult * lenMult;
    const kB = baseK(rB.matches) * typeMult * lenMult;

    let deltaA = Math.round(kA * (effA - expA));
    let deltaB = Math.round(kB * (effB - expB));

    // Winning always grants at least +1; losing always costs at least -1
    if (aWon) {
      if (deltaA < 1) deltaA = 1;
      if (deltaB > -1) deltaB = -1;
    } else {
      if (deltaB < 1) deltaB = 1;
      if (deltaA > -1) deltaA = -1;
    }

    const afterA = clampNum(beforeA + deltaA, ELO_MIN, ELO_MAX);
    const afterB = clampNum(beforeB + deltaB, ELO_MIN, ELO_MAX);
    const realDeltaA = afterA - beforeA;
    const realDeltaB = afterB - beforeB;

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

  // Compute leaderboard ranks across active roster
  const activeRanked = (state.players || [])
    .map(p => players[p.id])
    .filter(Boolean)
    .sort((a, b) => b.rating - a.rating || b.matches - a.matches);

  activeRanked.forEach((rec, i) => {
    rec.rank = i + 1;
  });

  Object.values(players).forEach(rec => {
    rec.provisional = rec.matches < ELO_PROVISIONAL_MATCHES;
    rec.tier = getEloTier(rec.rating);
  });

  eloCacheSig = sig;
  eloCacheResult = { players, matchDeltas, leaderboard: activeRanked };
  return eloCacheResult;
}

function getPlayerElo(pid) {
  const data = computeAllEloData();
  if (data.players[pid]) return data.players[pid];
  return {
    id: pid,
    rating: ELO_START,
    peak: ELO_START,
    matches: 0,
    wins: 0,
    lastDelta: 0,
    provisional: true,
    rank: null,
    tier: getEloTier(ELO_START),
    history: []
  };
}

function getMatchEloDelta(matchId) {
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
