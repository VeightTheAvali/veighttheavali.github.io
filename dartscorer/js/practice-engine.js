"use strict";

/* ============================================================================
   8. PRACTICE MODES (Around the Clock, Bob's 27, 121 Checkout, JDC, 99 Darts)
   ============================================================================ */
function buildJDCRounds() {
  const rounds = [];
  for (let n = 10; n <= 14; n++) rounds.push({ phase: "SHANGHAI", target: n, label: String(n), isDouble: false });
  for (let d = 1; d <= 6; d++) rounds.push({ phase: "DOUBLES", target: d, label: "D" + d, isDouble: true });
  rounds.push({ phase: "DOUBLES", target: 25, label: "BULL", isDouble: true });
  for (let n = 15; n <= 20; n++) rounds.push({ phase: "SHANGHAI", target: n, label: String(n), isDouble: false });
  return rounds;
}

function getJDCShirtTier(score) {
  if (score >= 550) return { name: "Gold Shirt", color: "#fbbf24" };
  if (score >= 450) return { name: "Blue Shirt", color: "#38bdf8" };
  if (score >= 350) return { name: "Red Shirt", color: "#ef4444" };
  if (score >= 250) return { name: "Green Shirt", color: "#10b981" };
  if (score >= 150) return { name: "Black Shirt", color: "#94a3b8" };
  return { name: "White Shirt", color: "#f8fafc" };
}

function startPractice() {
  const p = ui.practice;
  const pid = p.playerId || state.players[0]?.id;
  if (!pid) { toast("Create a player first", "am"); return; }

  if (p.mode === "atc") {
    const targets = [];
    for (let i = 1; i <= 20; i++) targets.push(i);
    if (p.atcIncludeBull) targets.push(25);
    p.active = {
      type: "atc",
      playerId: pid,
      startedAt: Date.now(),
      targetMode: p.atcTargetMode,
      includeBull: p.atcIncludeBull,
      skip: p.atcSkip,
      targets,
      index: 0,
      darts: 0,
      hits: 0,
      coords: [],
      history: []
    };
  } else if (p.mode === "bobs27") {
    const rounds = [];
    for (let i = 1; i <= 20; i++) rounds.push({ target: i, label: "D" + i, pts: i * 2, hits: null });
    if (p.bobsIncludeBull) rounds.push({ target: 25, label: "BULL", pts: 50, hits: null });
    p.active = {
      type: "bobs27",
      playerId: pid,
      startedAt: Date.now(),
      includeBull: p.bobsIncludeBull,
      classicBust: p.bobsClassicBust,
      rounds,
      roundIdx: 0,
      score: 27,
      highScore: 27,
      totalHits: 0,
      totalDarts: 0,
      boardDarts: [],
      coords: [],
      history: [],
      finished: false,
      bustedOut: false
    };
  } else if (p.mode === "c121") {
    const startTgt = Math.max(40, Math.min(170, Number(p.c121Start) || 121));
    p.c121Keypad = "";
    p.active = {
      type: "c121",
      playerId: pid,
      startedAt: Date.now(),
      target: startTgt,
      remaining: startTgt,
      dartsLimit: Number(p.c121Darts) || 9,
      dartsLeft: Number(p.c121Darts) || 9,
      floor: Math.min(Number(p.c121Floor) || 40, startTgt),
      outMode: p.c121OutMode || "double",
      peakTarget: startTgt,
      checkouts: 0,
      attempts: 0,
      streak: 0,
      bestStreak: 0,
      totalDarts: 0,
      visitDarts: [],
      coords: [],
      history: []
    };
  } else if (p.mode === "jdc") {
    p.active = {
      type: "jdc",
      playerId: pid,
      startedAt: Date.now(),
      rounds: buildJDCRounds(),
      roundIdx: 0,
      score: 0,
      shanghais: 0,
      totalHits: 0,
      totalDarts: 0,
      roundDarts: [],
      coords: [],
      history: []
    };
  } else {
    const tgt = parseTargetHighlight(p.t99Target) || { val: 20, mult: 3 };
    p.active = {
      type: "target99",
      playerId: pid,
      startedAt: Date.now(),
      targetLabel: p.t99Target || "T20",
      targetSpec: tgt,
      totalLimit: Number(p.t99TotalDarts) || 99,
      darts: 0,
      hits: 0,
      streak: 0,
      bestStreak: 0,
      coords: [],
      history: []
    };
  }
  render();
}

function recordATCDart(hitMult, coord = null) {
  const s = ui.practice.active;
  if (!s || s.type !== "atc") return;
  s.history.push({ index: s.index, darts: s.darts, hits: s.hits, coordsLen: s.coords.length });
  s.darts++;
  if (coord) s.coords.push(coord);
  if (hitMult > 0) {
    s.hits++;
    const step = (s.skip && s.targetMode === "single" && s.targets[s.index] !== 25) ? hitMult : 1;
    // A Double/Treble skip must not jump over the Bull
    const bull = s.targets.indexOf(25);
    s.index = bull > s.index ? Math.min(s.index + step, bull) : s.index + step;
    if (s.index >= s.targets.length) {
      finishPracticeSession(true);
      return;
    }
  }
  render();
}

function recordBobsRound(hitCount, coordsLenBeforeRound = null) {
  const s = ui.practice.active;
  if (!s || s.type !== "bobs27" || s.finished) return;
  const r = s.rounds[s.roundIdx];
  s.history.push({
    roundIdx: s.roundIdx,
    score: s.score,
    highScore: s.highScore,
    totalHits: s.totalHits,
    totalDarts: s.totalDarts,
    boardDarts: [...s.boardDarts],
    coordsLen: coordsLenBeforeRound !== null ? coordsLenBeforeRound : s.coords.length
  });
  r.hits = hitCount;
  s.totalDarts += 3;
  s.totalHits += hitCount;
  s.score += hitCount > 0 ? hitCount * r.pts : -r.pts;
  if (s.score > s.highScore) s.highScore = s.score;
  s.boardDarts = [];

  if (s.classicBust && s.score <= 0) {
    s.finished = true;
    s.bustedOut = true;
    finishPracticeSession(true);
    return;
  }

  s.roundIdx++;
  if (s.roundIdx >= s.rounds.length) {
    s.finished = true;
    finishPracticeSession(true);
    return;
  }
  render();
}

function recordC121Dart(dart, coord = null) {
  const s = ui.practice.active;
  if (!s || s.type !== "c121") return;
  s.history.push({
    target: s.target, remaining: s.remaining, dartsLeft: s.dartsLeft,
    peakTarget: s.peakTarget, checkouts: s.checkouts, attempts: s.attempts,
    streak: s.streak, bestStreak: s.bestStreak, totalDarts: s.totalDarts,
    visitDarts: [...s.visitDarts], coordsLen: s.coords.length
  });
  s.totalDarts++;
  s.dartsLeft--;
  if (coord) s.coords.push(coord);

  const next = s.remaining - dart.points;
  const isBust = next < 0 || (next === 1 && s.outMode !== "straight") || (next === 0 && !canCheckOut(dart, s.outMode));
  const isCO = next === 0 && !isBust;

  s.visitDarts.push(dart);

  if (isCO) {
    s.checkouts++;
    s.attempts++;
    s.streak++;
    if (s.streak > s.bestStreak) s.bestStreak = s.streak;
    s.target++;
    if (s.target > s.peakTarget) s.peakTarget = s.target;
    s.remaining = s.target;
    s.dartsLeft = s.dartsLimit;
    s.visitDarts = [];
    toast(`Checked out. Target now ${s.target}`, "em");
  } else if (isBust) {
    // Revert current visit score & consume remaining darts of this 3-dart visit
    const visitScored = s.visitDarts.slice(0, -1).reduce((sum, d) => sum + d.points, 0);
    s.remaining += visitScored;
    const remInVisit = (3 - (s.visitDarts.length % 3)) % 3;
    const consumed = Math.min(s.dartsLeft, remInVisit);
    s.dartsLeft -= consumed;
    s.totalDarts += consumed;
    s.visitDarts = [];
    toast("Bust. Score reset", "cr");
  } else {
    s.remaining = next;
    if (s.visitDarts.length >= 3) s.visitDarts = [];
  }

  if (!isCO && s.dartsLeft <= 0) {
    s.attempts++;
    s.streak = 0;
    s.target = Math.max(s.floor || 40, s.target - 1);
    s.remaining = s.target;
    s.dartsLeft = s.dartsLimit;
    s.visitDarts = [];
    toast(`Out of darts. Target now ${s.target}`, "am");
  }
  render();
}

function recordC121QuickResult(checkedOut) {
  const s = ui.practice.active;
  if (!s || s.type !== "c121") return;
  s.history.push({
    target: s.target, remaining: s.remaining, dartsLeft: s.dartsLeft,
    peakTarget: s.peakTarget, checkouts: s.checkouts, attempts: s.attempts,
    streak: s.streak, bestStreak: s.bestStreak, totalDarts: s.totalDarts,
    visitDarts: [...s.visitDarts], coordsLen: s.coords.length
  });
  s.attempts++;
  s.totalDarts += checkedOut ? Math.min(s.dartsLimit, 3) : s.dartsLeft;
  if (checkedOut) {
    s.checkouts++;
    s.streak++;
    if (s.streak > s.bestStreak) s.bestStreak = s.streak;
    s.target++;
    if (s.target > s.peakTarget) s.peakTarget = s.target;
    toast(`Checked out. Target now ${s.target}`, "em");
  } else {
    s.streak = 0;
    s.target = Math.max(s.floor || 40, s.target - 1);
    toast(`Missed. Target now ${s.target}`, "am");
  }
  s.remaining = s.target;
  s.dartsLeft = s.dartsLimit;
  s.visitDarts = [];
  render();
}

function submitC121VisitScore(val) {
  const s = ui.practice.active;
  if (!s || s.type !== "c121") return;
  const pts = parseInt(val, 10);
  if (isNaN(pts) || pts < 0 || pts > 180) { toast("Enter 0–180", "am"); return; }
  const impossible = [163, 166, 169, 172, 173, 175, 176, 178, 179];
  if (impossible.includes(pts)) { toast(`${pts} is not possible`, "am"); return; }
  s.history.push({
    target: s.target, remaining: s.remaining, dartsLeft: s.dartsLeft,
    peakTarget: s.peakTarget, checkouts: s.checkouts, attempts: s.attempts,
    streak: s.streak, bestStreak: s.bestStreak, totalDarts: s.totalDarts,
    visitDarts: [...s.visitDarts], coordsLen: s.coords.length
  });
  const used = Math.min(3, s.dartsLeft);
  s.totalDarts += used;
  s.dartsLeft -= used;
  ui.practice.c121Keypad = "";
  const next = s.remaining - pts;
  if (next === 0 && isCheckoutPossible(s.remaining, s.outMode)) {
    s.checkouts++; s.attempts++; s.streak++;
    if (s.streak > s.bestStreak) s.bestStreak = s.streak;
    s.target++;
    if (s.target > s.peakTarget) s.peakTarget = s.target;
    s.remaining = s.target; s.dartsLeft = s.dartsLimit;
    toast(`Checked out. Target now ${s.target}`, "em");
  } else if (next < 0 || (next === 1 && s.outMode !== "straight") || next === 0) {
    toast("Bust", "cr");
  } else {
    s.remaining = next;
  }
  if (s.remaining > 0 && s.dartsLeft <= 0) {
    s.attempts++; s.streak = 0;
    s.target = Math.max(s.floor || 40, s.target - 1);
    s.remaining = s.target; s.dartsLeft = s.dartsLimit;
    toast(`Out of darts. Target ${s.target}`, "am");
  }
  render();
}

function recordJDCDart(hitMult, coord = null) {
  const s = ui.practice.active;
  if (!s || s.type !== "jdc") return;
  const r = s.rounds[s.roundIdx];
  s.history.push({
    roundIdx: s.roundIdx, score: s.score, shanghais: s.shanghais,
    totalHits: s.totalHits, totalDarts: s.totalDarts,
    roundDarts: [...s.roundDarts], coordsLen: s.coords.length
  });
  s.totalDarts++;
  if (coord) s.coords.push(coord);

  let pts = 0;
  let lbl = "MISS";
  if (r.isDouble) {
    if (hitMult > 0) {
      pts = r.target === 25 ? 100 : 50;
      lbl = r.label;
      s.totalHits++;
    }
  } else {
    if (hitMult > 0) {
      pts = r.target * hitMult;
      lbl = (hitMult === 3 ? "T" : hitMult === 2 ? "D" : "S") + r.target;
      s.totalHits++;
    }
  }
  s.score += pts;
  s.roundDarts.push({ mult: hitMult, pts, label: lbl, x: coord?.x, y: coord?.y });

  if (s.roundDarts.length >= 3) {
    // Shanghai bonus (+100) for hitting S + D + T in non-double rounds
    if (!r.isDouble) {
      const ms = new Set(s.roundDarts.map(d => d.mult));
      if (ms.has(1) && ms.has(2) && ms.has(3)) {
        s.score += 100;
        s.shanghais++;
        toast("Shanghai (+100)", "am");
      }
    }
    s.roundDarts = [];
    s.roundIdx++;
    if (s.roundIdx >= s.rounds.length) {
      finishPracticeSession(true);
      return;
    }
  }
  render();
}

function recordTarget99Dart(isHit, coord = null, count = 1, hitsAdded = null) {
  const s = ui.practice.active;
  if (!s || s.type !== "target99") return;
  s.history.push({
    darts: s.darts, hits: s.hits, streak: s.streak,
    bestStreak: s.bestStreak, coordsLen: s.coords.length
  });
  const addDarts = Math.min(count, s.totalLimit - s.darts);
  const addHits = hitsAdded !== null ? Math.min(hitsAdded, addDarts) : (isHit ? 1 : 0);
  s.darts += addDarts;
  s.hits += addHits;
  if (count === 1) {
    if (isHit) { s.streak++; if (s.streak > s.bestStreak) s.bestStreak = s.streak; }
    else s.streak = 0;
  } else {
    s.streak = addHits === addDarts ? s.streak + addHits : addHits;
    if (s.streak > s.bestStreak) s.bestStreak = s.streak;
  }
  if (coord) s.coords.push(coord);

  if (s.darts >= s.totalLimit) {
    finishPracticeSession(true);
    return;
  }
  render();
}

function recordBobsBoardDart(hit) {
  const s = ui.practice.active;
  if (!s || s.type !== "bobs27" || s.finished) return;
  const r = s.rounds[s.roundIdx];
  const isHit = r.target === 25 ? (hit.label === "BULL") : (hit.mult === 2 && hit.base === r.target);
  s.coords.push({ x: hit.x, y: hit.y, label: hit.label, playerId: s.playerId });
  s.boardDarts.push({ label: hit.label, isHit, x: hit.x, y: hit.y });
  if (s.boardDarts.length >= 3) {
    const hc = s.boardDarts.filter(d => d.isHit).length;
    const coordsBefore = Math.max(0, s.coords.length - s.boardDarts.length);
    recordBobsRound(hc, coordsBefore);
  } else {
    render();
  }
}

function undoPracticeDart() {
  const s = ui.practice.active;
  if (!s) return;
  if (s.type === "atc") {
    if (!s.history.length) { toast("Nothing to undo", "am"); return; }
    const h = s.history.pop();
    s.index = h.index; s.darts = h.darts; s.hits = h.hits;
    s.coords = s.coords.slice(0, h.coordsLen);
  } else if (s.type === "bobs27") {
    if (s.boardDarts.length > 0) {
      s.boardDarts.pop();
      s.coords.pop();
      render();
      return;
    }
    if (!s.history.length) { toast("Nothing to undo", "am"); return; }
    const h = s.history.pop();
    s.roundIdx = h.roundIdx; s.score = h.score; s.highScore = h.highScore;
    s.totalHits = h.totalHits; s.totalDarts = h.totalDarts;
    s.boardDarts = h.boardDarts.length > 1 ? h.boardDarts.slice(0, -1) : [];
    s.coords = s.coords.slice(0, h.coordsLen + s.boardDarts.length);
    if (s.boardDarts.length > 0) s.rounds[s.roundIdx].hits = null;
  } else if (s.type === "c121") {
    if (!s.history.length) { toast("Nothing to undo", "am"); return; }
    const h = s.history.pop();
    Object.assign(s, {
      target: h.target, remaining: h.remaining, dartsLeft: h.dartsLeft,
      peakTarget: h.peakTarget, checkouts: h.checkouts, attempts: h.attempts,
      streak: h.streak, bestStreak: h.bestStreak, totalDarts: h.totalDarts,
      visitDarts: h.visitDarts
    });
    s.coords = s.coords.slice(0, h.coordsLen);
  } else if (s.type === "jdc") {
    if (!s.history.length) { toast("Nothing to undo", "am"); return; }
    const h = s.history.pop();
    Object.assign(s, {
      roundIdx: h.roundIdx, score: h.score, shanghais: h.shanghais,
      totalHits: h.totalHits, totalDarts: h.totalDarts, roundDarts: h.roundDarts
    });
    s.coords = s.coords.slice(0, h.coordsLen);
  } else if (s.type === "target99") {
    if (!s.history.length) { toast("Nothing to undo", "am"); return; }
    const h = s.history.pop();
    Object.assign(s, { darts: h.darts, hits: h.hits, streak: h.streak, bestStreak: h.bestStreak });
    s.coords = s.coords.slice(0, h.coordsLen);
  }
  render();
}

function finishPracticeSession(save = true) {
  const s = ui.practice.active;
  if (!s) return;
  if (save) {
    const dartsTotal = s.type === "atc" || s.type === "target99" ? s.darts : s.totalDarts;
    const hitsTotal = s.type === "atc" || s.type === "target99" ? s.hits : s.type === "c121" ? s.checkouts : s.totalHits;
    const scoreVal = s.type === "bobs27" || s.type === "jdc"
      ? s.score
      : s.type === "c121"
        ? s.peakTarget
        : s.type === "target99"
          ? s.hits
          : s.darts;
    const rec = {
      id: uid("pr"),
      type: s.type,
      playerId: s.playerId,
      completedAt: Date.now(),
      darts: dartsTotal,
      hits: hitsTotal,
      score: scoreVal,
      highScore: s.type === "bobs27" ? s.highScore : s.type === "c121" ? s.peakTarget : null,
      bustedOut: !!s.bustedOut,
      targetLabel: s.targetLabel || null,
      targetMode: s.targetMode || null
    };
    state.practiceHistory.unshift(rec);
    saveState();
    if (typeof scheduleAccountSync === "function") scheduleAccountSync(true);
    const pName = getPlayer(s.playerId).name;
    const titles = {
      atc: "Around the Clock",
      bobs27: "Bob's 27",
      c121: "121 Checkout",
      jdc: "JDC Challenge",
      target99: `${s.totalLimit} Darts at ${s.targetLabel}`
    };
    let headline = `${scoreVal}`;
    let subline = `Hit rate: ${dartsTotal ? ((hitsTotal / dartsTotal) * 100).toFixed(1) : "0.0"}% (${hitsTotal}/${dartsTotal})`;
    if (s.type === "atc") headline = `${s.darts} darts`;
    else if (s.type === "bobs27") headline = s.bustedOut ? `BUST (${s.score})` : `${s.score} pts`;
    else if (s.type === "c121") { headline = `Peak ${s.peakTarget}`; subline = `${s.checkouts} checkouts in ${s.attempts} tries · Best streak: ${s.bestStreak}`; }
    else if (s.type === "jdc") { const tier = getJDCShirtTier(s.score); headline = `${s.score} pts`; subline = `${tier.name} · ${s.shanghais} Shanghai${s.shanghais === 1 ? "" : "s"}`; }
    else if (s.type === "target99") { headline = `${s.hits} / ${s.darts} hits`; subline = `${s.darts ? ((s.hits / s.darts) * 100).toFixed(1) : "0.0"}% accuracy · Best streak: ${s.bestStreak}`; }

    const showHeat = s.type === "target99" && s.coords && s.coords.length > 0;
    const savedCoords = showHeat ? [...s.coords] : [];
    const savedSpec = s.targetSpec || null;

    openSheet(`
      <div class="sheet-title"><span>${titles[s.type] || "Practice Complete"}</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
      <div class="card" style="text-align:center;">
        <div class="text-xs muted fw-bold">${esc(pName)}</div>
        <div style="font-size:32px;font-weight:900;color:${s.bustedOut ? "var(--crimson)" : "var(--emerald)"};margin:4px 0;" class="num">${headline}</div>
        <div class="pill num">${subline}</div>
      </div>
      ${showHeat ? `<div style="display:flex;justify-content:center;margin-bottom:10px;"><canvas id="pr-sum-heat" style="width:220px;height:220px;"></canvas></div>` : ""}
      <div class="grid-2">
        <button class="btn btn-sm" onclick="closeSheet(); ui.practice.active=null; render();">Exit</button>
        <button class="btn btn-sm btn-primary" onclick="closeSheet(); startPractice();">Play Again</button>
      </div>
    `);

    if (showHeat) {
      requestAnimationFrame(() => {
        const cv = document.getElementById("pr-sum-heat");
        if (!cv) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = 220 * dpr; cv.height = 220 * dpr;
        const ctx = cv.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawDartboardVector(ctx, 110, 110, 110, { heatPoints: savedCoords, highlightTarget: savedSpec });
      });
    }
  }
  ui.practice.active = null;
  render();
}
