"use strict";

/* ============================================================================
   PER-MODE ELO RATING ENGINE & SKILL TIERS
   Modes: "8ball", "9ball", "snooker" (+ computed "overall")
   ============================================================================ */

const ELO_START = 1000;
const ELO_MIN_RANKED_GAMES = 5;
const ELO_PLACEMENT_GAMES = 10;

const ELO_TIERS = [
  { name: "Grandmaster", min: 1450, color: "#e0b94d", bg: "rgba(224, 185, 77, 0.16)" },
  { name: "Cue Master",  min: 1300, color: "#9c85ff", bg: "rgba(156, 133, 255, 0.16)" },
  { name: "Club Shark",  min: 1175, color: "#71e3ed", bg: "rgba(113, 227, 237, 0.15)" },
  { name: "Hustler",     min: 1075, color: "#6fc095", bg: "rgba(111, 192, 149, 0.15)" },
  { name: "Pub Regular", min: 950,  color: "#929baa", bg: "rgba(146, 155, 170, 0.14)" },
  { name: "Chalk Rookie",min: 0,    color: "#e88a77", bg: "rgba(232, 138, 119, 0.15)" }
];

function getEloTier(elo, gamesPlayed) {
  if (typeof gamesPlayed === "number" && gamesPlayed < ELO_MIN_RANKED_GAMES) {
    return { name: "Unranked", color: "var(--text-3)", bg: "var(--surface-2)", unranked: true };
  }
  for (const tier of ELO_TIERS) {
    if (elo >= tier.min) return tier;
  }
  return ELO_TIERS[ELO_TIERS.length - 1];
}

function getKFactor(gamesPlayed, raceTo) {
  if ((gamesPlayed || 0) < ELO_PLACEMENT_GAMES) return 40;
  if ((raceTo || 1) >= 3) return 32;
  return 24;
}

function expectedScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

function computeMatchElo(ratingA, ratingB, gamesA, gamesB, winnerIsA, raceTo) {
  const rA = Number.isFinite(ratingA) ? ratingA : ELO_START;
  const rB = Number.isFinite(ratingB) ? ratingB : ELO_START;
  const expA = expectedScore(rA, rB);
  const expB = 1 - expA;
  const kA = getKFactor(gamesA, raceTo);
  const kB = getKFactor(gamesB, raceTo);
  const scoreA = winnerIsA ? 1 : 0;
  const scoreB = winnerIsA ? 0 : 1;

  const deltaA = Math.round(kA * (scoreA - expA));
  const deltaB = Math.round(kB * (scoreB - expB));
  return {
    newA: Math.max(100, rA + deltaA),
    newB: Math.max(100, rB + deltaB),
    deltaA,
    deltaB
  };
}

function createEmptyModeStats(mode) {
  if (mode === "snooker") {
    return {
      elo: ELO_START,
      wins: 0,
      losses: 0,
      framesWon: 0,
      framesLost: 0,
      highBreak: 0,
      breaks20Plus: 0,
      breaks30Plus: 0,
      breaks50Plus: 0,
      centuries: 0,
      totalPointsScored: 0,
      foulPointsConceded: 0,
      snookerComebacks: 0,
      currentStreak: 0,
      bestStreak: 0,
      eloHistory: []
    };
  }
  return {
    elo: ELO_START,
    wins: 0,
    losses: 0,
    framesWon: 0,
    framesLost: 0,
    breakAndRuns: 0,
    goldenBreaks: 0,
    eightBallFouls: 0,
    totalOppBallsLeft: 0,
    oppBallsLeftSamples: 0,
    currentStreak: 0,
    bestStreak: 0,
    eloHistory: []
  };
}

function createEmptyAllStats() {
  return {
    "8ball": createEmptyModeStats("8ball"),
    "9ball": createEmptyModeStats("9ball"),
    "snooker": createEmptyModeStats("snooker")
  };
}

function getMemberModeStats(member, mode) {
  if (!member || !member.stats) return createEmptyModeStats(mode);
  return Object.assign(createEmptyModeStats(mode), member.stats[mode] || {});
}

function getMemberOverallStats(member) {
  const modes = ["8ball", "9ball", "snooker"];
  let totalWins = 0;
  let totalLosses = 0;
  let eloSum = 0;
  let eloCount = 0;
  let bestStreak = 0;

  for (const m of modes) {
    const s = getMemberModeStats(member, m);
    const games = (s.wins || 0) + (s.losses || 0);
    totalWins += s.wins || 0;
    totalLosses += s.losses || 0;
    if (games > 0) {
      eloSum += s.elo || ELO_START;
      eloCount += 1;
    }
    if ((s.bestStreak || 0) > bestStreak) bestStreak = s.bestStreak || 0;
  }

  return {
    elo: eloCount > 0 ? Math.round(eloSum / eloCount) : ELO_START,
    wins: totalWins,
    losses: totalLosses,
    games: totalWins + totalLosses,
    bestStreak
  };
}

function getSortedPairId(idA, idB) {
  return [String(idA), String(idB)].sort().join("__");
}

/* Replays all completed matches in chronological order to rebuild member stats & H2H cleanly.
   Guarantees 100% consistency after edits, deletions, or season filtering. */
function recomputeClubStatsFromMatches(membersMap, matchesList, seasonFilter) {
  const freshMembers = {};
  for (const [id, m] of Object.entries(membersMap || {})) {
    freshMembers[id] = {
      ...m,
      stats: createEmptyAllStats()
    };
  }

  const h2hMap = {};
  const sortedMatches = (matchesList || [])
    .filter(m => m && m.status === "completed" && m.mode !== "killer")
    .filter(m => !seasonFilter || seasonFilter === "all" || m.season === seasonFilter)
    .slice()
    .sort((a, b) => (a.playedAt || 0) - (b.playedAt || 0));

  for (const match of sortedMatches) {
    const mode = match.mode;
    if (!["8ball", "9ball", "snooker"].includes(mode)) continue;
    const [pA, pB] = match.playerIds || [];
    if (!pA || !pB || !freshMembers[pA] || !freshMembers[pB]) continue;

    const sA = freshMembers[pA].stats[mode];
    const sB = freshMembers[pB].stats[mode];
    const winnerIsA = match.winnerId === pA;
    const gamesA = sA.wins + sA.losses;
    const gamesB = sB.wins + sB.losses;
    const raceTo = match.raceTo || Math.max(match.score?.[pA] || 1, match.score?.[pB] || 1);

    const eloRes = computeMatchElo(sA.elo, sB.elo, gamesA, gamesB, winnerIsA, raceTo);
    match._computedEloDelta = { [pA]: eloRes.deltaA, [pB]: eloRes.deltaB };

    sA.elo = eloRes.newA;
    sB.elo = eloRes.newB;
    sA.eloHistory.push({ t: match.playedAt, elo: sA.elo, delta: eloRes.deltaA, matchId: match.id });
    sB.eloHistory.push({ t: match.playedAt, elo: sB.elo, delta: eloRes.deltaB, matchId: match.id });
    if (sA.eloHistory.length > 40) sA.eloHistory.shift();
    if (sB.eloHistory.length > 40) sB.eloHistory.shift();

    if (winnerIsA) {
      sA.wins += 1;
      sB.losses += 1;
      sA.currentStreak = (sA.currentStreak || 0) + 1;
      sB.currentStreak = 0;
      if (sA.currentStreak > sA.bestStreak) sA.bestStreak = sA.currentStreak;
    } else {
      sB.wins += 1;
      sA.losses += 1;
      sB.currentStreak = (sB.currentStreak || 0) + 1;
      sA.currentStreak = 0;
      if (sB.currentStreak > sB.bestStreak) sB.bestStreak = sB.currentStreak;
    }

    const framesA = match.score?.[pA] || 0;
    const framesB = match.score?.[pB] || 0;
    sA.framesWon += framesA;
    sA.framesLost += framesB;
    sB.framesWon += framesB;
    sB.framesLost += framesA;

    const frames = match.details?.frames || [];
    if (mode === "snooker") {
      for (const f of frames) {
        const ptsA = f.points?.[pA] || 0;
        const ptsB = f.points?.[pB] || 0;
        const hbA = f.highBreaks?.[pA] || 0;
        const hbB = f.highBreaks?.[pB] || 0;
        const flA = f.foulsConceded?.[pA] || 0;
        const flB = f.foulsConceded?.[pB] || 0;

        sA.totalPointsScored += ptsA;
        sB.totalPointsScored += ptsB;
        sA.foulPointsConceded += flA;
        sB.foulPointsConceded += flB;

        if (hbA > sA.highBreak) sA.highBreak = hbA;
        if (hbB > sB.highBreak) sB.highBreak = hbB;

        const breaksA = f.breaks?.[pA] || (hbA > 0 ? [hbA] : []);
        const breaksB = f.breaks?.[pB] || (hbB > 0 ? [hbB] : []);
        for (const br of breaksA) {
          if (br >= 20) sA.breaks20Plus += 1;
          if (br >= 30) sA.breaks30Plus += 1;
          if (br >= 50) sA.breaks50Plus += 1;
          if (br >= 100) sA.centuries += 1;
        }
        for (const br of breaksB) {
          if (br >= 20) sB.breaks20Plus += 1;
          if (br >= 30) sB.breaks30Plus += 1;
          if (br >= 50) sB.breaks50Plus += 1;
          if (br >= 100) sB.centuries += 1;
        }

        if (f.snookerComebackWinnerId === pA) sA.snookerComebacks += 1;
        if (f.snookerComebackWinnerId === pB) sB.snookerComebacks += 1;
      }
    } else {
      for (const f of frames) {
        const wId = f.winnerId;
        const lId = wId === pA ? pB : pA;
        const wStats = wId === pA ? sA : sB;
        const lStats = lId === pA ? sA : sB;
        if (f.winType === "break_and_run") wStats.breakAndRuns += 1;
        if (f.winType === "golden_break") wStats.goldenBreaks += 1;
        if (f.winType === "eight_ball_foul" || f.winType === "scratch_on_8") {
          lStats.eightBallFouls += 1;
        }
        if (typeof f.loserBallsRemaining === "number" && f.loserBallsRemaining >= 0) {
          wStats.totalOppBallsLeft += f.loserBallsRemaining;
          wStats.oppBallsLeftSamples += 1;
        }
      }
    }

    // Update H2H
    const pairId = getSortedPairId(pA, pB);
    if (!h2hMap[pairId]) {
      const sorted = [pA, pB].sort();
      h2hMap[pairId] = {
        id: pairId,
        players: sorted,
        "8ball": { [sorted[0]]: 0, [sorted[1]]: 0 },
        "9ball": { [sorted[0]]: 0, [sorted[1]]: 0 },
        "snooker": { [sorted[0]]: 0, [sorted[1]]: 0 },
        total: { [sorted[0]]: 0, [sorted[1]]: 0 },
        lastPlayedAt: 0,
        currentStreak: { holderId: null, count: 0 }
      };
    }
    const h = h2hMap[pairId];
    h[mode][match.winnerId] = (h[mode][match.winnerId] || 0) + 1;
    h.total[match.winnerId] = (h.total[match.winnerId] || 0) + 1;
    h.lastPlayedAt = Math.max(h.lastPlayedAt, match.playedAt || 0);
    if (h.currentStreak.holderId === match.winnerId) {
      h.currentStreak.count += 1;
    } else {
      h.currentStreak = { holderId: match.winnerId, count: 1 };
    }
  }

  return { members: freshMembers, h2h: h2hMap };
}
