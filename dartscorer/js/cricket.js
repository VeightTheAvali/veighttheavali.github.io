"use strict";

/* ============================================================================
   CRICKET ENGINE & SCREEN (Standard & Cut-Throat, Singles & Teams/Doubles)
   ============================================================================ */
const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25];

function getActiveCricket() {
  if (!ui.activeCricketId) return null;
  return (state.savedCricketMatches || []).find(m => m.id === ui.activeCricketId) || null;
}

function emptyCricketMarks() {
  return { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 };
}

function createCricketMatchObject(config, playerIds) {
  return {
    id: uid("crk"),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    config: {
      variant: config.variant === "cutthroat" ? "cutthroat" : "standard",
      formatType: config.formatType || "firstTo",
      legsTarget: Number(config.legsTarget) || 1,
      alternateThrow: config.alternateThrow !== undefined ? !!config.alternateThrow : true
    },
    players: playerIds.map(id => {
      const info = getPlayer(id);
      return {
        id,
        memberIds: info.isTeam && Array.isArray(info.memberIds) ? [...info.memberIds] : null,
        memberCursor: 0,
        marks: emptyCricketMarks(),
        points: 0,
        legsWon: 0,
        totalMarks: 0,
        totalDarts: 0
      };
    }),
    legNumber: 1,
    legStarterIndex: 0,
    currentTurnIndex: 0,
    visitDarts: [],
    undoStack: [],
    winnerId: null
  };
}

function startCricketMatch(config, playerIds) {
  if (!Array.isArray(state.savedCricketMatches)) state.savedCricketMatches = [];
  const match = createCricketMatchObject(config, playerIds);
  state.savedCricketMatches.unshift(match);
  ui.activeCricketId = match.id;
  ui.dbdMult = 1;
  saveState();
  broadcastTVState();
  render();
}

function resumeSavedCricket(id) {
  ui.activeCricketId = id;
  ui.dbdMult = 1;
  broadcastTVState();
  render();
}

function confirmDeleteSavedCricket(id) {
  openConfirm({
    title: "Delete Saved Cricket Match?",
    message: "This ongoing Cricket match will be permanently removed.",
    confirmText: "Delete Match",
    danger: true,
    onConfirm: () => {
      state.savedCricketMatches = (state.savedCricketMatches || []).filter(m => m.id !== id);
      if (!Array.isArray(state.deletedLiveMatchIds)) state.deletedLiveMatchIds = [];
      state.deletedLiveMatchIds.push(id);
      if (ui.activeCricketId === id) ui.activeCricketId = null;
      saveState();
      render();
    }
  });
}

function pushCricketUndo(m) {
  m.undoStack.push({
    players: JSON.parse(JSON.stringify(m.players)),
    legNumber: m.legNumber,
    legStarterIndex: m.legStarterIndex,
    currentTurnIndex: m.currentTurnIndex,
    visitDarts: JSON.parse(JSON.stringify(m.visitDarts))
  });
  if (m.undoStack.length > 100) m.undoStack.shift();
}

function checkCricketLegWinner(m, idx) {
  const pl = m.players[idx];
  const allClosed = CRICKET_TARGETS.every(t => (pl.marks[t] || 0) >= 3);
  if (!allClosed) return false;
  if (m.players.length <= 1) return true;
  const others = m.players.filter((_, i) => i !== idx);
  if (m.config.variant === "cutthroat") {
    return others.every(o => pl.points <= o.points);
  }
  return others.every(o => pl.points >= o.points);
}

function advanceCricketTurn(m) {
  const cur = m.players[m.currentTurnIndex];
  if (cur.memberIds && cur.memberIds.length > 1) {
    cur.memberCursor = (cur.memberCursor + 1) % cur.memberIds.length;
  }
  m.visitDarts = [];
  m.currentTurnIndex = (m.currentTurnIndex + 1) % m.players.length;
}

function recordCricketDart(target, mult, coord = null) {
  const m = getActiveCricket();
  if (!m) return;
  pushCricketUndo(m);
  ui.dbdMult = 1;

  const idx = m.currentTurnIndex;
  const pl = m.players[idx];
  const isTarget = CRICKET_TARGETS.includes(target);
  const effMult = isTarget ? (target === 25 ? Math.min(2, mult) : Math.min(3, mult)) : 0;

  let marksScored = 0;
  let ptsAdded = 0;

  if (isTarget && effMult > 0) {
    const prev = pl.marks[target] || 0;
    const needed = Math.max(0, 3 - prev);
    const closingMarks = Math.min(effMult, needed);
    const overflow = Math.max(0, effMult - needed);
    pl.marks[target] = Math.min(3, prev + effMult);

    const openOpponents = m.players.filter((o, i) => i !== idx && (o.marks[target] || 0) < 3);
    const scoringMarks = openOpponents.length > 0 ? overflow : 0;
    marksScored = closingMarks + scoringMarks;
    pl.totalMarks += marksScored;

    if (scoringMarks > 0) {
      const val = scoringMarks * target;
      if (m.config.variant === "cutthroat") {
        openOpponents.forEach(o => { o.points += val; });
      } else {
        pl.points += val;
      }
      ptsAdded = val;
    }
  }

  pl.totalDarts += 1;
  const lbl = !isTarget || effMult === 0
    ? "MISS"
    : target === 25
      ? (effMult === 2 ? "BULL" : "25")
      : (effMult === 3 ? "T" : effMult === 2 ? "D" : "S") + target;

  m.visitDarts.push({
    target,
    mult: effMult,
    label: lbl,
    marks: marksScored,
    pts: ptsAdded,
    ...(coord ? { x: coord.x, y: coord.y } : {})
  });
  m.updatedAt = Date.now();

  if (checkCricketLegWinner(m, idx)) {
    pl.legsWon += 1;
    const needed = legsNeededToWin(m.config);
    if (pl.legsWon >= needed) {
      finishCricketMatch(m, pl.id);
      return;
    }
    toast(`${getPlayer(pl.id).name} wins Leg ${m.legNumber}`, "em");
    m.legNumber += 1;
    if (m.config.alternateThrow) {
      m.legStarterIndex = (m.legStarterIndex + 1) % m.players.length;
    }
    m.players.forEach(p => {
      p.marks = emptyCricketMarks();
      p.points = 0;
    });
    if (pl.memberIds && pl.memberIds.length > 1) {
      pl.memberCursor = ((pl.memberCursor || 0) + 1) % pl.memberIds.length;
    }
    m.visitDarts = [];
    m.currentTurnIndex = m.legStarterIndex;
    saveState();
    broadcastTVState();
    render();
    return;
  }

  if (m.visitDarts.length >= 3) {
    advanceCricketTurn(m);
  }

  saveState();
  broadcastTVState();
  render();
}

function submitCricketTurnEarly() {
  const m = getActiveCricket();
  if (!m) return;
  pushCricketUndo(m);
  const pl = m.players[m.currentTurnIndex];
  const remaining = Math.max(0, 3 - m.visitDarts.length);
  pl.totalDarts += remaining;
  advanceCricketTurn(m);
  m.updatedAt = Date.now();
  saveState();
  broadcastTVState();
  render();
}

function undoCricketDart() {
  const m = getActiveCricket();
  if (!m) return;
  ui.dbdMult = 1;
  if (!m.undoStack.length) {
    toast("Nothing to undo", "am");
    return;
  }
  const snap = m.undoStack.pop();
  m.players = snap.players;
  m.legNumber = snap.legNumber;
  m.legStarterIndex = snap.legStarterIndex;
  m.currentTurnIndex = snap.currentTurnIndex;
  m.visitDarts = snap.visitDarts;
  m.updatedAt = Date.now();
  saveState();
  broadcastTVState();
  render();
}

function startCricketRematch(completedId) {
  const prev = (state.completedCricketMatches || []).find(m => m.id === completedId);
  if (!prev) return;
  const pids = prev.players.map(p => p.id);
  if (pids.length > 1) pids.push(pids.shift());
  closeSheet();
  toast("Cricket rematch started", "em");
  startCricketMatch({ ...prev.config }, pids);
}

function finishCricketMatch(m, winnerId) {
  window.__lastFinishedCricketSnapshot = JSON.parse(JSON.stringify(m));
  m.winnerId = winnerId;
  m.completedAt = Date.now();
  const completed = JSON.parse(JSON.stringify(m));
  completed.undoStack = [];
  if (!Array.isArray(state.completedCricketMatches)) state.completedCricketMatches = [];
  state.savedCricketMatches = (state.savedCricketMatches || []).filter(x => x.id !== m.id);
  state.completedCricketMatches.unshift(completed);
  ui.activeCricketId = null;
  saveState();
  if (typeof notifyMatchCompleted === "function") notifyMatchCompleted(completed, "cricket");
  broadcastTVState(makeCallout("match", "CRICKET WINNER", `${getPlayer(winnerId).name} wins`, getPlayer(winnerId).color, "rgba(44,143,88,0.35)"));

  const wInfo = getPlayer(winnerId);

  openSheet(`
    <div class="sheet-title"><span>Cricket Complete</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="card" style="text-align:center; border-color:${wInfo.color};">
      <div class="text-xs muted" style="letter-spacing:0.08em;font-weight:800;">WINNER · ${completed.config.variant === "cutthroat" ? "CUT-THROAT" : "STANDARD"}</div>
      <div style="font-size:26px;font-weight:900;font-family:var(--font-display);color:${wInfo.color};margin:4px 0;">${esc(wInfo.name)}</div>
    </div>
    <div class="table-wrap mb-2">
      <table class="tbl num">
        <thead><tr><th>Player</th><th class="r">Legs</th><th class="r">Pts</th><th class="r">Marks</th><th class="r">MPR</th></tr></thead>
        <tbody>
          ${completed.players.map(pl => {
            const info = getPlayer(pl.id);
            const mpr = pl.totalDarts ? ((pl.totalMarks / pl.totalDarts) * 3).toFixed(2) : "0.00";
            return `<tr>
              <td><span class="dot" style="background:${info.color};margin-right:6px;"></span><strong>${esc(info.name)}</strong></td>
              <td class="r">${pl.legsWon}</td>
              <td class="r">${pl.points}</td>
              <td class="r">${pl.totalMarks}</td>
              <td class="r fw-bold">${mpr}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
    <div class="grid-2 mb-1">
      <button class="btn btn-primary" onclick="startCricketRematch('${completed.id}')">${uiIcon("repeat", 14)} Rematch</button>
      <button class="btn btn-ghost" onclick="closeSheet(); render();">Done</button>
    </div>
    ${window.__lastFinishedCricketSnapshot?.id === completed.id ? `<button class="btn btn-xs btn-ghost btn-block mt-1" onclick="undoCricketWinningVisit('${completed.id}')">${uiIcon("undo", 12)} Accidental Finish? Undo Winning Visit</button>` : ""}
  `);
  render();
}

function undoCricketWinningVisit(completedId) {
  const snap = window.__lastFinishedCricketSnapshot;
  if (!snap || snap.id !== completedId) { toast("Cannot undo this Cricket match", "am"); return; }
  state.completedCricketMatches = (state.completedCricketMatches || []).filter(x => x.id !== completedId);
  if (!Array.isArray(state.savedCricketMatches)) state.savedCricketMatches = [];
  state.savedCricketMatches.unshift(snap);
  ui.activeCricketId = snap.id;
  window.__lastFinishedCricketSnapshot = null;
  closeSheet();
  undoCricketDart();
}

function openCricketLiveStatsSheet() {
  const m = getActiveCricket();
  if (!m) return;
  openSheet(`
    <div class="sheet-title"><span>${uiIcon("stats", 15)} Live Cricket Stats</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="table-wrap mb-2">
      <table class="tbl num">
        <thead><tr><th>Player</th><th class="r">Pts</th><th class="r">Marks</th><th class="r">Darts</th><th class="r">MPR</th></tr></thead>
        <tbody>
          ${m.players.map(pl => {
            const inf = getPlayer(pl.id);
            const mpr = pl.totalDarts ? ((pl.totalMarks / pl.totalDarts) * 3).toFixed(2) : "0.00";
            return `<tr>
              <td><span class="dot" style="background:${inf.color};margin-right:6px;"></span><strong>${esc(inf.name)}</strong></td>
              <td class="r">${pl.points}</td>
              <td class="r">${pl.totalMarks}</td>
              <td class="r">${pl.totalDarts}</td>
              <td class="r fw-bold" style="color:var(--accent);">${mpr}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
    <div class="card">
      <div class="card-title"><span>Closed Beds (20–15 &amp; Bull)</span></div>
      ${m.players.map(pl => {
        const inf = getPlayer(pl.id);
        const closed = CRICKET_TARGETS.filter(t => (pl.marks[t] || 0) >= 3);
        return `
          <div class="order-item">
            <span class="fw-bold text-sm" style="color:${inf.color};">${esc(inf.name)}</span>
            <span class="text-xs num muted">${closed.length}/7 · ${closed.map(t => t === 25 ? "B" : t).join(", ") || "None"}</span>
          </div>
        `;
      }).join("")}
    </div>
  `);
}

function cricketMarkSymbol(count) {
  if (count >= 3) return `<span class="crk-mark closed" title="Closed">⊗</span>`;
  if (count === 2) return `<span class="crk-mark two" title="2 marks">✕</span>`;
  if (count === 1) return `<span class="crk-mark one" title="1 mark">／</span>`;
  return `<span class="crk-mark empty">·</span>`;
}

function openExitCricketSheet() {
  openSheet(`
    <div class="sheet-title"><span>Exit Cricket</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="muted text-sm mb-2">Save this Cricket match to resume later, or permanently abandon it.</div>
    <button class="btn btn-primary btn-block mb-2" onclick="closeSheet(); ui.activeCricketId=null; broadcastTVState(); render();">Save &amp; Exit to Menu</button>
    <button class="btn btn-danger btn-block" onclick="closeSheet(); confirmAbandonActiveCricket();">Abandon &amp; Delete Match</button>
  `);
}

function confirmAbandonActiveCricket() {
  const m = getActiveCricket();
  if (!m) return;
  openConfirm({
    title: "Abandon Cricket Match?",
    message: "This Cricket match will be permanently deleted.",
    confirmText: "Delete Match",
    danger: true,
    onConfirm: () => {
      state.savedCricketMatches = (state.savedCricketMatches || []).filter(x => x.id !== m.id);
      if (!Array.isArray(state.deletedLiveMatchIds)) state.deletedLiveMatchIds = [];
      state.deletedLiveMatchIds.push(m.id);
      ui.activeCricketId = null;
      saveState();
      render();
    }
  });
}

function renderActiveCricket() {
  const m = getActiveCricket();
  if (!m) return;
  const variantLbl = m.config.variant === "cutthroat" ? "Cut-Throat" : "Standard";
  const fmtLbl = m.config.legsTarget > 1 ? ` · ${m.config.formatType === "bestOf" ? "BO" : "FT"}${m.config.legsTarget}` : "";

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <button class="btn btn-xs btn-ghost" onclick="openExitCricketSheet()">← Exit</button>
      <span class="pill pill-am num">Cricket · ${variantLbl}${fmtLbl}</span>
      <div class="row" style="gap:5px;">
        <button class="icon-btn" onclick="openTVSheet()" title="TV Display">${uiIcon("tv", 15)}</button>
        <button class="icon-btn" onclick="openCricketLiveStatsSheet()" title="Live Cricket Stats">${uiIcon("stats", 15)}</button>
        <button class="icon-btn" onclick="undoCricketDart()" title="Undo">${uiIcon("undo", 15)}</button>
      </div>
    </div>
  `;

  const allClosedTarget = (t) => m.players.every(p => (p.marks[t] || 0) >= 3);
  const bedW = window.innerWidth < 380 ? "40px" : window.innerWidth >= 680 ? "62px" : "52px";
  const colsStyle = `grid-template-columns: repeat(${m.players.length}, minmax(0, 1fr)) ${bedW};`;
  const isTwo = m.players.length === 2;

  const matrixHTML = isTwo ? `
    <div class="crk-board">
      <div class="crk-head-2">
        ${m.players.map((pl, idx) => {
          const info = getPlayer(pl.id);
          const act = idx === m.currentTurnIndex;
          const thrower = pl.memberIds && pl.memberIds.length ? getPlayer(pl.memberIds[pl.memberCursor % pl.memberIds.length]) : null;
          const mpr = pl.totalDarts ? ((pl.totalMarks / pl.totalDarts) * 3).toFixed(1) : "0.0";
          return `
            <div class="crk-phead ${act ? "active" : ""}" style="--p-accent:${info.color};">
              <div class="sb-name"><span class="dot" style="background:${info.color};"></span><span>${esc(info.name)}</span></div>
              ${thrower ? `<div class="text-xs muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${act ? "Throwing: " : "Next: "}<strong>${esc(thrower.name)}</strong></div>` : ""}
              <div class="row-between mt-1 num">
                <span class="crk-pts">${pl.points}</span>
                <span class="text-xs muted">${m.config.legsTarget > 1 ? `L${pl.legsWon} · ` : ""}${mpr} MPR</span>
              </div>
            </div>
          `;
        }).join("")}
      </div>
      <div class="crk-rows-2">
        ${CRICKET_TARGETS.map(t => {
          const dead = allClosedTarget(t);
          return `
            <div class="crk-row-2 ${dead ? "dead" : ""}">
              <div class="crk-cell">${cricketMarkSymbol(m.players[0].marks[t] || 0)}</div>
              <div class="crk-tgt num">${t === 25 ? "BULL" : t}</div>
              <div class="crk-cell">${cricketMarkSymbol(m.players[1].marks[t] || 0)}</div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  ` : `
    <div class="crk-board">
      <div class="crk-multi-head" style="${colsStyle}">
        ${m.players.map((pl, idx) => {
          const info = getPlayer(pl.id);
          const act = idx === m.currentTurnIndex;
          const thrower = pl.memberIds && pl.memberIds.length ? getPlayer(pl.memberIds[pl.memberCursor % pl.memberIds.length]) : null;
          return `
            <div class="crk-phead ${act ? "active" : ""}" style="--p-accent:${info.color};">
              <div class="sb-name"><span class="dot" style="background:${info.color};"></span><span>${esc(info.name)}</span></div>
              ${thrower ? `<div class="text-xs muted" style="font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(thrower.name)}</div>` : ""}
              <div class="crk-pts num">${pl.points}</div>
            </div>
          `;
        }).join("")}
        <div class="crk-tgt-hdr">BED</div>
      </div>
      <div class="crk-rows-multi">
        ${CRICKET_TARGETS.map(t => {
          const dead = allClosedTarget(t);
          return `
            <div class="crk-row-multi ${dead ? "dead" : ""}" style="${colsStyle}">
              ${m.players.map(pl => `<div class="crk-cell">${cricketMarkSymbol(pl.marks[t] || 0)}</div>`).join("")}
              <div class="crk-tgt num">${t === 25 ? "B" : t}</div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;

  const visitStrip = `
    <div class="visit-strip num">
      ${[0, 1, 2].map(i => {
        const d = m.visitDarts[i];
        const isCurr = i === m.visitDarts.length;
        return `<div class="v-slot ${d ? (d.marks > 0 ? "filled" : "") : isCurr ? "curr" : ""}">${d ? esc(d.label) : "D" + (i + 1)}</div>`;
      }).join("")}
      <div class="v-total">${m.visitDarts.reduce((s, d) => s + (d.marks || 0), 0)}M</div>
    </div>
  `;

  const mult = ui.dbdMult;
  const pre = mult === 3 ? "T" : mult === 2 ? "D" : "";
  const isBoard = ui.cricketInputMode === "board";

  const body = document.getElementById("shell-body");
  body.innerHTML = `
    <div class="match-layout">
      <div class="sb-zone">${matrixHTML}</div>
      <div class="match-input-col">
        <div class="mode-seg" style="grid-template-columns:1fr 1fr;">
          <button class="mode-seg-btn ${!isBoard ? "active" : ""}" onclick="ui.cricketInputMode='buttons'; render();">Buttons</button>
          <button class="mode-seg-btn ${isBoard ? "active" : ""}" onclick="ui.cricketInputMode='board'; render();">Board</button>
        </div>
        ${visitStrip}
        ${isBoard ? `
          <div class="board-wrap" id="crk-board-box"></div>
          <div class="dbd-actions" style="grid-template-columns:1fr 1fr 1fr;">
            <button style="color:var(--crimson-text);" onclick="recordCricketDart(0,0)">MISS</button>
            <button onclick="undoCricketDart()">${uiIcon("undo", 13)} Undo</button>
            <button style="background:var(--emerald-bg);border-color:var(--emerald-bd);color:var(--emerald-text);" onclick="submitCricketTurnEarly()">Next</button>
          </div>
        ` : `
          <div class="sdt-seg">
            <button class="sdt-btn ${mult === 1 ? "active-s" : ""}" onclick="ui.dbdMult=1; render();">Single</button>
            <button class="sdt-btn ${mult === 2 ? "active-d" : ""}" onclick="ui.dbdMult=2; render();">Double</button>
            <button class="sdt-btn ${mult === 3 ? "active-t" : ""}" onclick="ui.dbdMult=3; render();">Treble</button>
          </div>
          <div class="crk-btn-grid num">
            ${[20, 19, 18, 17, 16, 15].map(n => `
              <button class="crk-hit-btn" onclick="recordCricketDart(${n}, ${mult})">${pre}${n}</button>
            `).join("")}
            <button class="crk-hit-btn" onclick="recordCricketDart(25, 1)">25 <span class="text-xs muted">(1M)</span></button>
            <button class="crk-hit-btn crk-bull" onclick="recordCricketDart(25, 2)">BULL <span class="text-xs">(2M)</span></button>
          </div>
          <div class="dbd-actions" style="grid-template-columns:1fr 1fr 1fr;">
            <button style="color:var(--crimson-text);" onclick="recordCricketDart(0,0)">MISS</button>
            <button onclick="undoCricketDart()">${uiIcon("undo", 13)} Undo</button>
            <button style="background:var(--emerald-bg);border-color:var(--emerald-bd);color:var(--emerald-text);" onclick="submitCricketTurnEarly()">Next</button>
          </div>
        `}
      </div>
    </div>
  `;

  if (isBoard) {
    const pins = m.visitDarts.filter(d => typeof d.x === "number" && typeof d.y === "number");
    requestAnimationFrame(() => {
      mountInteractiveBoard(document.getElementById("crk-board-box"), {
        id: "crk-board-cv",
        pins,
        onThrow: (hit) => recordCricketDart(hit.base, hit.mult, { x: hit.x, y: hit.y })
      });
    });
  }
}
