"use strict";

/* ============================================================================
   9. LOCAL LEAGUES & TOURNAMENTS (Round-Robin, Single-Elim, Double-Elim)
   ============================================================================ */
function getTourneyDraftStages(d) {
  const count = Math.max(2, d.playerIds.length);
  const stages = [];
  if (d.type === "roundRobin") {
    const rounds = count % 2 === 1 ? count : count - 1;
    for (let r = 1; r <= rounds; r++) {
      stages.push({ key: "RR_" + r, label: "Round " + r });
    }
    return stages;
  }
  const size = Math.max(2, nextPow2(count));
  const R = Math.log2(size);
  const wbName = (r) => {
    const rem = R - r;
    if (d.type === "singleElim") {
      if (rem === 0) return "Final";
      if (rem === 1) return "Semi-Finals";
      if (rem === 2) return "Quarter-Finals";
      return "Round " + r;
    }
    return rem === 0 ? "WB Final" : "WB Round " + r;
  };
  for (let r = 1; r <= R; r++) {
    stages.push({ key: "WB_" + r, label: wbName(r) });
  }
  if (d.type === "doubleElim") {
    const lbRounds = Math.max(0, 2 * (R - 1));
    for (let lr = 1; lr <= lbRounds; lr++) {
      stages.push({ key: "LB_" + lr, label: lr === lbRounds ? "LB Final" : "LB Round " + lr });
    }
    stages.push({ key: "GF_1", label: "Grand Final" });
    stages.push({ key: "GF_2", label: "Bracket Reset" });
  }
  return stages;
}

function resolveStageConfig(stageOverrides, key, defaultCfg) {
  const ov = (stageOverrides && stageOverrides[key]) || {};
  return {
    setsTarget: Number(ov.sets) || Number(defaultCfg.setsTarget) || 1,
    legsTarget: Number(ov.legs) || Number(defaultCfg.legsTarget) || 3,
    formatType: ov.formatType || defaultCfg.formatType || "firstTo",
    twoClearLegs: ov.twoClearLegs !== undefined ? !!ov.twoClearLegs : !!defaultCfg.twoClearLegs
  };
}

function generateRoundRobinFixtures(playerIds, stageOverrides = {}, defaultCfg = {}) {
  const list = [...playerIds];
  if (list.length % 2 === 1) list.push(null); // BYE
  const rounds = list.length - 1;
  const half = list.length / 2;
  const fixtures = [];

  for (let r = 0; r < rounds; r++) {
    const sc = resolveStageConfig(stageOverrides, "RR_" + (r + 1), defaultCfg);
    for (let i = 0; i < half; i++) {
      const a = list[i];
      const b = list[list.length - 1 - i];
      if (a && b) {
        fixtures.push({
          id: uid("fx"),
          round: r + 1,
          p1: a, p2: b,
          status: "pending",
          winnerId: null,
          p1Legs: 0, p2Legs: 0,
          matchId: null,
          setsTarget: sc.setsTarget,
          legsTarget: sc.legsTarget,
          formatType: sc.formatType,
          twoClearLegs: sc.twoClearLegs
        });
      }
    }
    list.splice(1, 0, list.pop());
  }
  return fixtures;
}

function nextPow2(n) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

// Match order by seed strength, e.g. 4 matches -> [0, 3, 1, 2]
function seedOrder(count) {
  if (count <= 1) return [0];
  return seedOrder(count / 2).flatMap(x => [x, count - 1 - x]);
}

// Order players by ascending numeric seed, keeping unseeded players in selection order
function sortPlayersBySeed(playerIds) {
  return playerIds
    .map((id, idx) => {
      const num = parseInt(getPlayer(id).seed, 10);
      return { id, idx, seed: Number.isFinite(num) && num > 0 ? num : Infinity };
    })
    .sort((a, b) => a.seed - b.seed || a.idx - b.idx)
    .map(x => x.id);
}

// First-round slots with standard tournament seeding (1vN, 2vN-1...) and BYEs to top seeds
function buildFirstRoundSlots(playerIds) {
  const ordered = sortPlayersBySeed(playerIds);
  const size = Math.max(2, nextPow2(ordered.length));
  return seedOrder(size).map(idx => ordered[idx] || "BYE");
}

function generateSingleElimBracket(playerIds, stageOverrides = {}, defaultCfg = {}) {
  const shuffled = buildFirstRoundSlots(playerIds);
  const size = shuffled.length;

  const totalRounds = Math.log2(size);
  const rounds = [];

  for (let r = 1; r <= totalRounds; r++) {
    const sc = resolveStageConfig(stageOverrides, "WB_" + r, defaultCfg);
    const count = size / Math.pow(2, r);
    const matches = [];
    for (let i = 0; i < count; i++) {
      matches.push({
        id: uid("bm"),
        bracket: "WB",
        round: r,
        index: i,
        p1: r === 1 ? shuffled[i * 2] : null,
        p2: r === 1 ? shuffled[i * 2 + 1] : null,
        winnerId: null,
        p1Legs: 0, p2Legs: 0,
        status: "pending",
        setsTarget: sc.setsTarget,
        legsTarget: sc.legsTarget,
        formatType: sc.formatType,
        twoClearLegs: sc.twoClearLegs,
        nextWin: r < totalRounds ? { bracket: "WB", round: r + 1, index: Math.floor(i / 2), slot: i % 2 === 0 ? "p1" : "p2" } : null,
        nextLose: null
      });
    }
    rounds.push(matches);
  }

  const t = { wb: rounds, lb: [], gf: [] };
  propagateBracket(t);
  return t;
}

function generateDoubleElimBracket(playerIds, stageOverrides = {}, defaultCfg = {}) {
  const shuffled = buildFirstRoundSlots(playerIds);
  const size = shuffled.length;
  const R = Math.log2(size);

  const wb = [];
  for (let r = 1; r <= R; r++) {
    const sc = resolveStageConfig(stageOverrides, "WB_" + r, defaultCfg);
    const count = size / Math.pow(2, r);
    const ms = [];
    for (let i = 0; i < count; i++) {
      ms.push({
        id: uid("wm"),
        bracket: "WB",
        round: r,
        index: i,
        p1: r === 1 ? shuffled[i * 2] : null,
        p2: r === 1 ? shuffled[i * 2 + 1] : null,
        winnerId: null, p1Legs: 0, p2Legs: 0,
        status: "pending",
        setsTarget: sc.setsTarget,
        legsTarget: sc.legsTarget,
        formatType: sc.formatType,
        twoClearLegs: sc.twoClearLegs,
        nextWin: r < R ? { bracket: "WB", round: r + 1, index: Math.floor(i / 2), slot: i % 2 === 0 ? "p1" : "p2" } : { bracket: "GF", round: 1, index: 0, slot: "p1" },
        nextLose: null
      });
    }
    wb.push(ms);
  }

  const lb = [];
  if (R === 1) {
    // 2-player double elim: WB R1 loser directly goes to Grand Final slot p2
    wb[0][0].nextLose = { bracket: "GF", round: 1, index: 0, slot: "p2" };
  } else {
    const lbRoundCount = 2 * (R - 1);
    for (let lr = 1; lr <= lbRoundCount; lr++) {
      const sc = resolveStageConfig(stageOverrides, "LB_" + lr, defaultCfg);
      const isOdd = lr % 2 === 1;
      const count = isOdd
        ? (lr === 1 ? size / 4 : lb[lr - 2].length / 2)
        : lb[lr - 2].length;
      const ms = [];
      for (let i = 0; i < count; i++) {
        ms.push({
          id: uid("lm"),
          bracket: "LB",
          round: lr,
          index: i,
          p1: null, p2: null,
          winnerId: null, p1Legs: 0, p2Legs: 0,
          status: "pending",
          setsTarget: sc.setsTarget,
          legsTarget: sc.legsTarget,
          formatType: sc.formatType,
          twoClearLegs: sc.twoClearLegs,
          nextWin: lr < lbRoundCount
            ? (isOdd
                ? { bracket: "LB", round: lr + 1, index: i, slot: "p1" }
                : { bracket: "LB", round: lr + 1, index: Math.floor(i / 2), slot: i % 2 === 0 ? "p1" : "p2" })
            : { bracket: "GF", round: 1, index: 0, slot: "p2" },
          nextLose: null
        });
      }
      lb.push(ms);
    }

    // Wire WB losers into LB
    wb[0].forEach((m, i) => {
      m.nextLose = { bracket: "LB", round: 1, index: Math.floor(i / 2), slot: i % 2 === 0 ? "p1" : "p2" };
    });
    for (let wr = 2; wr <= R; wr++) {
      const lr = 2 * wr - 2;
      const count = wb[wr - 1].length;
      wb[wr - 1].forEach((m, i) => {
        m.nextLose = { bracket: "LB", round: lr, index: count - 1 - i, slot: "p2" };
      });
    }
  }

  const scGF1 = resolveStageConfig(stageOverrides, "GF_1", defaultCfg);
  const scGF2 = resolveStageConfig(stageOverrides, "GF_2", defaultCfg);
  const gf = [
    [{
      id: uid("gf"), bracket: "GF", round: 1, index: 0, label: "Grand Final",
      p1: null, p2: null, winnerId: null, p1Legs: 0, p2Legs: 0,
      status: "pending", active: true,
      setsTarget: scGF1.setsTarget, legsTarget: scGF1.legsTarget,
      formatType: scGF1.formatType, twoClearLegs: scGF1.twoClearLegs,
      nextWin: null, nextLose: null
    }],
    [{
      id: uid("gf"), bracket: "GF", round: 2, index: 0, label: "Bracket Reset Final",
      p1: null, p2: null, winnerId: null, p1Legs: 0, p2Legs: 0,
      status: "standby", active: false,
      setsTarget: scGF2.setsTarget, legsTarget: scGF2.legsTarget,
      formatType: scGF2.formatType, twoClearLegs: scGF2.twoClearLegs,
      nextWin: null, nextLose: null
    }]
  ];

  const t = { wb, lb, gf };
  propagateBracket(t);
  return t;
}

function getBracketMatch(bracket, ref) {
  if (!ref) return null;
  if (ref.bracket === "WB") return bracket.wb[ref.round - 1]?.[ref.index] || null;
  if (ref.bracket === "LB") return bracket.lb[ref.round - 1]?.[ref.index] || null;
  if (ref.bracket === "GF") return bracket.gf[ref.round - 1]?.[ref.index] || null;
  return null;
}

function propagateBracket(bracket) {
  let changed = true;
  let guard = 0;
  while (changed && guard < 40) {
    changed = false;
    guard++;
    const all = [...bracket.wb.flat(), ...bracket.lb.flat(), ...bracket.gf.flat()];
    for (const m of all) {
      if (m.status === "standby" || m.status === "done") continue;
      if (m.p1 === "BYE" && m.p2 && m.p2 !== "BYE") {
        setBracketWinner(bracket, m, m.p2, "BYE");
        changed = true;
      } else if (m.p2 === "BYE" && m.p1 && m.p1 !== "BYE") {
        setBracketWinner(bracket, m, m.p1, "BYE");
        changed = true;
      } else if (m.p1 === "BYE" && m.p2 === "BYE") {
        setBracketWinner(bracket, m, "BYE", "BYE");
        changed = true;
      }
    }
  }
}

function setBracketWinner(bracket, m, winnerId, loserId) {
  m.winnerId = winnerId;
  m.status = "done";
  if (m.nextWin) {
    const tgt = getBracketMatch(bracket, m.nextWin);
    if (tgt && tgt[m.nextWin.slot] !== winnerId) tgt[m.nextWin.slot] = winnerId;
  }
  if (m.nextLose) {
    const tgt = getBracketMatch(bracket, m.nextLose);
    if (tgt && tgt[m.nextLose.slot] !== loserId) tgt[m.nextLose.slot] = loserId;
  }
  // Double-elim Grand Final Bracket Reset check
  if (m.bracket === "GF" && m.round === 1 && bracket.gf.length > 1) {
    const gf2 = bracket.gf[1][0];
    if (winnerId === m.p2 && m.p1 && m.p1 !== "BYE") {
      gf2.active = true;
      gf2.status = "pending";
      gf2.p1 = m.p1;
      gf2.p2 = m.p2;
    } else {
      gf2.active = false;
      gf2.status = "standby";
      gf2.p1 = null; gf2.p2 = null; gf2.winnerId = null;
    }
  }
}

function createTournament() {
  pruneTourneyDraftPlayers();
  const d = ui.tourney.draft;
  if (!d.name.trim()) { toast("Enter an event name", "am"); return; }
  if (d.playerIds.length < 2) { toast("Select at least 2 players", "am"); return; }

  const baseCfg = {
    startScore: Number(d.startScore) || 501,
    inMode: d.inMode,
    outMode: d.outMode,
    formatType: d.formatType,
    legsTarget: Number(d.legs) || 3,
    setsTarget: Number(d.sets) || 1,
    alternateThrow: true,
    twoClearLegs: !!d.twoClearLegs,
    suddenDeathCap: Number(d.suddenDeathCap) || 0,
    coPrompt: ui.setup.coPrompt,
    tvLayout: ui.setup.tvLayout
  };

  const t = {
    id: uid("tr"),
    name: d.name.trim(),
    type: d.type,
    createdAt: Date.now(),
    playerIds: [...d.playerIds],
    config: baseCfg,
    fixtures: d.type === "roundRobin" ? generateRoundRobinFixtures(d.playerIds, d.stageOverrides, baseCfg) : [],
    bracket: d.type === "singleElim"
      ? generateSingleElimBracket(d.playerIds, d.stageOverrides, baseCfg)
      : d.type === "doubleElim"
        ? generateDoubleElimBracket(d.playerIds, d.stageOverrides, baseCfg)
        : null
  };

  state.tournaments.unshift(t);
  ui.tourney.selectedId = t.id;
  ui.tourney.view = "detail";
  ui.tourney.draft.name = "";
  ui.tourney.draft.stageOverrides = {};
  saveState();
  toast(`${t.name} created`, "em");
  render();
}

function findTourneyFixture(t, fixtureId) {
  if (t.type === "roundRobin") return t.fixtures.find(f => f.id === fixtureId) || null;
  if (!t.bracket) return null;
  return [...t.bracket.wb.flat(), ...t.bracket.lb.flat(), ...t.bracket.gf.flat()].find(m => m.id === fixtureId) || null;
}

function getTournamentChampion(t) {
  if (!t) return null;
  if (t.type === "roundRobin") {
    if (!t.fixtures || !t.fixtures.length || !t.fixtures.every(f => f.status === "done")) return null;
    const standings = computeRoundRobinStandings(t);
    const top = standings[0];
    if (!top) return null;
    const second = standings[1] || null;
    return {
      winnerId: top.id,
      runnerUpId: second ? second.id : null,
      label: "League Champion",
      summary: `${top.w}W – ${top.l}L · ${top.pts} pts`
    };
  }
  if (t.type === "singleElim" && t.bracket && t.bracket.wb.length) {
    const fin = t.bracket.wb[t.bracket.wb.length - 1][0];
    if (!fin || fin.status !== "done" || !fin.winnerId || fin.winnerId === "BYE") return null;
    const runnerUpId = fin.winnerId === fin.p1 ? fin.p2 : fin.p1;
    return {
      winnerId: fin.winnerId,
      runnerUpId: runnerUpId && runnerUpId !== "BYE" ? runnerUpId : null,
      label: "Tournament Champion",
      summary: `Final ${fin.p1Legs}–${fin.p2Legs}`
    };
  }
  if (t.type === "doubleElim" && t.bracket && t.bracket.gf.length) {
    const gf1 = t.bracket.gf[0]?.[0];
    const gf2 = t.bracket.gf[1]?.[0];
    const deciding = gf2 && gf2.active ? gf2 : gf1;
    if (!deciding || deciding.status !== "done" || !deciding.winnerId || deciding.winnerId === "BYE") return null;
    const runnerUpId = deciding.winnerId === deciding.p1 ? deciding.p2 : deciding.p1;
    return {
      winnerId: deciding.winnerId,
      runnerUpId: runnerUpId && runnerUpId !== "BYE" ? runnerUpId : null,
      label: "Tournament Champion",
      summary: `${deciding === gf2 ? "Bracket Reset" : "Grand Final"} ${deciding.p1Legs}–${deciding.p2Legs}`
    };
  }
  return null;
}

function applyTournamentMatchResult(completedMatch) {
  const { tourneyId, fixtureId } = completedMatch.meta || {};
  const t = state.tournaments.find(x => x.id === tourneyId);
  if (!t) return;
  const fx = findTourneyFixture(t, fixtureId);
  if (!fx) return;

  const p1Rec = completedMatch.players.find(p => p.id === fx.p1);
  const p2Rec = completedMatch.players.find(p => p.id === fx.p2);
  fx.p1Legs = p1Rec ? (completedMatch.config.setsTarget > 1 ? p1Rec.setsWon : p1Rec.legsWon) : 0;
  fx.p2Legs = p2Rec ? (completedMatch.config.setsTarget > 1 ? p2Rec.setsWon : p2Rec.legsWon) : 0;
  fx.usedSets = completedMatch.config.setsTarget > 1;
  fx.matchId = completedMatch.id;
  // Drop leftover saved copies of this fixture
  state.savedMatches = state.savedMatches.filter(m => !(m.meta && m.meta.tourneyId === t.id && m.meta.fixtureId === fx.id));

  if (t.type === "roundRobin") {
    fx.winnerId = completedMatch.winnerId;
    fx.status = "done";
  } else if (t.bracket) {
    const loserId = completedMatch.winnerId === fx.p1 ? fx.p2 : fx.p1;
    setBracketWinner(t.bracket, fx, completedMatch.winnerId, loserId);
    propagateBracket(t.bracket);
    if (fx.bracket === "GF" && fx.round === 1 && t.bracket.gf[1]?.[0]?.active) {
      toast("Bracket reset. Grand Final 2 added", "am");
    }
  }
  const champ = getTournamentChampion(t);
  if (champ) {
    toast(`${getPlayer(champ.winnerId).name} wins ${t.name}!`, "am");
  }
}

function launchTourneyFixture(tourneyId, fixtureId, withBullUp = false) {
  const t = state.tournaments.find(x => x.id === tourneyId);
  if (!t) return;
  const fx = findTourneyFixture(t, fixtureId);
  if (!fx || !fx.p1 || !fx.p2 || fx.p1 === "BYE" || fx.p2 === "BYE") return;
  const saved = state.savedMatches.find(m => m.meta && m.meta.tourneyId === t.id && m.meta.fixtureId === fx.id);
  if (saved) {
    toast("Resuming saved match", "am");
    resumeSavedMatch(saved.id);
    return;
  }
  const matchType = t.type === "roundRobin" ? "league" : "tournament";
  const meta = { tourneyId: t.id, fixtureId: fx.id };
  const cfg = {
    ...t.config,
    setsTarget: fx.setsTarget ?? t.config.setsTarget,
    legsTarget: fx.legsTarget ?? t.config.legsTarget,
    formatType: fx.formatType ?? t.config.formatType,
    twoClearLegs: fx.twoClearLegs !== undefined ? fx.twoClearLegs : t.config.twoClearLegs,
    tvLayout: ui.setup.tvLayout
  };
  if (withBullUp) startBullUp(cfg, [fx.p1, fx.p2], matchType, meta);
  else startX01Match(cfg, [fx.p1, fx.p2], matchType, meta);
}

function removeFixtureMatchesFromState(tourneyId, fx) {
  if (!fx) return;
  const matchId = fx.matchId;
  state.completedMatches = state.completedMatches.filter(m =>
    !(
      (matchId && m.id === matchId) ||
      (m.meta && m.meta.tourneyId === tourneyId && m.meta.fixtureId === fx.id)
    )
  );
  const removedSaved = state.savedMatches.filter(m => m.meta && m.meta.tourneyId === tourneyId && m.meta.fixtureId === fx.id);
  if (removedSaved.some(m => m.id === ui.activeMatchId)) {
    cancelBotThrow();
    ui.activeMatchId = null;
  }
  state.savedMatches = state.savedMatches.filter(m => !(m.meta && m.meta.tourneyId === tourneyId && m.meta.fixtureId === fx.id));
}

function resetBracketFixtureCascade(t, fx, visited) {
  if (!fx || visited.has(fx.id)) return;
  visited.add(fx.id);

  removeFixtureMatchesFromState(t.id, fx);
  fx.status = "pending";
  fx.winnerId = null;
  fx.p1Legs = 0;
  fx.p2Legs = 0;
  fx.matchId = null;

  for (const ref of [fx.nextWin, fx.nextLose]) {
    if (!ref) continue;
    const nxt = getBracketMatch(t.bracket, ref);
    if (!nxt) continue;
    if (nxt.status === "done" || nxt.winnerId) {
      resetBracketFixtureCascade(t, nxt, visited);
    } else {
      removeFixtureMatchesFromState(t.id, nxt);
    }
    nxt[ref.slot] = null;
  }

  if (fx.bracket === "GF" && fx.round === 1 && t.bracket.gf.length > 1) {
    const gf2 = t.bracket.gf[1][0];
    removeFixtureMatchesFromState(t.id, gf2);
    gf2.active = false;
    gf2.status = "standby";
    gf2.p1 = null;
    gf2.p2 = null;
    gf2.winnerId = null;
    gf2.p1Legs = 0;
    gf2.p2Legs = 0;
    gf2.matchId = null;
  }
}

function resetTourneyFixture(tourneyId, fixtureId) {
  const t = state.tournaments.find(x => x.id === tourneyId);
  if (!t) return;
  const fx = findTourneyFixture(t, fixtureId);
  if (!fx) return;

  if (t.bracket) {
    resetBracketFixtureCascade(t, fx, new Set());
  } else {
    removeFixtureMatchesFromState(t.id, fx);
    fx.status = "pending";
    fx.winnerId = null;
    fx.p1Legs = 0;
    fx.p2Legs = 0;
    fx.matchId = null;
  }

  saveState();
  if (typeof publishTournamentToVenue === "function" && typeof getActiveVenue === "function" && getActiveVenue()) {
    publishTournamentToVenue(t.id, true);
  }
  toast("Match result reset", "am");
  render();
}

function formatMatchRuleBadge(fx, defaultCfg) {
  const ft = (fx.formatType || defaultCfg.formatType) === "bestOf" ? "BO" : "FT";
  const sets = fx.setsTarget ?? defaultCfg.setsTarget ?? 1;
  const legs = fx.legsTarget ?? defaultCfg.legsTarget ?? 3;
  const cl = (fx.twoClearLegs !== undefined ? fx.twoClearLegs : defaultCfg.twoClearLegs) ? " · 2CL" : "";
  return sets > 1 ? `${ft}${sets}S · ${legs}L${cl}` : `${ft}${legs}L${cl}`;
}

function setTourneyStageOverride(stageKey, field, val) {
  if (!ui.tourney.draft.stageOverrides) ui.tourney.draft.stageOverrides = {};
  const cur = ui.tourney.draft.stageOverrides[stageKey] || {
    sets: ui.tourney.draft.sets,
    legs: ui.tourney.draft.legs
  };
  cur[field] = Number(val);
  ui.tourney.draft.stageOverrides[stageKey] = cur;
  render();
}

function openFixtureFormatSheet(tourneyId, fixtureId) {
  const t = state.tournaments.find(x => x.id === tourneyId);
  if (!t) return;
  const fx = findTourneyFixture(t, fixtureId);
  if (!fx) return;
  const sets = fx.setsTarget ?? t.config.setsTarget ?? 1;
  const legs = fx.legsTarget ?? t.config.legsTarget ?? 3;
  const formatType = fx.formatType ?? t.config.formatType ?? "firstTo";
  const twoClear = fx.twoClearLegs !== undefined ? !!fx.twoClearLegs : !!t.config.twoClearLegs;
  const p1Name = fx.p1 && fx.p1 !== "BYE" ? getPlayer(fx.p1).name : "TBD";
  const p2Name = fx.p2 && fx.p2 !== "BYE" ? getPlayer(fx.p2).name : "TBD";

  window.__fxEditTwoClear = twoClear;
  openSheet(`
    <div class="sheet-title"><span>Match Format</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="muted text-xs mb-2">Customize sets &amp; legs specifically for <strong>${esc(p1Name)} vs ${esc(p2Name)}</strong>.</div>
    <label class="field-label">Format Rule</label>
    <select class="select mb-2" id="fx-fmt">
      <option value="firstTo" ${formatType === "firstTo" ? "selected" : ""}>First to X</option>
      <option value="bestOf" ${formatType === "bestOf" ? "selected" : ""}>Best of X</option>
    </select>
    <div class="grid-2 mb-2">
      <div>
        <label class="field-label">Sets</label>
        <select class="select" id="fx-sets">
          ${[1, 2, 3, 4, 5, 6, 7, 9, 11, 13].map(n => `<option value="${n}" ${sets === n ? "selected" : ""}>${n} Set${n > 1 ? "s" : ""}</option>`).join("")}
        </select>
      </div>
      <div>
        <label class="field-label">Legs per Set</label>
        <select class="select" id="fx-legs">
          ${[1, 2, 3, 4, 5, 6, 7, 9, 11, 13].map(n => `<option value="${n}" ${legs === n ? "selected" : ""}>${n} Leg${n > 1 ? "s" : ""}</option>`).join("")}
        </select>
      </div>
    </div>
    <div class="toggle-row mb-2">
      <div><div class="fw-bold text-sm">Two Clear Legs</div><div class="text-xs muted">Must lead by 2 legs to win set/match</div></div>
      <div class="switch ${twoClear ? "on" : ""}" id="fx-2cl" onclick="window.__fxEditTwoClear=!window.__fxEditTwoClear; this.classList.toggle('on', window.__fxEditTwoClear);"></div>
    </div>
    <button class="btn btn-primary btn-block" onclick="saveFixtureFormat('${t.id}','${fx.id}')">Save Match Format</button>
  `);
}

function saveFixtureFormat(tourneyId, fixtureId) {
  const t = state.tournaments.find(x => x.id === tourneyId);
  if (!t) return;
  const fx = findTourneyFixture(t, fixtureId);
  if (!fx) return;
  fx.formatType = document.getElementById("fx-fmt")?.value || t.config.formatType;
  fx.setsTarget = parseInt(document.getElementById("fx-sets")?.value, 10) || 1;
  fx.legsTarget = parseInt(document.getElementById("fx-legs")?.value, 10) || 3;
  fx.twoClearLegs = !!window.__fxEditTwoClear;
  saveState();
  closeSheet();
  toast(`Updated match format (${formatMatchRuleBadge(fx, t.config)})`, "em");
  render();
}

function computeRoundRobinStandings(t) {
  const map = {};
  t.playerIds.forEach(pid => {
    map[pid] = { id: pid, p: 0, w: 0, l: 0, lf: 0, la: 0, pts: 0, scoredPts: 0, darts: 0 };
  });

  t.fixtures.filter(f => f.status === "done").forEach(f => {
    const a = map[f.p1], b = map[f.p2];
    if (!a || !b) return;
    a.p++; b.p++;
    a.lf += f.p1Legs; a.la += f.p2Legs;
    b.lf += f.p2Legs; b.la += f.p1Legs;
    if (f.winnerId === f.p1) { a.w++; a.pts += 2; b.l++; }
    else { b.w++; b.pts += 2; a.l++; }
    if (f.matchId) {
      const cm = state.completedMatches.find(m => m.id === f.matchId);
      if (cm) {
        cm.visits.forEach(v => {
          if (map[v.playerId]) {
            map[v.playerId].scoredPts += v.points;
            map[v.playerId].darts += v.dartsUsed;
          }
        });
      }
    }
  });

  return Object.values(map).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const diffB = b.lf - b.la, diffA = a.lf - a.la;
    if (diffB !== diffA) return diffB - diffA;
    const avgB = b.darts ? b.scoredPts / b.darts : 0;
    const avgA = a.darts ? a.scoredPts / a.darts : 0;
    return avgB - avgA;
  });
}
