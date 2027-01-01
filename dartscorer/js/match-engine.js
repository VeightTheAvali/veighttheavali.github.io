"use strict";

/* ============================================================================
   6. MATCH ENGINE, LEGS/SETS, BREAK OF THROW & STATS CALCULATOR
   ============================================================================ */
function legsNeededToWin(cfg) {
  return cfg.formatType === "bestOf" ? Math.ceil(cfg.legsTarget / 2) : cfg.legsTarget;
}

function setsNeededToWin(cfg) {
  return cfg.formatType === "bestOf" ? Math.ceil(cfg.setsTarget / 2) : cfg.setsTarget;
}

function createMatchObject(config, playerIds, matchType = "casual", meta = null) {
  return {
    id: uid("m"),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    matchType,
    meta, // { tourneyId, fixtureId, bracketKey }
    config: {
      startScore: Number(config.startScore) || 501,
      inMode: config.inMode || "straight",
      outMode: config.outMode || "double",
      formatType: config.formatType || "firstTo",
      legsTarget: Number(config.legsTarget) || 3,
      setsTarget: Number(config.setsTarget) || 1,
      alternateThrow: config.alternateThrow !== undefined ? !!config.alternateThrow : true,
      twoClearLegs: !!config.twoClearLegs,
      suddenDeathCap: Number(config.suddenDeathCap) || 0,
      coPrompt: config.coPrompt !== undefined ? !!config.coPrompt : true,
      tvLayout: config.tvLayout || "off"
    },
    players: playerIds.map(id => {
      const info = getPlayer(id);
      return {
        id,
        memberIds: info.isTeam && Array.isArray(info.memberIds) ? [...info.memberIds] : null,
        memberCursor: 0,
        score: Number(config.startScore) || 501,
        startedIn: (config.inMode || "straight") === "straight",
        legsWon: 0,
        setsWon: 0,
        breaks: 0,
        holds: 0,
        lastVisit: null
      };
    }),
    setNumber: 1,
    legNumber: 1,
    setStarterIndex: 0,
    legStarterIndex: 0,
    currentTurnIndex: 0,
    visits: [],
    legHistory: [],
    undoStack: [],
    winnerId: null
  };
}

function startX01Match(config, playerIds, matchType = "casual", meta = null) {
  cancelBotThrow();
  const match = createMatchObject(config, playerIds, matchType, meta);
  state.savedMatches.unshift(match);
  ui.activeMatchId = match.id;
  ui.visitDarts = [];
  ui.keypadBuf = "";
  ui.kbBuf = "";
  ui.dbdMult = 1;
  ui.bullUp = null;
  saveState();
  if (match.config.tvLayout && match.config.tvLayout !== "off") {
    openTVWindow(match.config.tvLayout);
  } else {
    broadcastTVState();
  }
  render();
  scheduleBotThrowIfNeeded();
}

function startRematch(completedMatchId) {
  const prev = state.completedMatches.find(m => m.id === completedMatchId);
  if (!prev) return;
  const pids = prev.players.map(p => p.id);
  // Rotate starting order so the other player starts Leg 1 of the rematch
  if (pids.length > 1) pids.push(pids.shift());
  closeSheet();
  toast("Rematch started", "em");
  startX01Match({ ...prev.config }, pids, prev.matchType || "casual", null);
}

/* --- DARTBOT AI ENGINE --- */
function cancelBotThrow() {
  if (ui.botTimer) {
    clearTimeout(ui.botTimer);
    ui.botTimer = null;
  }
}

function randNormal() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function scheduleBotThrowIfNeeded(delayMs = 620) {
  cancelBotThrow();
  const m = getActiveMatch();
  if (!m) return;
  const curP = m.players[m.currentTurnIndex];
  const info = getPlayer(curP.id);
  if (!info.isBot) return;

  ui.botTimer = setTimeout(() => {
    ui.botTimer = null;
    executeBotDart();
  }, delayMs);
}

function isBotTurn(m) {
  return !!getPlayer(m.players[m.currentTurnIndex].id).isBot;
}

function getRollingHumanAvg(humanId) {
  if (!humanId) return 55;
  let pts = 0, dts = 0, count = 0;
  const recent = (state.completedMatches || []).filter(cm => cm.players?.some(p => p.id === humanId)).slice(0, 10);
  for (const cm of recent) {
    for (const v of (cm.visits || [])) {
      if (v.playerId === humanId) {
        pts += v.isBust ? 0 : (v.points || 0);
        dts += v.dartsUsed || 3;
        count++;
      }
    }
  }
  if (dts < 9) return 55;
  return Math.max(35, Math.min(115, (pts / dts) * 3));
}

function executeGhostVisit(m, curP, info) {
  const srcMatch = (state.completedMatches || []).find(x => x.id === info.ghostMatchId);
  const srcVisits = srcMatch
    ? (srcMatch.visits || []).filter(v => v.playerId === info.ghostPlayerId)
    : [];
  const ghostVisitsSoFar = (m.visits || []).filter(v => v.playerId === curP.id).length;
  const rec = srcVisits.length ? srcVisits[ghostVisitsSoFar % srcVisits.length] : null;

  if (rec && Array.isArray(rec.darts) && rec.darts.length && ui.visitDarts.length < rec.darts.length) {
    const d = rec.darts[ui.visitDarts.length];
    recordDart(d, "board", true);
    return true;
  }
  if (rec && ui.visitDarts.length === 0) {
    const score = curP.score;
    const val = rec.isBust ? 0 : Math.min(180, rec.points || 0);
    const rem = score - val;
    const outMode = m.config.outMode;
    const invalidRem = rem < 0 || (rem === 1 && outMode !== "straight") || (rem === 0 && !isCheckoutPossible(score, outMode)) || (rem === 0 && !curP.startedIn);
    if (invalidRem) {
      commitKeypadVisit(0, 3, 0, true, false);
    } else if (rem === 0) {
      commitKeypadVisit(val, rec.dartsUsed || 3, rec.coAttempts || 1, false, true);
    } else {
      commitKeypadVisit(val, rec.dartsUsed || 3, rec.coAttempts || 0, false, false);
    }
    return true;
  }
  return false;
}

function executeBotDart() {
  const m = getActiveMatch();
  if (!m) return;
  const curP = m.players[m.currentTurnIndex];
  const info = getPlayer(curP.id);
  if (!info.isBot) return;

  if (info.isGhost && executeGhostVisit(m, curP, info)) return;

  const live = computeLiveState(m);
  let avg = Math.max(30, Math.min(120, info.botAvg || 65));
  if (info.isAdaptiveBot) {
    const human = m.players.find(p => !getPlayer(p.id).isBot);
    const baseAvg = getRollingHumanAvg(human?.id);
    // Stay within +-3 pts of human's rolling average
    avg = Math.max(35, Math.min(115, baseAvg + (Math.random() * 6 - 3)));
  }

  // Pick realistic aim target
  let targetLabel = "T20";
  if (!live.startedIn) {
    targetLabel = m.config.inMode === "double" ? "D20" : "T20";
  } else {
    const co = getCheckout(live.score, live.dartsLeft, m.config.outMode, info);
    if (co) {
      targetLabel = co.split(" ")[0];
    } else if (live.score > 170) {
      targetLabel = Math.random() < 0.86 ? "T20" : "T19";
    } else if (live.score <= 40 && live.score % 2 === 1 && m.config.outMode === "double") {
      targetLabel = "S1";
    } else {
      targetLabel = "T20";
    }
  }

  // Calibrate Gaussian dispersion sigma from target 3-dart average (approx 0.032 at 110 avg -> 0.23 at 35 avg)
  const normSkill = Math.max(0, Math.min(1, (avg - 30) / 85));
  let sigma = 0.24 - normSkill * 0.205;
  // Slightly tighter on singles, slightly realistic variance on outer doubles
  if (targetLabel.startsWith("D") || targetLabel === "BULL") sigma *= 0.94;

  const center = getTargetCenterXY(targetLabel);
  const nx = Math.max(-0.96, Math.min(0.96, center.x + randNormal() * sigma));
  const ny = Math.max(-0.96, Math.min(0.96, center.y + randNormal() * sigma));
  const hit = hitTestBoard(nx, ny);

  recordDart(hit, "board", true);
}

function pushUndoSnapshot(m) {
  m.undoStack.push({
    players: JSON.parse(JSON.stringify(m.players)),
    currentTurnIndex: m.currentTurnIndex,
    legStarterIndex: m.legStarterIndex,
    setStarterIndex: m.setStarterIndex,
    setNumber: m.setNumber,
    legNumber: m.legNumber,
    visitsLen: m.visits.length,
    legHistoryLen: m.legHistory.length
  });
  if (m.undoStack.length > 80) m.undoStack.shift();
}

function computeLiveState(m) {
  const p = m.players[m.currentTurnIndex];
  let score = p.score;
  let startedIn = p.startedIn;
  let busted = false;
  let checkedOut = false;

  for (const d of ui.visitDarts) {
    if (!startedIn) {
      if (d.points > 0 && canStartIn(d, m.config.inMode)) {
        startedIn = true;
      } else {
        continue;
      }
    }
    const next = score - d.points;
    if (next < 0) { busted = true; break; }
    if (next === 0) {
      if (canCheckOut(d, m.config.outMode)) { checkedOut = true; score = 0; break; }
      busted = true; break;
    }
    if (next === 1 && m.config.outMode !== "straight") { busted = true; break; }
    score = next;
  }
  return {
    score: busted ? p.score : score,
    startedIn,
    dartsLeft: Math.max(0, 3 - ui.visitDarts.length),
    busted,
    checkedOut
  };
}

function checkLegWin(m, winnerIdx) {
  const target = legsNeededToWin(m.config);
  const w = m.players[winnerIdx];
  if (w.legsWon < target) return false;
  if (!m.config.twoClearLegs || m.players.length < 2) return true;
  const maxOther = Math.max(...m.players.filter((_, i) => i !== winnerIdx).map(p => p.legsWon));
  if (w.legsWon - maxOther >= 2) return true;
  if (m.config.suddenDeathCap > 0 && w.legsWon >= target + m.config.suddenDeathCap) return true;
  return false;
}

function advanceAfterCheckout(m, winnerIdx, checkoutScore) {
  const winner = m.players[winnerIdx];
  const starterIdx = m.legStarterIndex;
  const isBreak = m.players.length > 1 && winnerIdx !== starterIdx;

  winner.legsWon += 1;
  if (isBreak) {
    winner.breaks = (winner.breaks || 0) + 1;
    showBreakBanner(getPlayer(winner.id), getPlayer(m.players[starterIdx].id));
  } else {
    winner.holds = (winner.holds || 0) + 1;
    toast(`${getPlayer(winner.id).name} holds throw`, "em");
  }

  const legDarts = m.visits
    .filter(v => v.playerId === winner.id && v.setNumber === m.setNumber && v.legNumber === m.legNumber)
    .reduce((s, v) => s + v.dartsUsed, 0);

  const legCallout = isBreak
    ? makeCallout("break", "BREAK OF THROW", `${getPlayer(winner.id).name} · ${checkoutScore} (${legDarts} darts)`, "#e0b94d", "rgba(224,185,77,0.35)")
    : makeCallout("checkout", `CHECKOUT ${checkoutScore}`, `${getPlayer(winner.id).name} · ${legDarts} darts`, "#71e3ed", "rgba(113,227,237,0.35)");

  m.legHistory.push({
    setNumber: m.setNumber,
    legNumber: m.legNumber,
    winnerId: winner.id,
    starterId: m.players[starterIdx].id,
    isBreak,
    checkoutScore,
    darts: legDarts
  });

  let finalCallout = legCallout;
  if (checkLegWin(m, winnerIdx)) {
    const setsTarget = setsNeededToWin(m.config);
    winner.setsWon += 1;
    if (winner.setsWon >= setsTarget) {
      finishMatch(m, winner.id);
      return;
    }
    // New set
    finalCallout = makeCallout("set", `SET ${m.setNumber}`, `${getPlayer(winner.id).name} takes the set (${checkoutScore})`, "#71e3ed", "rgba(113,227,237,0.35)");
    m.setNumber += 1;
    m.legNumber = 1;
    m.players.forEach(p => { p.legsWon = 0; });
    if (m.config.alternateThrow) {
      m.setStarterIndex = (m.setStarterIndex + 1) % m.players.length;
    }
    m.legStarterIndex = m.setStarterIndex;
  } else {
    m.legNumber += 1;
    if (m.config.alternateThrow) {
      m.legStarterIndex = (m.legStarterIndex + 1) % m.players.length;
    }
  }

  m.players.forEach(p => {
    p.score = m.config.startScore;
    p.startedIn = m.config.inMode === "straight";
    p.lastVisit = null;
  });
  m.currentTurnIndex = m.legStarterIndex;
  const legRecap = {
    id: uid("lr"),
    legNumber: Math.max(1, m.legNumber - 1),
    winnerName: getPlayer(winner.id).name,
    color: getPlayer(winner.id).color,
    checkoutScore,
    darts: legDarts,
    isBreak
  };
  broadcastTVState(finalCallout, null, { id: uid("vf"), playerId: winner.id, points: checkoutScore, isBust: false, isCheckout: true, ts: Date.now() }, false, legRecap);
}

function finishMatch(m, winnerId) {
  cancelBotThrow();
  window.__lastFinishedMatchSnapshot = JSON.parse(JSON.stringify(m));
  m.winnerId = winnerId;
  m.completedAt = Date.now();
  const completed = JSON.parse(JSON.stringify(m));
  completed.undoStack = [];
  haptic("checkout");

  state.savedMatches = state.savedMatches.filter(x => x.id !== m.id);
  state.completedMatches.unshift(completed);

  if (completed.meta && completed.meta.tourneyId) {
    applyTournamentMatchResult(completed);
    if (typeof publishTournamentToVenue === "function" && typeof getActiveVenue === "function" && getActiveVenue()) {
      publishTournamentToVenue(completed.meta.tourneyId, true);
    }
  }
  if (completed.meta && completed.meta.koth && typeof applyKothMatchResult === "function") {
    applyKothMatchResult(completed);
  }
  if (completed.meta && completed.meta.onlineRoom && typeof pushOnlineMatchFinished === "function") {
    pushOnlineMatchFinished(completed);
  }
  if (typeof recordVenueMatchResult === "function") {
    recordVenueMatchResult(completed);
  }

  ui.activeMatchId = null;
  ui.visitDarts = [];
  ui.keypadBuf = "";
  ui.kbBuf = "";
  ui.dbdMult = 1;
  ui.tv.taleOfTape = false;
  saveState();
  if (typeof notifyMatchCompleted === "function") notifyMatchCompleted(completed, "x01");

  const wInfo = getPlayer(winnerId);
  broadcastTVState(
    makeCallout("match", "GAME SHOT", `${wInfo.name} wins`, wInfo.color, "rgba(113,227,237,0.35)"),
    completed
  );

  const stats = computeMatchStats(completed);
  const isGlobalPair = typeof isSignedInAccount === "function" && isSignedInAccount() && isRatedEloMatch(completed) &&
    completed.players.length === 2 &&
    getPlayer(completed.players[0].id).linkedUid && getPlayer(completed.players[1].id).linkedUid &&
    getPlayer(completed.players[0].id).linkedUid !== getPlayer(completed.players[1].id).linkedUid;
  const eloDelta = typeof getMatchEloDelta === "function" ? getMatchEloDelta(completed.id) : null;
  const eloStripHTML = isGlobalPair && !completed.globalEloDelta ? `
    <div id="match-complete-elo-strip" data-match-id="${completed.id}" class="card" style="padding:10px; margin-bottom:10px;">
      <div class="card-title" style="margin-bottom:4px;"><span>Global Elo Rating</span><span class="pill pill-am">Updating…</span></div>
      <div class="text-xs muted">Syncing official Global Elo with Firebase…</div>
    </div>
  ` : (eloDelta ? `
    <div id="match-complete-elo-strip" data-match-id="${completed.id}" class="card" style="padding:10px; margin-bottom:10px;">
      <div class="card-title" style="margin-bottom:6px;">
        <span>${completed.globalEloDelta ? "Global Elo Rating" : "Elo Rating Update"}</span>
        <div class="row" style="gap:5px;">
          ${typeof isAdminAccount === "function" && isAdminAccount() ? `<button class="btn btn-xs btn-amber" onclick="openAdminEloBreakdownSheet('${completed.id}')">🛡️ Why?</button>` : ""}
          <span class="pill">1v1 X01</span>
        </div>
      </div>
      <div class="grid-2 num">
        ${completed.players.map(pl => {
          const info = getPlayer(pl.id);
          const ed = eloDelta[pl.id];
          const curElo = getPlayerElo(pl.id);
          if (!ed) return "";
          return `
            <div class="kpi-card" style="padding:7px 9px;">
              <div class="text-xs fw-bold" style="color:${info.color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(info.name)}</div>
              <div class="row-between mt-1">
                ${curElo.provisional && !(typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo())
                  ? `<span class="pill">Unranked</span><span class="text-xs muted">${curElo.matches}/${getProvisionalTarget()}</span>`
                  : `<span class="fw-black" style="font-size:17px; font-family:var(--font-display);">${ed.before} → ${ed.after}${curElo.provisional ? "?" : ""}</span>${formatEloDeltaBadge(ed.delta)}`}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  ` : "");

  openSheet(`
    <div class="sheet-title"><span>Match Complete</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="card" style="text-align:center; border-color:${wInfo.color};">
      <div class="text-xs muted" style="letter-spacing:0.08em;font-weight:800;">WINNER</div>
      <div style="font-size:26px;font-weight:900;font-family:var(--font-display);color:${wInfo.color};margin:4px 0;">${esc(wInfo.name)}</div>
      <div class="pill pill-em num">${completed.players.map(p => `${esc(getPlayer(p.id).name)}: ${completed.config.setsTarget > 1 ? p.setsWon + "S " : ""}${p.legsWon}L`).join(" · ")}</div>
    </div>
    ${eloStripHTML}
    <div class="table-wrap mb-2">
      <table class="tbl">
        <thead><tr><th>Player</th><th class="r">3DA</th><th class="r">F9</th><th class="r">CO%</th><th class="r">Best</th></tr></thead>
        <tbody>
          ${completed.players.map(pl => {
            const st = stats[pl.id];
            const info = getPlayer(pl.id);
            return `<tr>
              <td><span class="dot" style="background:${info.color};margin-right:6px;"></span><strong>${esc(info.name)}</strong></td>
              <td class="r num">${st.avg3.toFixed(1)}</td>
              <td class="r num">${st.first9Avg.toFixed(1)}</td>
              <td class="r num">${st.coPct.toFixed(0)}%</td>
              <td class="r num">${st.bestLegDarts || "—"}d</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
    ${completed.meta?.koth && state.koth?.active ? `<button class="btn btn-primary btn-block mb-2" onclick="closeSheet(); launchKothMatch(false);">👑 Next KOTH Match (${esc(getPlayer(state.koth.kingId).name)} vs ${esc(getPlayer(state.koth.challengerId).name)})</button>` : `<button class="btn btn-primary btn-block mb-2" onclick="startRematch('${completed.id}')">${uiIcon("repeat", 14)} Rematch</button>`}
    <div class="grid-3 mb-1">
      <button class="btn btn-sm" onclick="openMatchReplaySheet('${completed.id}')">📈 Worm</button>
      <button class="btn btn-sm btn-amber" onclick="openMatchCardSheet('${completed.id}')">${uiIcon("image", 13)} Card</button>
      <button class="btn btn-sm btn-ghost" onclick="closeSheet(); render();">Done</button>
    </div>
    ${window.__lastFinishedMatchSnapshot?.id === completed.id && !completed.meta?.tourneyId && !completed.meta?.koth ? `<button class="btn btn-xs btn-ghost btn-block mt-1" onclick="undoWinningVisit('${completed.id}')">${uiIcon("undo", 12)} Accidental Finish? Undo Winning Visit</button>` : ""}
  `);
}

function undoWinningVisit(completedId) {
  const snap = window.__lastFinishedMatchSnapshot;
  if (!snap || snap.id !== completedId) { toast("Cannot undo this match", "am"); return; }
  const completed = state.completedMatches.find(x => x.id === completedId);
  if (completed && completed.globalEloDelta) {
    toast("Global Elo already recorded on server", "am");
    return;
  }
  state.completedMatches = state.completedMatches.filter(x => x.id !== completedId);
  state.savedMatches.unshift(snap);
  ui.activeMatchId = snap.id;
  window.__lastFinishedMatchSnapshot = null;
  closeSheet();
  undoOneDart();
  toast("Winning visit undone — match resumed", "em");
}

function recordDart(dart, mode, fromBot = false) {
  const m = getActiveMatch();
  if (!m) return;
  if (!fromBot && isBotTurn(m)) { toast("DartBot is throwing", "am"); return; }
  if (!fromBot && typeof isOnlineOpponentTurn === "function" && isOnlineOpponentTurn(m)) { toast("Waiting for opponent's turn", "am"); return; }
  if (ui.tv.taleOfTape) ui.tv.taleOfTape = false;
  // Auto-reset Single/Double/Treble toggle to Single after EVERY dart
  ui.dbdMult = 1;
  ui.kbBuf = "";

  const p = m.players[m.currentTurnIndex];
  let simScore = p.score;
  let simStarted = p.startedIn;
  for (const prev of ui.visitDarts) {
    if (!simStarted) {
      if (prev.points > 0 && canStartIn(prev, m.config.inMode)) simStarted = true;
      else continue;
    }
    simScore -= prev.points;
  }

  let nextStartedIn = simStarted;
  let scoredPts = 0;
  let isBust = false;
  let isCheckout = false;
  let nextScore = simScore;
  let doubleAttempt = false;

  // Was the player on a finish before throwing this dart?
  if (simStarted && isCheckoutPossible(simScore, m.config.outMode)) {
    const can1Dart = !!getCheckout(simScore, 1, m.config.outMode);
    if (can1Dart) doubleAttempt = true;
  }

  if (!nextStartedIn) {
    if (dart.points > 0 && canStartIn(dart, m.config.inMode)) {
      nextStartedIn = true;
      scoredPts = dart.points;
      nextScore = simScore - dart.points;
    }
  } else {
    const tentative = simScore - dart.points;
    if (tentative < 0) isBust = true;
    else if (tentative === 0) {
      if (canCheckOut(dart, m.config.outMode)) {
        isCheckout = true;
        scoredPts = dart.points;
        nextScore = 0;
      } else {
        isBust = true;
      }
    } else if (tentative === 1 && m.config.outMode !== "straight") {
      isBust = true;
    } else {
      scoredPts = dart.points;
      nextScore = tentative;
    }
  }

  if (!fromBot && ui.visitDarts.length >= 3) {
    toast("Confirm or undo this 3-dart visit first", "am");
    return;
  }

  ui.visitDarts.push({ ...dart, scoredPts, doubleAttempt });

  const holdForConfirm = !fromBot && !isBust && !isCheckout && ui.visitDarts.length >= 3 && !!ui.settings?.confirmThirdDart;
  const mustEnd = isBust || isCheckout || (ui.visitDarts.length >= 3 && !holdForConfirm);
  if (holdForConfirm) haptic("tap");
  if (mustEnd) {
    pushUndoSnapshot(m);
    const totalPts = isBust ? 0 : ui.visitDarts.reduce((s, d) => s + (d.scoredPts || 0), 0);
    const coAtt = ui.visitDarts.filter(d => d.doubleAttempt).length;
    const visitObj = {
      id: uid("v"),
      playerId: p.id,
      throwerId: p.memberIds && p.memberIds.length ? p.memberIds[p.memberCursor % p.memberIds.length] : p.id,
      setNumber: m.setNumber,
      legNumber: m.legNumber,
      points: totalPts,
      dartsUsed: isBust ? 3 : ui.visitDarts.length, // a bust costs the whole visit
      isBust,
      isCheckout,
      coAttempts: coAtt,
      checkoutScore: isCheckout ? totalPts : 0,
      inputMode: mode,
      darts: ui.visitDarts.map(d => ({ ...d }))
    };
    m.visits.push(visitObj);
    p.lastVisit = isBust ? 0 : totalPts;
    if (p.memberIds && p.memberIds.length > 1) {
      p.memberCursor = (p.memberCursor + 1) % p.memberIds.length;
    }
    ui.visitDarts = [];
    m.updatedAt = Date.now();

    let callout = null;
    if (isBust) {
      haptic("bust");
      toast("Bust", "cr");
      callout = makeCallout("bust", "BUST", `${getPlayer(p.id).name} · score reset`, "#e88a77", "rgba(232,138,119,0.35)");
      m.currentTurnIndex = (m.currentTurnIndex + 1) % m.players.length;
    } else if (isCheckout) {
      haptic("checkout");
      advanceAfterCheckout(m, m.currentTurnIndex, totalPts);
    } else {
      p.score = nextScore;
      p.startedIn = nextStartedIn;
      if (totalPts === 180) { haptic("180"); callout = makeCallout("180", "180", `${getPlayer(p.id).name}`, "#e0b94d", "rgba(224,185,77,0.35)"); }
      else if (totalPts >= 140) callout = makeCallout("ton140", `${totalPts}`, `${getPlayer(p.id).name}`, "#71e3ed", "rgba(113,227,237,0.35)");
      else if (totalPts >= 100) callout = makeCallout("ton", `${totalPts}`, `${getPlayer(p.id).name}`, "#9c85ff", "rgba(156,133,255,0.3)");
      else haptic("tap");
      m.currentTurnIndex = (m.currentTurnIndex + 1) % m.players.length;
    }
    saveState();
    if (typeof pushOnlineMatchState === "function") pushOnlineMatchState(m);
    const visitFlash = { id: uid("vf"), playerId: p.id, points: totalPts, isBust, isCheckout, ts: Date.now() };
    if (!isCheckout) broadcastTVState(callout, null, visitFlash);
  } else {
    broadcastTVState();
  }
  render();
  if (getActiveMatch()) {
    const nextIsBot = getPlayer(getActiveMatch().players[getActiveMatch().currentTurnIndex].id).isBot;
    if (nextIsBot) scheduleBotThrowIfNeeded(mustEnd ? 950 : 560);
  }
}

function confirmPendingVisit() {
  const m = getActiveMatch();
  if (!m || ui.visitDarts.length < 3 || isBotTurn(m)) return;
  const p = m.players[m.currentTurnIndex];
  const live = computeLiveState(m);
  pushUndoSnapshot(m);
  const totalPts = ui.visitDarts.reduce((s, d) => s + (d.scoredPts || 0), 0);
  const coAtt = ui.visitDarts.filter(d => d.doubleAttempt).length;
  m.visits.push({
    id: uid("v"),
    playerId: p.id,
    throwerId: p.memberIds && p.memberIds.length ? p.memberIds[p.memberCursor % p.memberIds.length] : p.id,
    setNumber: m.setNumber,
    legNumber: m.legNumber,
    points: totalPts,
    dartsUsed: ui.visitDarts.length,
    isBust: false,
    isCheckout: false,
    coAttempts: coAtt,
    checkoutScore: 0,
    inputMode: ui.inputMode,
    darts: ui.visitDarts.map(d => ({ ...d }))
  });
  p.lastVisit = totalPts;
  p.score = live.score;
  p.startedIn = live.startedIn;
  if (p.memberIds && p.memberIds.length > 1) {
    p.memberCursor = (p.memberCursor + 1) % p.memberIds.length;
  }
  ui.visitDarts = [];
  m.updatedAt = Date.now();
  let callout = null;
  if (totalPts === 180) { haptic("180"); callout = makeCallout("180", "180", `${getPlayer(p.id).name}`, "#e0b94d", "rgba(224,185,77,0.35)"); }
  else if (totalPts >= 140) { haptic("high"); callout = makeCallout("ton140", `${totalPts}`, `${getPlayer(p.id).name}`, "#71e3ed", "rgba(113,227,237,0.35)"); }
  else if (totalPts >= 100) { haptic("ok"); callout = makeCallout("ton", `${totalPts}`, `${getPlayer(p.id).name}`, "#9c85ff", "rgba(156,133,255,0.3)"); }
  else haptic("ok");
  m.currentTurnIndex = (m.currentTurnIndex + 1) % m.players.length;
  saveState();
  if (typeof pushOnlineMatchState === "function") pushOnlineMatchState(m);
  broadcastTVState(callout, null, { id: uid("vf"), playerId: p.id, points: totalPts, isBust: false, isCheckout: false, ts: Date.now() });
  render();
  if (getActiveMatch()) scheduleBotThrowIfNeeded(850);
}

function submitCurrentVisitManual() {
  const m = getActiveMatch();
  if (!m || !ui.visitDarts.length || isBotTurn(m)) return;
  while (ui.visitDarts.length < 3 && getActiveMatch()) {
    const prevLen = m.visits.length;
    recordDart({ label: "MISS", base: 0, mult: 0, points: 0 }, ui.inputMode);
    if (m.visits.length > prevLen) break;
  }
}

function kpTap(k) {
  const m = getActiveMatch();
  if (m && typeof isOnlineOpponentTurn === "function" && isOnlineOpponentTurn(m)) {
    toast("Waiting for opponent's turn", "am");
    return;
  }
  if (k === "CLR") { ui.keypadBuf = ""; render(); return; }
  if (k === "OK") { submitKeypad(); return; }
  if (ui.keypadBuf.length >= 3) return;
  const next = ui.keypadBuf === "0" ? k : ui.keypadBuf + k;
  if (parseInt(next, 10) > 180) { toast("Max visit is 180", "am"); return; }
  ui.keypadBuf = next;
  render();
}

function submitKeypadVal(val) {
  const m = getActiveMatch();
  if (m && typeof isOnlineOpponentTurn === "function" && isOnlineOpponentTurn(m)) {
    toast("Waiting for opponent's turn", "am");
    return;
  }
  const prevVisits = m ? m.visits.length : 0;
  const actName = m ? getPlayer(m.players[m.currentTurnIndex].id).name : "";
  ui.keypadBuf = String(val);
  submitKeypad();
  const after = getActiveMatch();
  if (after && after.visits.length > prevVisits) {
    toast(`${actName}: ${val}`, "em", {
      actionText: "Undo",
      duration: 3600,
      onAction: () => undoOneDart()
    });
  }
}

function minCheckoutDarts(score, outMode) {
  if (getCheckout(score, 1, outMode)) return 1;
  if (getCheckout(score, 2, outMode)) return 2;
  return 3;
}

function submitKeypad() {
  const m = getActiveMatch();
  if (!m) return;
  if (isBotTurn(m)) { toast("DartBot is throwing", "am"); return; }
  const val = parseInt(ui.keypadBuf || "0", 10);
  if (isNaN(val) || val < 0 || val > 180) { toast("Enter 0–180", "am"); return; }
  // Impossible 3-dart totals
  const impossible = [163, 166, 169, 172, 173, 175, 176, 178, 179];
  if (impossible.includes(val)) { toast(`${val} is not possible`, "am"); return; }

  const p = m.players[m.currentTurnIndex];
  const wasOnFinish = p.startedIn && isCheckoutPossible(p.score, m.config.outMode);

  // Double In / Master In opening visit validation
  if (!p.startedIn && m.config.inMode === "double" && (val === 1 || val > 170)) {
    toast(`${val} is not possible on Double In`, "am");
    return;
  }
  if (!p.startedIn && m.config.inMode === "master" && val === 1) {
    toast("1 is not possible on Master In", "am");
    return;
  }

  const next = p.score - val;
  const isBust = next < 0 || (next === 1 && m.config.outMode !== "straight") || (next === 0 && !isCheckoutPossible(p.score, m.config.outMode));
  const isCheckout = next === 0 && !isBust;

  if (m.config.coPrompt && (isCheckout || (wasOnFinish && !isBust))) {
    openCheckoutPromptSheet(val, isCheckout);
    return;
  }

  const dartsUsed = isCheckout ? minCheckoutDarts(val, m.config.outMode) : 3;
  commitKeypadVisit(val, dartsUsed, isCheckout ? 1 : 0, isBust, isCheckout);
}

function openCheckoutPromptSheet(val, isCheckout) {
  const m = getActiveMatch();
  if (!m) return;
  const p = m.players[m.currentTurnIndex];
  const minDarts = isCheckout ? minCheckoutDarts(val, m.config.outMode) : 3;

  // Each missed double costs a dart, so darts - misses must still cover the finish
  const quick = [[2, 1], [3, 1], [3, 2]].filter(([darts, miss]) => darts - miss >= minDarts);
  const quickHTML = quick.length ? `
      <div class="text-xs muted">Buttons above log no misses. Missed a double? Tap one below instead.</div>
      <div class="grid-3 mt-1">
        ${quick.map(([darts, miss]) => `<button class="btn btn-xs" onclick="closeSheet(); commitKeypadVisit(${val}, ${darts}, ${miss + 1}, false, true);">${darts}d (${miss} miss)</button>`).join("")}
      </div>` : "";

  if (isCheckout) {
    openSheet(`
      <div class="sheet-title"><span>Checkout ${val}</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
      <div class="muted text-sm mb-2">How many darts were used to check out <strong>${val}</strong>?</div>
      <div class="grid-3 mb-2">
        ${[1, 2, 3].map(d => `<button class="btn ${d < minDarts ? "" : "btn-primary"}" ${d < minDarts ? "disabled" : ""} onclick="closeSheet(); commitKeypadVisit(${val}, ${d}, -1, false, true);">${d} Dart${d > 1 ? "s" : ""}</button>`).join("")}
      </div>
      ${quickHTML}
    `);
  } else {
    openSheet(`
      <div class="sheet-title"><span>Darts at a Finish?</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
      <div class="muted text-sm mb-2">${esc(getPlayer(p.id).name)} started on <strong>${p.score}</strong> and scored <strong>${val}</strong>. How many darts missed at a double/finish?</div>
      <div class="grid-4 mb-2">
        ${[0, 1, 2, 3].map(att => `<button class="btn ${att === 0 ? "btn-primary" : "btn-amber"}" onclick="closeSheet(); commitKeypadVisit(${val}, 3, ${att}, false, false);">${att}</button>`).join("")}
      </div>
      <button class="btn btn-xs btn-ghost btn-block" onclick="disableCheckoutPromptAndCommit(${val})">Always Skip (Fast Pub Scoring)</button>
    `);
  }
}

function disableCheckoutPromptAndCommit(val) {
  const m = getActiveMatch();
  if (m) m.config.coPrompt = false;
  ui.setup.coPrompt = false;
  saveUIPrefs();
  closeSheet();
  commitKeypadVisit(val, 3, 0, false, false);
  toast("Double prompt disabled (re-enable in Match Settings)", "am");
}

function commitKeypadVisit(val, dartsUsed, coAttOverride, isBust, isCheckout) {
  const m = getActiveMatch();
  if (!m) return;
  if (ui.tv.taleOfTape) ui.tv.taleOfTape = false;
  pushUndoSnapshot(m);
  const p = m.players[m.currentTurnIndex];
  const totalPts = isBust ? 0 : val;
  const coAttempts = coAttOverride === -1 ? 1 : coAttOverride;

  m.visits.push({
    id: uid("v"),
    playerId: p.id,
    throwerId: p.memberIds && p.memberIds.length ? p.memberIds[p.memberCursor % p.memberIds.length] : p.id,
    setNumber: m.setNumber,
    legNumber: m.legNumber,
    points: totalPts,
    dartsUsed,
    isBust,
    isCheckout,
    coAttempts,
    checkoutScore: isCheckout ? totalPts : 0,
    inputMode: "keypad",
    darts: []
  });

  p.lastVisit = totalPts;
  if (p.memberIds && p.memberIds.length > 1) {
    p.memberCursor = (p.memberCursor + 1) % p.memberIds.length;
  }
  ui.keypadBuf = "";
  ui.visitDarts = [];
  ui.dbdMult = 1;
  m.updatedAt = Date.now();

  let callout = null;
  if (isBust) {
    haptic("bust");
    toast("Bust", "cr");
    callout = makeCallout("bust", "BUST", `${getPlayer(p.id).name} · score reset`, "#e88a77", "rgba(232,138,119,0.35)");
    m.currentTurnIndex = (m.currentTurnIndex + 1) % m.players.length;
  } else if (isCheckout) {
    haptic("checkout");
    advanceAfterCheckout(m, m.currentTurnIndex, totalPts);
  } else {
    p.score -= totalPts;
    if (!p.startedIn && totalPts > 0 && m.config.inMode !== "straight") {
      p.startedIn = true;
    }
    if (totalPts === 180) { haptic("180"); callout = makeCallout("180", "180", `${getPlayer(p.id).name}`, "#e0b94d", "rgba(224,185,77,0.35)"); }
    else if (totalPts >= 140) callout = makeCallout("ton140", `${totalPts}`, `${getPlayer(p.id).name}`, "#71e3ed", "rgba(113,227,237,0.35)");
    else if (totalPts >= 100) callout = makeCallout("ton", `${totalPts}`, `${getPlayer(p.id).name}`, "#9c85ff", "rgba(156,133,255,0.3)");
    else haptic("ok");
    m.currentTurnIndex = (m.currentTurnIndex + 1) % m.players.length;
  }
  saveState();
  if (typeof pushOnlineMatchState === "function") pushOnlineMatchState(m);
  const visitFlash = { id: uid("vf"), playerId: p.id, points: totalPts, isBust, isCheckout, ts: Date.now() };
  if (!isCheckout) broadcastTVState(callout, null, visitFlash);
  render();
  if (getActiveMatch()) scheduleBotThrowIfNeeded(850);
}

// Strict 1-Dart Undo across current visit and previously committed Dart-by-Dart / Board visits
function undoOneDart() {
  cancelBotThrow();
  const m = getActiveMatch();
  if (!m) return;
  if (typeof isOnlineOpponentTurn === "function" && isOnlineOpponentTurn(m)) {
    toast("Waiting for opponent's turn", "am");
    return;
  }
  ui.dbdMult = 1;
  ui.kbBuf = "";

  if (ui.visitDarts.length > 0) {
    ui.visitDarts.pop();
    broadcastTVState();
    render();
    scheduleBotThrowIfNeeded(1100);
    return;
  }

  if (!m.undoStack.length) {
    toast("Nothing to undo", "am");
    scheduleBotThrowIfNeeded(900);
    return;
  }

  const lastVisit = m.visits[m.visits.length - 1];
  const snap = m.undoStack.pop();
  m.players = snap.players;
  m.currentTurnIndex = snap.currentTurnIndex;
  m.legStarterIndex = snap.legStarterIndex;
  m.setStarterIndex = snap.setStarterIndex;
  m.setNumber = snap.setNumber;
  m.legNumber = snap.legNumber;
  m.visits = m.visits.slice(0, snap.visitsLen);
  m.legHistory = m.legHistory.slice(0, snap.legHistoryLen);
  m.updatedAt = Date.now();
  ui.keypadBuf = "";

  // If the reverted visit contained individual darts (>1), restore the first n-1 darts
  if (lastVisit && Array.isArray(lastVisit.darts) && lastVisit.darts.length > 1) {
    ui.visitDarts = lastVisit.darts.slice(0, -1);
    if (ui.inputMode === "keypad") {
      ui.inputMode = lastVisit.inputMode === "board" ? "board" : "dbd";
    }
  } else {
    ui.visitDarts = [];
  }

  saveState();
  if (typeof pushOnlineMatchState === "function") pushOnlineMatchState(m);
  broadcastTVState();
  render();
  scheduleBotThrowIfNeeded(1100);
}

function computeCareerPlayerStats(pid) {
  const matches = state.completedMatches.filter(m => m.players.some(p => p.id === pid));
  let wins = 0, pts = 0, dts = 0, f9Pts = 0, f9Dts = 0, coHits = 0, coAtt = 0, highCo = 0, c180 = 0, bestLeg = 0;
  matches.forEach(m => {
    if (m.winnerId === pid) wins++;
    const pv = m.visits.filter(v => v.playerId === pid);
    pv.forEach(v => {
      pts += v.points; dts += v.dartsUsed;
      if (v.points === 180) c180++;
      if (v.isCheckout) { coHits++; highCo = Math.max(highCo, v.checkoutScore || v.points); }
      coAtt += v.coAttempts || (v.isCheckout ? 1 : 0);
    });
    const legMap = new Map();
    pv.forEach(v => {
      const k = `${v.setNumber}-${v.legNumber}`;
      if (!legMap.has(k)) legMap.set(k, []);
      legMap.get(k).push(v);
    });
    legMap.forEach(vs => {
      let used = 0;
      for (const v of vs) {
        if (used < 9) { f9Pts += v.points; f9Dts += v.dartsUsed; }
        used += v.dartsUsed;
      }
    });
    (m.legHistory || []).forEach(lh => {
      if (lh.winnerId === pid && lh.darts > 0) {
        bestLeg = bestLeg ? Math.min(bestLeg, lh.darts) : lh.darts;
      }
    });
  });
  return {
    matches: matches.length,
    wins,
    avg3: dts ? (pts / dts) * 3 : 0,
    first9: f9Dts ? (f9Pts / f9Dts) * 3 : 0,
    coPct: coAtt ? (coHits / coAtt) * 100 : 0,
    coHits, coAtt, highCo, c180, bestLeg
  };
}

function computeH2H(p1Id, p2Id) {
  const shared = state.completedMatches.filter(m =>
    m.players.some(p => p.id === p1Id) && m.players.some(p => p.id === p2Id)
  );
  const mk = () => ({ wins: 0, legs: 0, pts: 0, dts: 0, f9Pts: 0, f9Dts: 0, coHits: 0, coAtt: 0, highCo: 0, c180: 0, c140: 0, c100: 0, breaks: 0 });
  const a = mk(), b = mk();

  shared.forEach(m => {
    if (m.winnerId === p1Id) a.wins++;
    else if (m.winnerId === p2Id) b.wins++;

    [[p1Id, a], [p2Id, b]].forEach(([pid, acc]) => {
      const rec = m.players.find(p => p.id === pid);
      if (rec) acc.breaks += rec.breaks || 0;
      const pv = m.visits.filter(v => v.playerId === pid);
      pv.forEach(v => {
        acc.pts += v.points; acc.dts += v.dartsUsed;
        if (v.points === 180) acc.c180++;
        if (v.points >= 140) acc.c140++;
        if (v.points >= 100) acc.c100++;
        if (v.isCheckout) { acc.coHits++; acc.highCo = Math.max(acc.highCo, v.checkoutScore || v.points); }
        acc.coAtt += v.coAttempts || (v.isCheckout ? 1 : 0);
      });
      const lg = new Map();
      pv.forEach(v => {
        const k = `${v.setNumber}-${v.legNumber}`;
        if (!lg.has(k)) lg.set(k, []);
        lg.get(k).push(v);
      });
      lg.forEach(vs => {
        let u = 0;
        for (const v of vs) { if (u < 9) { acc.f9Pts += v.points; acc.f9Dts += v.dartsUsed; } u += v.dartsUsed; }
      });
      (m.legHistory || []).forEach(lh => { if (lh.winnerId === pid) acc.legs++; });
    });
  });

  const fin = (x) => ({
    ...x,
    avg3: x.dts ? (x.pts / x.dts) * 3 : 0,
    first9: x.f9Dts ? (x.f9Pts / x.f9Dts) * 3 : 0,
    coPct: x.coAtt ? (x.coHits / x.coAtt) * 100 : 0
  });

  return {
    total: shared.length,
    p1Wins: a.wins,
    p2Wins: b.wins,
    p1: fin(a),
    p2: fin(b),
    recent: shared.slice(0, 8)
  };
}

function computeMatchStats(m) {
  const out = {};
  for (const pl of m.players) {
    const pv = m.visits.filter(v => v.playerId === pl.id);
    const pts = pv.reduce((s, v) => s + v.points, 0);
    const dts = pv.reduce((s, v) => s + v.dartsUsed, 0);
    const avg3 = dts ? (pts / dts) * 3 : 0;
    const avg1 = dts ? pts / dts : 0;

    // Current leg
    const curLegV = pv.filter(v => v.setNumber === m.setNumber && v.legNumber === m.legNumber);
    const legPts = curLegV.reduce((s, v) => s + v.points, 0);
    const legDarts = curLegV.reduce((s, v) => s + v.dartsUsed, 0);
    const legAvg = legDarts ? (legPts / legDarts) * 3 : 0;

    // Current set
    const curSetV = pv.filter(v => v.setNumber === m.setNumber);
    const setPts = curSetV.reduce((s, v) => s + v.points, 0);
    const setDarts = curSetV.reduce((s, v) => s + v.dartsUsed, 0);
    const setAvg = setDarts ? (setPts / setDarts) * 3 : 0;

    // Group by leg for first-9, leg avg, best leg darts
    const legMap = new Map();
    pv.forEach(v => {
      const k = `${v.setNumber}-${v.legNumber}`;
      if (!legMap.has(k)) legMap.set(k, []);
      legMap.get(k).push(v);
    });

    let f9Pts = 0, f9Dts = 0;
    let bestLegAvg = 0, lastLegAvg = 0;
    const legKeys = Array.from(legMap.keys());
    legKeys.forEach((k, idx) => {
      const vs = legMap.get(k);
      let used = 0, lp = 0;
      for (const v of vs) {
        if (used < 9) {
          f9Pts += v.points;
          f9Dts += v.dartsUsed;
        }
        used += v.dartsUsed;
        lp += v.points;
      }
      const la = used ? (lp / used) * 3 : 0;
      if (la > bestLegAvg) bestLegAvg = la;
      if (idx === legKeys.length - 1 && m.legHistory.some(lh => `${lh.setNumber}-${lh.legNumber}` === k)) {
        lastLegAvg = la;
      }
    });
    if (!lastLegAvg && m.legHistory.length) {
      const prevLh = m.legHistory[m.legHistory.length - 1];
      const pk = `${prevLh.setNumber}-${prevLh.legNumber}`;
      const pvs = legMap.get(pk) || [];
      const pp = pvs.reduce((s, v) => s + v.points, 0);
      const pd = pvs.reduce((s, v) => s + v.dartsUsed, 0);
      lastLegAvg = pd ? (pp / pd) * 3 : 0;
    }

    // Power avg (non-checkout visits)
    const powV = pv.filter(v => !v.isCheckout);
    const powPts = powV.reduce((s, v) => s + v.points, 0);
    const powDts = powV.reduce((s, v) => s + v.dartsUsed, 0);
    const powerAvg = powDts ? (powPts / powDts) * 3 : 0;

    // Checkout & leg wins
    const coHits = pv.filter(v => v.isCheckout).length;
    const coAtt = pv.reduce((s, v) => s + (v.coAttempts || (v.isCheckout ? 1 : 0)), 0);
    const coPct = coAtt ? (coHits / coAtt) * 100 : 0;
    const highCo = pv.reduce((mx, v) => Math.max(mx, v.checkoutScore || 0), 0);
    const highCoVisit = pv.find(v => v.isCheckout && v.checkoutScore === highCo);
    const highCoRoute = highCoVisit && highCoVisit.darts.length ? highCoVisit.darts.map(d => d.label).join(" ") : "";
    const tonPlusCo = pv.filter(v => v.isCheckout && v.checkoutScore >= 100).length;

    const wonLegs = m.legHistory.filter(l => l.winnerId === pl.id);
    const bestLegDarts = wonLegs.length ? Math.min(...wonLegs.map(l => l.darts)) : 0;
    const worstLegDarts = wonLegs.length ? Math.max(...wonLegs.map(l => l.darts)) : 0;
    const avgLegDarts = wonLegs.length ? wonLegs.reduce((s, l) => s + l.darts, 0) / wonLegs.length : 0;
    const startedLegsDone = m.legHistory.filter(l => l.starterId === pl.id).length;
    const holdsWon = m.legHistory.filter(l => l.starterId === pl.id && l.winnerId === pl.id).length;
    const breaksWon = m.legHistory.filter(l => l.starterId !== pl.id && l.winnerId === pl.id).length;
    const holdPct = startedLegsDone ? (holdsWon / startedLegsDone) * 100 : 0;

    // Bands
    const c180 = pv.filter(v => v.points === 180).length;
    const c171 = pv.filter(v => v.points >= 171 && v.points <= 179).length;
    const c140 = pv.filter(v => v.points >= 140).length;
    const c100 = pv.filter(v => v.points >= 100).length;
    const c80 = pv.filter(v => v.points >= 80 && v.points < 100).length;
    const c60 = pv.filter(v => v.points >= 60 && v.points < 80).length;
    const busts = pv.filter(v => v.isBust).length;
    const highVisit = pv.reduce((mx, v) => Math.max(mx, v.points), 0);

    // Individual dart stats
    const allDarts = pv.flatMap(v => v.darts || []);
    const trebles = allDarts.filter(d => d.mult === 3).length;
    const t20s = allDarts.filter(d => d.label === "T20").length;
    const doubles = allDarts.filter(d => d.mult === 2 && d.base !== 25).length;
    const bulls = allDarts.filter(d => d.label === "BULL" || d.label === "25").length;
    const misses = allDarts.filter(d => d.points === 0).length;
    const heatPoints = allDarts.filter(d => typeof d.x === "number" && typeof d.y === "number");

    out[pl.id] = {
      pts, dts, avg3, avg1,
      legPts, legDarts, legAvg,
      setPts, setDarts, setAvg,
      first9Avg: f9Dts ? (f9Pts / f9Dts) * 3 : 0,
      bestLegAvg, lastLegAvg, powerAvg,
      coHits, coAtt, coPct, missedDoubles: Math.max(0, coAtt - coHits),
      highCo, highCoRoute, tonPlusCo,
      bestLegDarts, worstLegDarts, avgLegDarts,
      holds: pl.holds || 0, breaks: pl.breaks || 0,
      holdsWon, breaksWon, holdPct, totalLegsWon: wonLegs.length,
      c180, c171, c140, c100, c80, c60, busts, highVisit,
      trebles, t20s, doubles, bulls, misses,
      heatPoints, recentVisits: pv.slice(-8).reverse()
    };
  }
  return out;
}
