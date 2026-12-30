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
  const calcPlacementDetail = (before, oppBefore, sSelf, won, legShare) => {
    const avgTarget = clampNum(300 + (sSelf.avg3 || 0) * outAvgAdj * 16.5, 350, 2350);
    const coBonus = (sSelf.coAtt || 0) > 0 ? clampNum(((sSelf.coPct || 0) * outAvgAdj - 25) * 4.5, -120, 220) : 0;
    const winAdj = won ? 110 : -110;
    const legAdj = (legShare - 0.5) * 140;
    const oppAdj = clampNum((oppBefore - ELO_START) * 0.25, -150, 250);
    const resultAdj = winAdj + legAdj + oppAdj;
    const targetRating = clampNum(avgTarget + coBonus + resultAdj, ELO_MIN, ELO_MAX);
    const weight = clampNum(0.38 * matchScale * typeMult, 0.22, 0.65);
    const rawDelta = (targetRating - before) * weight;
    return {
      mode: "placement",
      before,
      oppBefore,
      avg3: Number((sSelf.avg3 || 0).toFixed(1)),
      coPct: Number((sSelf.coPct || 0).toFixed(1)),
      coAtt: sSelf.coAtt || 0,
      outAvgAdj,
      avgTarget: Math.round(avgTarget),
      coBonus: Math.round(coBonus),
      winAdj: Math.round(winAdj),
      legAdj: Math.round(legAdj),
      oppAdj: Math.round(oppAdj),
      targetRating: Math.round(targetRating),
      weight: Number(weight.toFixed(3)),
      rawDelta: Number(rawDelta.toFixed(1)),
      parts: [
        { label: `3DA Calibration (${(sSelf.avg3 || 0).toFixed(1)} 3DA → ${Math.round(avgTarget)})`, delta: (avgTarget - before) * weight },
        { label: `Checkout Perf (${(sSelf.coAtt || 0) > 0 ? (sSelf.coPct || 0).toFixed(0) + "% CO" : "no attempts"})`, delta: coBonus * weight },
        { label: won ? "Match Win Bonus" : "Match Loss Penalty", delta: winAdj * weight },
        { label: `Leg Dominance (${Math.round(legShare * 100)}% legs)`, delta: legAdj * weight },
        { label: `Opponent Strength (${oppBefore} Elo)`, delta: oppAdj * weight }
      ]
    };
  };

  const calcRankedDetail = (before, oppBefore, matches, sSelf, won, legShare, avgShare, coShare, eff, exp) => {
    const kBase = baseK(matches);
    const effK = kBase * typeMult * matchScale;
    const winVal = won ? 1 : 0;
    const rawDelta = effK * (eff - exp);
    return {
      mode: "ranked",
      before,
      oppBefore,
      kBase,
      effK: Number(effK.toFixed(1)),
      expectedPct: Math.round(exp * 100),
      effectivePct: Math.round(eff * 100),
      avg3: Number((sSelf.avg3 || 0).toFixed(1)),
      coPct: Number((sSelf.coPct || 0).toFixed(1)),
      coAtt: sSelf.coAtt || 0,
      rawDelta: Number(rawDelta.toFixed(1)),
      parts: [
        { label: `Win / Loss vs Expected (60% · ${won ? "Win" : "Loss"} vs ${Math.round(exp * 100)}%)`, delta: effK * 0.60 * (winVal - exp) },
        { label: `Leg Share (18% · ${Math.round(legShare * 100)}% legs)`, delta: effK * 0.18 * (legShare - exp) },
        { label: `3-Dart Avg Edge (14% · ${(sSelf.avg3 || 0).toFixed(1)} 3DA)`, delta: effK * 0.14 * (avgShare - exp) },
        { label: `Checkout % Edge (8% · ${hasCo ? (sSelf.coPct || 0).toFixed(0) + "%" : "N/A"})`, delta: effK * 0.08 * (coShare - exp) }
      ]
    };
  };

  const detailA = matchesA < provTarget
    ? calcPlacementDetail(beforeA, beforeB, sA, aWon, legShareA)
    : calcRankedDetail(beforeA, beforeB, matchesA, sA, aWon, legShareA, avgShareA, coShareA, effA, expA);
  const detailB = matchesB < provTarget
    ? calcPlacementDetail(beforeB, beforeA, sB, !aWon, 1 - legShareA)
    : calcRankedDetail(beforeB, beforeA, matchesB, sB, !aWon, 1 - legShareA, 1 - avgShareA, 1 - coShareA, effB, expB);

  let deltaA = Math.round(detailA.rawDelta);
  let deltaB = Math.round(detailB.rawDelta);
  let floorClampedA = false, floorClampedB = false;

  if (aWon) {
    if (deltaA < 1) { deltaA = 1; floorClampedA = true; }
    if (deltaB > -1) { deltaB = -1; floorClampedB = true; }
  } else {
    if (deltaB < 1) { deltaB = 1; floorClampedB = true; }
    if (deltaA > -1) { deltaA = -1; floorClampedA = true; }
  }

  const afterA = clampNum(beforeA + deltaA, ELO_MIN, ELO_MAX);
  const afterB = clampNum(beforeB + deltaB, ELO_MIN, ELO_MAX);
  const finalDeltaA = afterA - beforeA;
  const finalDeltaB = afterB - beforeB;

  detailA.finalDelta = finalDeltaA;
  detailA.after = afterA;
  detailA.floorClamped = floorClampedA;
  detailB.finalDelta = finalDeltaB;
  detailB.after = afterB;
  detailB.floorClamped = floorClampedB;

  return {
    aWon,
    legsA,
    legsB,
    beforeA,
    afterA,
    deltaA: finalDeltaA,
    beforeB,
    afterB,
    deltaB: finalDeltaB,
    breakdown: {
      totalLegs,
      startScore,
      inMode,
      outMode,
      matchType: m.matchType || "casual",
      multipliers: {
        typeMult: Number(typeMult.toFixed(2)),
        lenMult: Number(lenMult.toFixed(2)),
        scoreMult: Number(scoreMult.toFixed(2)),
        outMult: Number(outMult.toFixed(2)),
        inMult: Number(inMult.toFixed(2)),
        eventMult: Number(eventMult.toFixed(2)),
        combined: Number((matchScale * typeMult).toFixed(2))
      },
      pA: detailA,
      pB: detailB
    }
  };
}

let eloCacheSig = "";
let eloCacheResult = null;

function getEloCacheSignature() {
  const cm = state.completedMatches || [];
  const ids = cm.map(m => m.id).join(",");
  const pSig = (state.players || []).map(p => p.id).join(",");
  const cfgSig = typeof ui !== "undefined" && ui.account?.eloConfig ? JSON.stringify(ui.account.eloConfig) : "";
  return `${cm.length}|${ids}|${pSig}|${cfgSig}`;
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
      [pB.id]: { before: beforeB, after: afterB, delta: realDeltaB },
      _breakdown: step.breakdown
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

function getAdminMatchEloBreakdown(matchId) {
  const m = (state.completedMatches || []).find(x => x.id === matchId);
  if (!m || !isRatedEloMatch(m)) return null;
  const pA = m.players[0], pB = m.players[1];

  // If globalEloDelta exists, reconstruct exact step using its before ratings
  if (m.globalEloDelta && m.globalEloDelta[pA.id] && m.globalEloDelta[pB.id]) {
    const gA = m.globalEloDelta[pA.id], gB = m.globalEloDelta[pB.id];
    const localData = computeAllEloData();
    const localBd = localData.matchDeltas[matchId]?._breakdown;
    const eloA = getPlayerElo(pA.id), eloB = getPlayerElo(pB.id);
    const arrA = eloA.history || [], arrB = eloB.history || [];
    const histA = arrA.findIndex(h => h.matchId === matchId);
    const histB = arrB.findIndex(h => h.matchId === matchId);
    const mCountA = histA >= 0 ? Math.max(0, (eloA.matches || arrA.length) - arrA.length + histA) : Math.max(0, (eloA.matches || 1) - 1);
    const mCountB = histB >= 0 ? Math.max(0, (eloB.matches || arrB.length) - arrB.length + histB) : Math.max(0, (eloB.matches || 1) - 1);
    const step = calculateMatchEloStep(gA.before, mCountA, gB.before, mCountB, m);
    return {
      isGlobal: true,
      match: m,
      pAId: pA.id,
      pBId: pB.id,
      recordedA: gA,
      recordedB: gB,
      breakdown: step.breakdown || localBd
    };
  }

  const data = computeAllEloData();
  const md = data.matchDeltas[matchId];
  if (!md || !md._breakdown) return null;
  return {
    isGlobal: false,
    match: m,
    pAId: pA.id,
    pBId: pB.id,
    recordedA: md[pA.id],
    recordedB: md[pB.id],
    breakdown: md._breakdown
  };
}

function openAdminEloBreakdownSheet(matchId) {
  if (typeof isAdminAccount !== "function" || !isAdminAccount()) {
    toast("Admin access only", "cr");
    return;
  }
  const info = getAdminMatchEloBreakdown(matchId);
  if (!info || !info.breakdown) {
    toast("No Elo breakdown available for this match", "am");
    return;
  }
  const { match: m, breakdown: bd, isGlobal } = info;
  const mult = bd.multipliers;
  const fmtSigned = (v) => {
    const r = Math.round(v * 10) / 10;
    return (r > 0 ? "+" : "") + r.toFixed(1);
  };

  const renderPlayerBreakdown = (pid, d, rec) => {
    const pl = getPlayer(pid);
    const finalDelta = rec ? rec.delta : d.finalDelta;
    const before = rec ? rec.before : d.before;
    const after = rec ? rec.after : d.after;
    const partsSum = d.parts.reduce((s, x) => s + x.delta, 0);
    const remainder = finalDelta - partsSum;

    return `
      <div class="card" style="border-left:4px solid ${pl.color};">
        <div class="row-between mb-2">
          <div class="row" style="gap:8px;">
            ${typeof renderAvatarDot === "function" ? renderAvatarDot(pl, 24) : `<span class="dot" style="background:${pl.color};"></span>`}
            <div>
              <div class="fw-bold text-sm">${esc(pl.name)}</div>
              <div class="text-xs muted">${d.mode === "placement" ? `Placement Calibration (weight ${Math.round(d.weight * 100)}%)` : `Ranked K-Formula (Base K=${d.kBase} · Eff K=${d.effK})`}</div>
            </div>
          </div>
          <div class="row num" style="gap:6px;">
            <span class="text-xs muted">${before} → <strong>${after}</strong></span>
            ${formatEloDeltaBadge(finalDelta)}
          </div>
        </div>

        ${d.mode === "placement" ? `
          <div class="text-xs muted mb-2 num">Target rating: <strong>${d.targetRating}</strong> (3DA target ${d.avgTarget}, CO ${d.coBonus >= 0 ? "+" : ""}${d.coBonus}, Win ${d.winAdj >= 0 ? "+" : ""}${d.winAdj}, Legs ${d.legAdj >= 0 ? "+" : ""}${d.legAdj}, Opp ${d.oppAdj >= 0 ? "+" : ""}${d.oppAdj})${d.outAvgAdj < 1 ? ` · Out discount ${Math.round(d.outAvgAdj * 100)}%` : ""}</div>
        ` : `
          <div class="text-xs muted mb-2 num">Expected score: <strong>${d.expectedPct}%</strong> · Actual effective score: <strong>${d.effectivePct}%</strong></div>
        `}

        ${d.parts.map(pt => {
          const pos = pt.delta >= 0;
          const pct = Math.min(100, Math.abs(pt.delta) / Math.max(12, Math.abs(finalDelta), 25) * 100);
          return `
            <div style="margin-bottom:6px;">
              <div class="row-between text-xs num">
                <span style="color:var(--text-2);">${esc(pt.label)}</span>
                <strong style="color:${pos ? "var(--emerald-text)" : "var(--crimson-text)"};">${fmtSigned(pt.delta)}</strong>
              </div>
              <div class="band-track" style="height:5px; margin-top:3px;">
                <div class="band-fill" style="width:${pct.toFixed(0)}%; background:${pos ? "var(--emerald)" : "var(--crimson)"};"></div>
              </div>
            </div>
          `;
        }).join("")}

        ${Math.abs(remainder) >= 0.2 ? `
          <div class="row-between text-xs muted num" style="padding-top:4px; border-top:1px solid var(--border);">
            <span>${d.floorClamped ? "Min ±1 win/loss floor & rounding" : "Rounding / clamp adjustment"}</span>
            <span>${fmtSigned(remainder)}</span>
          </div>
        ` : ""}
      </div>
    `;
  };

  openSheet(`
    <div class="sheet-title">
      <span>🛡️ Elo Breakdown (Admin)</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Match Scale Multipliers</span>
        <span class="pill ${isGlobal ? "pill-em" : "pill-am"}">${isGlobal ? "Global Elo" : "Local Elo"} · ${mult.combined}× total</span>
      </div>
      <div class="chip-wrap num">
        <span class="pill">Length (${bd.totalLegs} legs): <strong>${mult.lenMult}×</strong></span>
        <span class="pill">Start (${bd.startScore}): <strong>${mult.scoreMult}×</strong></span>
        <span class="pill">Out (${esc(bd.outMode)}): <strong>${mult.outMult}×</strong></span>
        <span class="pill">In (${esc(bd.inMode)}): <strong>${mult.inMult}×</strong></span>
        <span class="pill">Type (${esc(bd.matchType)}): <strong>${mult.typeMult}×</strong></span>
        ${mult.eventMult !== 1 ? `<span class="pill pill-am">Event: <strong>${mult.eventMult}×</strong></span>` : ""}
      </div>
    </div>

    ${renderPlayerBreakdown(info.pAId, bd.pA, info.recordedA)}
    ${renderPlayerBreakdown(info.pBId, bd.pB, info.recordedB)}
  `);
}
