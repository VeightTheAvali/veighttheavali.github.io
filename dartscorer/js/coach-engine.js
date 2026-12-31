"use strict";

/* ============================================================================
   PRO ANALYTICS: CHECKOUT WEAKNESS COACH, CLUTCH FACTOR & CAREER BADGES
   ============================================================================ */

function analyzeCheckoutWeaknesses(playerId) {
  const matches = (state.completedMatches || []).filter(m =>
    playerId === "all" ? true : m.players?.some(p => p.id === playerId)
  );

  const doubleStats = {}; // "D16" -> { hits, attempts }
  const bands = [
    { key: "2-40",    min: 2,   max: 40,  hits: 0, att: 0 },
    { key: "41-60",   min: 41,  max: 60,  hits: 0, att: 0 },
    { key: "61-90",   min: 61,  max: 90,  hits: 0, att: 0 },
    { key: "91-130",  min: 91,  max: 130, hits: 0, att: 0 },
    { key: "131-170", min: 131, max: 170, hits: 0, att: 0 }
  ];

  const ensureD = (lbl) => {
    if (!doubleStats[lbl]) doubleStats[lbl] = { label: lbl, hits: 0, att: 0 };
    return doubleStats[lbl];
  };

  for (const m of matches) {
    const startScore = m.config?.startScore || 501;
    const outMode = m.config?.outMode || "double";
    const curScores = {};
    (m.players || []).forEach(p => { curScores[p.id] = startScore; });
    let lastLegKey = "";

    for (const v of (m.visits || [])) {
      const legKey = `${v.setNumber}-${v.legNumber}`;
      if (legKey !== lastLegKey) {
        (m.players || []).forEach(p => { curScores[p.id] = startScore; });
        lastLegKey = legKey;
      }
      const pid = v.playerId;
      const before = curScores[pid] ?? startScore;
      const isTarget = playerId === "all" || pid === playerId;

      if (isTarget) {
        // Band tracking whenever player had checkout attempts or checked out
        if ((v.coAttempts || 0) > 0 || v.isCheckout) {
          const b = bands.find(x => before >= x.min && before <= x.max);
          if (b) {
            b.att += Math.max(v.coAttempts || 0, v.isCheckout ? 1 : 0);
            if (v.isCheckout) b.hits += 1;
          }
        }

        // Per-double bed tracking when dart-by-dart/board data exists
        if (Array.isArray(v.darts) && v.darts.length && outMode === "double") {
          let rem = before;
          for (const d of v.darts) {
            const onDouble = rem === 50 || (rem >= 2 && rem <= 40 && rem % 2 === 0);
            if (onDouble) {
              const targetLbl = rem === 50 ? "BULL" : ("D" + (rem / 2));
              const rec = ensureD(targetLbl);
              rec.att += 1;
              if (d.points === rem && d.mult === 2) {
                rec.hits += 1;
                rem = 0;
                break;
              }
            }
            const next = rem - (d.points || 0);
            if (next < 2 && next !== 0) break; // bust
            rem = next;
          }
        }
      }

      if (!v.isBust) {
        curScores[pid] = Math.max(0, before - (v.points || 0));
      }
    }
  }

  const doublesList = Object.values(doubleStats)
    .filter(d => d.att >= 2)
    .map(d => ({ ...d, pct: d.att ? (d.hits / d.att) * 100 : 0 }))
    .sort((a, b) => a.pct - b.pct || b.att - a.att);

  const bandsWithPct = bands.map(b => ({ ...b, pct: b.att ? (b.hits / b.att) * 100 : null }));
  const bogeyBand = bandsWithPct
    .filter(b => b.att >= 2)
    .sort((a, b) => a.pct - b.pct || b.att - a.att)[0] || null;

  return {
    doubles: doublesList,
    weakestDouble: doublesList[0] || null,
    strongestDouble: doublesList.length > 1 ? doublesList[doublesList.length - 1] : null,
    bands: bandsWithPct,
    bogeyBand
  };
}

function launchWeaknessDrill(playerId, targetLabel = "D16") {
  const pid = playerId && playerId !== "all" ? playerId : (state.players[0]?.id || "");
  if (!pid) { toast("Create a player first", "am"); return; }
  ui.practice.playerId = pid;
  if (targetLabel === "c121") {
    ui.practice.mode = "c121";
  } else if (targetLabel === "bobs27") {
    ui.practice.mode = "bobs27";
  } else {
    ui.practice.mode = "target99";
    ui.practice.t99Target = targetLabel;
  }
  ui.tab = "practice";
  if (typeof startPractice === "function") startPractice();
  else render();
}

function computeClutchAnalytics(playerId) {
  const matches = (state.completedMatches || []).filter(m =>
    playerId === "all" ? true : m.players?.some(p => p.id === playerId)
  );

  let decidersPlayed = 0, decidersWon = 0;
  let lastDartAtt = 0, lastDartHits = 0;
  let f9Pts = 0, f9Dts = 0, restPts = 0, restDts = 0;
  let pressPts = 0, pressDts = 0, calmPts = 0, calmDts = 0;
  let actualLegsWon = 0, expectedLegs = 0, legsSampled = 0;

  for (const m of matches) {
    const startScore = m.config?.startScore || 501;
    const is2P = (m.players || []).length === 2;
    const legGoal = legsNeededToWin(m.config || { legsTarget: 3, formatType: "firstTo" });

    // Deciding leg tracking (per-set, accounting for twoClearLegs)
    if (is2P && Array.isArray(m.legHistory) && m.legHistory.length && !m.config?.twoClearLegs) {
      let w0 = 0, w1 = 0, curSet = null;
      const p0 = m.players[0].id, p1 = m.players[1].id;
      for (const lh of m.legHistory) {
        const sNum = lh.setNumber || 1;
        if (curSet !== null && sNum !== curSet) { w0 = 0; w1 = 0; }
        curSet = sNum;
        if (legGoal > 1 && w0 === legGoal - 1 && w1 === legGoal - 1) {
          if (playerId === p0 || playerId === p1) {
            decidersPlayed++;
            if (lh.winnerId === playerId) decidersWon++;
          } else if (playerId === "all") {
            decidersPlayed++;
          }
        }
        if (lh.winnerId === p0) w0++;
        else if (lh.winnerId === p1) w1++;
      }
    }

    // Group visits per leg for first-9 vs rest, pressure avg, and expected legs
    const byLeg = {};
    for (const v of (m.visits || [])) {
      const k = `${v.setNumber}-${v.legNumber}`;
      if (!byLeg[k]) byLeg[k] = [];
      byLeg[k].push(v);
    }

    for (const [legKey, visits] of Object.entries(byLeg)) {
      const scores = {};
      const visitIdx = {};
      const legPts = {};
      const legDts = {};
      (m.players || []).forEach(p => { scores[p.id] = startScore; visitIdx[p.id] = 0; legPts[p.id] = 0; legDts[p.id] = 0; });

      for (const v of visits) {
        const pid = v.playerId;
        const pts = v.isBust ? 0 : (v.points || 0);
        const dts = v.dartsUsed || 3;
        const isTarget = playerId === "all" || pid === playerId;
        const oppOnFinish = Object.entries(scores).some(([oid, sc]) => oid !== pid && sc <= 170 && sc > 0);

        if (isTarget) {
          if (visitIdx[pid] < 3) { f9Pts += pts; f9Dts += dts; }
          else { restPts += pts; restDts += dts; }

          if (oppOnFinish) { pressPts += pts; pressDts += dts; }
          else { calmPts += pts; calmDts += dts; }

          // Last-dart-in-hand checkout tracking
          if (v.isCheckout && dts === 3) {
            lastDartAtt++;
            lastDartHits++;
          } else if (!v.isCheckout && (v.coAttempts || 0) >= 1 && dts === 3) {
            lastDartAtt++;
          }
        }

        visitIdx[pid] = (visitIdx[pid] || 0) + 1;
        legPts[pid] = (legPts[pid] || 0) + pts;
        legDts[pid] = (legDts[pid] || 0) + dts;
        if (!v.isBust) scores[pid] = Math.max(0, (scores[pid] ?? startScore) - pts);
      }

      // Expected legs vs actual legs in 2P matches
      if (is2P && playerId !== "all") {
        const oppId = m.players[0].id === playerId ? m.players[1].id : m.players[0].id;
        const myAvg = legDts[playerId] ? (legPts[playerId] / legDts[playerId]) * 3 : 0;
        const oppAvg = legDts[oppId] ? (legPts[oppId] / legDts[oppId]) * 3 : 0;
        if (myAvg > 0 && oppAvg > 0) {
          const [sNum, lNum] = legKey.split("-").map(Number);
          const lh = (m.legHistory || []).find(x => x.setNumber === sNum && x.legNumber === lNum);
          if (lh) {
            legsSampled++;
            if (lh.winnerId === playerId) actualLegsWon++;
            expectedLegs += 1 / (1 + Math.exp(-(myAvg - oppAvg) / 10));
          }
        }
      }
    }
  }

  const f9Avg = f9Dts ? (f9Pts / f9Dts) * 3 : 0;
  const restAvg = restDts ? (restPts / restDts) * 3 : 0;
  const pressAvg = pressDts ? (pressPts / pressDts) * 3 : 0;
  const calmAvg = calmDts ? (calmPts / calmDts) * 3 : 0;

  return {
    decidersPlayed,
    decidersWon,
    deciderPct: playerId !== "all" && decidersPlayed ? (decidersWon / decidersPlayed) * 100 : null,
    lastDartAtt,
    lastDartHits,
    lastDartPct: lastDartAtt ? (lastDartHits / lastDartAtt) * 100 : null,
    f9Avg,
    restAvg,
    dropoff: f9Dts && restDts ? restAvg - f9Avg : null,
    pressAvg,
    calmAvg,
    pressureDiff: pressDts && calmDts ? pressAvg - calmAvg : null,
    legsSampled,
    actualLegsWon,
    expectedLegs,
    clutchLegsDiff: legsSampled ? actualLegsWon - expectedLegs : null
  };
}

function computeActivityStreakDays(playerId) {
  const days = new Set();
  const addTs = (ts) => {
    if (!ts) return;
    const d = new Date(ts);
    days.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
  };
  (state.completedMatches || []).forEach(m => {
    if (playerId === "all" || m.players?.some(p => p.id === playerId)) addTs(m.completedAt || m.createdAt);
  });
  (state.practiceHistory || []).forEach(h => {
    if (playerId === "all" || h.playerId === playerId) addTs(h.completedAt || h.ts);
  });
  if (!days.size) return { current: 0, best: 0 };

  const sorted = Array.from(days)
    .map(s => { const [y, mo, da] = s.split("-").map(Number); return new Date(y, mo - 1, da).getTime(); })
    .sort((a, b) => a - b);

  let best = 1, run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const diffDays = Math.round((sorted[i] - sorted[i - 1]) / 86400000);
    if (diffDays === 1) { run++; if (run > best) best = run; }
    else if (diffDays > 1) run = 1;
  }

  const today = new Date();
  const todayMs = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const lastMs = sorted[sorted.length - 1];
  const gap = Math.round((todayMs - lastMs) / 86400000);
  let current = 0;
  if (gap <= 1) {
    current = 1;
    for (let i = sorted.length - 2; i >= 0; i--) {
      if (Math.round((sorted[i + 1] - sorted[i]) / 86400000) === 1) current++;
      else break;
    }
  }
  return { current, best };
}

function computePlayerBadges(playerId) {
  const matches = (state.completedMatches || []).filter(m =>
    playerId === "all" ? true : m.players?.some(p => p.id === playerId)
  );

  let has180 = false, hasBigFish = false, hasTonCo = false, hasSub15 = false;
  let hasWhitewash = false, totalBreaks = 0, totalTons = 0;

  for (const m of matches) {
    const stats = computeMatchStats(m);
    const pIds = playerId === "all" ? m.players.map(x => x.id) : [playerId];
    for (const pid of pIds) {
      const st = stats[pid];
      if (!st) continue;
      if (st.c180 > 0) has180 = true;
      if (st.highCo >= 170) hasBigFish = true;
      if (st.highCo >= 100) hasTonCo = true;
      if (st.bestLegDarts && st.bestLegDarts <= 15 && (m.config?.startScore || 501) >= 501) hasSub15 = true;
      totalBreaks += st.breaks || 0;
      totalTons += st.c100 || 0;

      if (m.winnerId === pid && m.players.length === 2) {
        const me = m.players.find(x => x.id === pid);
        const opp = m.players.find(x => x.id !== pid);
        if (me && opp && me.legsWon >= 3 && opp.legsWon === 0 && (m.config?.setsTarget || 1) === 1) {
          hasWhitewash = true;
        }
      }
    }
  }

  const streak = computeActivityStreakDays(playerId);
  const clutch = computeClutchAnalytics(playerId);

  return [
    { id: "first180",   icon: "🎯", name: "Maximum 180",      desc: "Hit a 180 visit",                        unlocked: has180 },
    { id: "bigfish",    icon: "🐟", name: "Big Fish (170)",   desc: "Check out 170",                          unlocked: hasBigFish },
    { id: "tonco",      icon: "⚡", name: "Ton+ Finish",      desc: "Check out 100 or higher",                unlocked: hasTonCo },
    { id: "sub15",      icon: "🔥", name: "Sub-15 Leg",       desc: "Win a 501+ leg in 15 darts or fewer",    unlocked: hasSub15 },
    { id: "whitewash",  icon: "🧹", name: "Whitewash",        desc: "Win a 3+ leg match without losing a leg", unlocked: hasWhitewash },
    { id: "breaks10",   icon: "💥", name: "Break Artist",     desc: "Record 10+ career breaks of throw",      unlocked: totalBreaks >= 10 },
    { id: "tons100",    icon: "💯", name: "Centurion",        desc: "Hit 100+ career visits of 100+",         unlocked: totalTons >= 100 },
    { id: "streak7",    icon: "📅", name: "7-Day Streak",     desc: "Play or practice 7 days in a row",       unlocked: streak.best >= 7 },
    { id: "clutch",     icon: "🧊", name: "Ice Cold",         desc: "60%+ deciding-leg win rate (3+ played)", unlocked: clutch.decidersPlayed >= 3 && clutch.deciderPct >= 60 }
  ];
}

function computeRollingForm(playerId, limit = 5) {
  if (!playerId || String(playerId).startsWith("bot_") || String(playerId).startsWith("ghost::")) return null;
  const all = (state.completedMatches || [])
    .filter(m => Array.isArray(m.players) && m.players.length >= 2 && m.players.some(p => p.id === playerId));
  if (!all.length) return null;

  let carPts = 0, carDts = 0;
  all.forEach(m => {
    const st = computeMatchStats(m)[playerId];
    if (st) { carPts += st.pts || 0; carDts += st.dts || 0; }
  });
  const careerAvg = carDts ? (carPts / carDts) * 3 : 0;

  const recent = all.slice(0, limit);
  let recPts = 0, recDts = 0;
  const results = recent.slice().reverse().map(m => {
    const st = computeMatchStats(m)[playerId];
    if (st) { recPts += st.pts || 0; recDts += st.dts || 0; }
    return m.winnerId === playerId ? "W" : "L";
  });
  const recentAvg = recDts ? (recPts / recDts) * 3 : 0;
  const deltaAvg = all.length > limit ? recentAvg - careerAvg : 0;

  return { results, recentAvg, careerAvg, deltaAvg, total: all.length };
}

function renderRollingFormHTML(playerId, limit = 5) {
  const f = computeRollingForm(playerId, limit);
  if (!f || !f.results.length) return "";
  const dots = f.results.map(r => `<span class="form-dot ${r === "W" ? "w" : "l"}">${r}</span>`).join("");
  const deltaBit = Math.abs(f.deltaAvg) >= 0.3
    ? `<span class="text-xs num fw-bold" style="margin-left:4px; color:${f.deltaAvg > 0 ? "#5ee6a8" : "var(--crimson-text)"};">${f.deltaAvg > 0 ? "↑ +" : "↓ "}${f.deltaAvg.toFixed(1)}</span>`
    : "";
  return `<span class="form-strip" title="Last ${f.results.length} matches · Recent 3DA ${f.recentAvg.toFixed(1)} vs Career ${f.careerAvg.toFixed(1)}">${dots}${deltaBit}</span>`;
}
