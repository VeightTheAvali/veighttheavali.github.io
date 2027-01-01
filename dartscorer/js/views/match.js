"use strict";

/* 13. Active X01 Match Screen */
function renderActiveMatch() {
  const m = getActiveMatch();
  if (!m) return;

  const outShort = m.config.outMode === "straight" ? "SO" : m.config.outMode === "master" ? "MO" : "DO";
  const fmtShort = `${m.config.formatType === "bestOf" ? "BO" : "FT"}${m.config.legsTarget}`;

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <button class="btn btn-xs btn-ghost" onclick="openExitMatchSheet()">← Exit</button>
      <span class="pill pill-em num">${m.config.startScore} · ${outShort} · ${fmtShort}${m.config.twoClearLegs ? " · 2CL" : ""}</span>
      <div class="row" style="gap:5px;">
        <button class="icon-btn" onclick="openTVSheet()" title="TV Display">${uiIcon("tv", 15)}</button>
        <button class="icon-btn" onclick="openLiveStatsSheet()" title="Match Stats">${uiIcon("stats", 15)}</button>
        <button class="icon-btn" onclick="undoOneDart()" title="Undo">${uiIcon("undo", 15)}</button>
        <button class="icon-btn" onclick="openMatchOptionsSheet()" title="Options">${uiIcon("settings", 15)}</button>
      </div>
    </div>
  `;

  const live = computeLiveState(m);
  const stats = computeMatchStats(m);
  const targetLegs = legsNeededToWin(m.config);
  const isBoard = ui.inputMode === "board";

  const renderCard = (pl, idx) => {
    const info = getPlayer(pl.id);
    const act = idx === m.currentTurnIndex;
    const sc = act ? live.score : pl.score;
    const dl = act ? live.dartsLeft : 3;
    const hintsMode = ui.settings?.coachHints || "all";
    const co = act && live.startedIn && hintsMode !== "off" ? getCheckout(sc, dl, m.config.outMode, info) : null;
    const setup = act && live.startedIn && hintsMode === "all" && !co ? getSetupShot(sc, dl, m.config.outMode) : null;
    const st = stats[pl.id];
    const legDarts = st.legDarts + (act ? ui.visitDarts.length : 0);
    const isStarter = idx === m.legStarterIndex;
    const teamThrower = pl.memberIds && pl.memberIds.length
      ? getPlayer(pl.memberIds[(pl.memberCursor || 0) % pl.memberIds.length])
      : null;
    const pips = targetLegs <= 7 ? `
      <div class="leg-pips" style="--p-accent:${info.color};">
        ${Array.from({ length: targetLegs }, (_, i) => `<span class="leg-pip ${i < pl.legsWon ? "won" : ""}"></span>`).join("")}
      </div>` : "";

    const last3 = (m.visits || [])
      .filter(v => v.playerId === pl.id && v.setNumber === m.setNumber && v.legNumber === m.legNumber)
      .slice(-3);
    const recentStripHTML = last3.length ? `
      <div class="sb-recent-strip" title="Last 3 visits in this leg">
        ${last3.map(v => {
          const cls = v.isBust ? "bust" : v.points === 180 ? "max" : v.points >= 100 ? "ton" : "";
          return `<span class="sb-recent-pill ${cls}">${v.isBust ? "BUST" : v.points}</span>`;
        }).join("")}
      </div>` : "";

    return `
      <div class="sb-card ${act ? "active" : ""}" style="--p-accent:${info.color};" onclick="openLiveStatsSheet('${pl.id}')">
        <div class="sb-head">
          <div style="min-width:0;">
            <div class="sb-name">
              ${typeof renderAvatarDot === "function" ? renderAvatarDot(info, 22) : `<span class="dot" style="background:${info.color};"></span>`}
              <span>${esc(info.name)}</span>
              ${isStarter ? `<span class="starter-mark" title="Threw first"></span>` : ""}
              ${pl.breaks ? `<span class="brk-tag">B${pl.breaks}</span>` : ""}
            </div>
            ${teamThrower ? `<div class="text-xs muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${act ? "Throwing: " : "Next: "}<strong>${esc(teamThrower.name)}</strong></div>` : ""}
            ${pips}
          </div>
          <div class="leg-badges num">
            ${m.config.setsTarget > 1 ? `<span class="leg-badge" style="--p-accent:${info.color};"><span class="lbl">S</span>${pl.setsWon}</span>` : ""}
            <span class="leg-badge" style="--p-accent:${info.color};"><span class="lbl">L</span>${pl.legsWon}</span>
          </div>
        </div>
        <div class="sb-hero">
          <div class="sb-score num">${sc}</div>
          <div class="co-slot">
            ${co ? `<span class="co-pill num">${co.split(" ").join(" · ")}</span>` : setup ? `<span class="pill pill-sky num" title="Setup shot">${setup.darts.join(" ")} → ${setup.leave}</span>` : `<span class="last-pill num">Last: ${pl.lastVisit !== null ? pl.lastVisit : "—"}</span>`}
          </div>
          ${recentStripHTML}
        </div>
        <div class="sb-sub num">
          <span>Avg <strong>${st.avg3.toFixed(1)}</strong></span>
          <span>Leg <strong>${st.legAvg.toFixed(1)}</strong></span>
          ${m.config.setsTarget > 1 ? `<span>Set <strong>${st.setAvg.toFixed(1)}</strong></span>` : ""}
          <span><strong>${legDarts}</strong>d</span>
        </div>
      </div>
    `;
  };

  let sbHTML = "";
  if (m.players.length <= 2) {
    sbHTML = `<div class="${m.players.length === 1 ? "sb-1col" : "sb-2col"}">${m.players.map((pl, idx) => renderCard(pl, idx)).join("")}</div>`;
  } else {
    const actIdx = m.currentTurnIndex;
    const n = m.players.length;
    const next1 = (actIdx + 1) % n;
    const next2 = (actIdx + 2) % n;
    const hiddenCount = Math.max(0, n - 3);
    const renderMini = (idx) => {
      const pl = m.players[idx];
      const info = getPlayer(pl.id);
      const st = stats[pl.id];
      return `
        <div class="sb-mini" style="--p-accent:${info.color};" onclick="openLiveStatsSheet('${pl.id}')">
          <div class="row-between">
            <div class="sb-name" style="font-size:11.5px;"><span class="dot" style="background:${info.color};"></span><span>${esc(info.name)}</span>${idx === m.legStarterIndex ? `<span class="starter-mark" title="Threw first"></span>` : ""}</div>
            <span class="leg-badge num" style="--p-accent:${info.color};height:19px;min-width:24px;font-size:11px;"><span class="lbl">L</span>${pl.legsWon}</span>
          </div>
          <div class="row-between mt-1 num">
            <span class="sb-mini-score">${pl.score}</span>
            <span class="text-xs muted">${st.avg3.toFixed(1)}</span>
          </div>
        </div>
      `;
    };
    sbHTML = `
      <div class="sb-3p">
        ${renderCard(m.players[actIdx], actIdx)}
        <div class="sb-stack">
          ${renderMini(next1)}
          ${renderMini(next2)}
        </div>
      </div>
      ${hiddenCount > 0 ? `<div class="sb-more-bar" onclick="openRosterSheet()"><span>+${hiddenCount} waiting in rotation</span><span class="pill">Tap to view all</span></div>` : ""}
    `;
  }

  const body = document.getElementById("shell-body");
  const kbPreview = ui.kbBuf ? `<div class="kb-pill num">${uiIcon("keyboard", 13)} ${ui.dbdMult === 3 ? "T" : ui.dbdMult === 2 ? "D" : "S"}${esc(ui.kbBuf)} · Enter</div>` : "";
  body.innerHTML = `
    ${kbPreview}
    <div class="match-layout">
      <div class="sb-zone ${isBoard ? "compact-for-board" : ""}">${sbHTML}</div>
      <div class="match-input-col">
        <div class="mode-seg">
          <button class="mode-seg-btn ${ui.inputMode === "keypad" ? "active" : ""}" onclick="setMatchInputMode('keypad')">Keypad</button>
          <button class="mode-seg-btn ${ui.inputMode === "dbd" ? "active" : ""}" onclick="setMatchInputMode('dbd')">Dart</button>
          <button class="mode-seg-btn ${ui.inputMode === "board" ? "active" : ""}" onclick="setMatchInputMode('board')">Board</button>
        </div>
        <div class="thumb-zone" id="thumb-zone"></div>
      </div>
    </div>
  `;

  const tz = document.getElementById("thumb-zone");
  if (typeof isOnlineOpponentTurn === "function" && isOnlineOpponentTurn(m)) {
    const opp = getPlayer(m.players[m.currentTurnIndex].id);
    tz.innerHTML = `
      <div class="card" style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:8px; margin:0;">
        <span class="pill pill-am">ONLINE · ROOM ${esc(m.meta.onlineRoom)}</span>
        <div class="fw-black" style="font-size:20px; color:${opp.color};">Waiting for ${esc(opp.name)}…</div>
        <div class="text-xs muted">Scoreboard updates live when they submit their visit.</div>
      </div>
    `;
  } else if (ui.inputMode === "keypad") renderKeypadZone(tz, m, live);
  else if (ui.inputMode === "dbd") renderDBDZone(tz);
  else renderBoardZone(tz, m, live);
}

function setMatchInputMode(mode) {
  // Keypad enters a whole visit, so it would discard darts already thrown
  if (mode === "keypad" && ui.visitDarts.length) {
    toast("Finish or undo this visit first", "am");
    return;
  }
  ui.inputMode = mode;
  ui.dbdMult = 1;
  ui.keypadBuf = "";
  broadcastTVState();
  render();
}

function visitStripHTML() {
  const sum = ui.visitDarts.reduce((s, d) => s + (d.scoredPts ?? d.points ?? 0), 0);
  return `
    <div class="visit-strip num">
      ${[0, 1, 2].map(i => {
        const d = ui.visitDarts[i];
        const isCurr = i === ui.visitDarts.length;
        return `<div class="v-slot ${d ? "filled" : isCurr ? "curr" : ""}">${d ? esc(d.label) : "D" + (i + 1)}</div>`;
      }).join("")}
      <div class="v-total">${sum}</div>
    </div>
  `;
}

function renderKeypadZone(tz, m, live) {
  const typed = parseInt(ui.keypadBuf || "0", 10);
  const rem = live.score - (isNaN(typed) ? 0 : typed);
  const remText = ui.keypadBuf
    ? (rem < 0 || (rem === 1 && m.config.outMode !== "straight") || (rem === 0 && !isCheckoutPossible(live.score, m.config.outMode)) ? "BUST" : rem === 0 ? "CHECKOUT" : `Rem: ${rem}`)
    : (live.startedIn ? "Visit Score" : `Need ${m.config.inMode.toUpperCase()} IN`);

  const quick = [26, 41, 45, 60, 81, 85, 100, 121, 140, 180];
  tz.innerHTML = `
    <div class="kp-chips">
      ${quick.map(v => `<button class="kp-chip num" onclick="submitKeypadVal(${v})">${v}</button>`).join("")}
    </div>
    <div class="kp-readout num">
      <span class="text-xs muted fw-bold" style="color:${remText === "BUST" ? "var(--crimson-text)" : remText === "CHECKOUT" ? "var(--emerald-text)" : "var(--text-2)"};">${remText}</span>
      <span class="kp-val">${ui.keypadBuf || "0"}</span>
    </div>
    <div class="kp-grid num">
      ${["1","2","3","4","5","6","7","8","9"].map(k => `<button class="kp-btn" onclick="kpTap('${k}')">${k}</button>`).join("")}
      <button class="kp-btn kp-clr" onclick="kpTap('CLR')">CLR</button>
      <button class="kp-btn" onclick="kpTap('0')">0</button>
      <button class="kp-btn kp-ok" onclick="kpTap('OK')">OK</button>
    </div>
  `;
}

function renderDBDZone(tz) {
  const mult = ui.dbdMult;
  const pre = mult === 1 ? "S" : mult === 2 ? "D" : "T";
  const pendingConfirm = ui.visitDarts.length >= 3;
  const sum = ui.visitDarts.reduce((s, d) => s + (d.scoredPts ?? d.points ?? 0), 0);
  tz.innerHTML = `
    ${visitStripHTML()}
    ${pendingConfirm ? `
      <div class="grid-2 mb-2">
        <button class="btn btn-primary" style="padding:14px;" onclick="confirmPendingVisit()">✓ Confirm Visit (${sum})</button>
        <button class="btn btn-danger" style="padding:14px;" onclick="undoOneDart()">${uiIcon("undo", 14)} Undo Dart 3</button>
      </div>
    ` : `
      <div class="sdt-seg">
        <button class="sdt-btn ${mult === 1 ? "active-s" : ""}" onclick="ui.dbdMult=1; render();">Single</button>
        <button class="sdt-btn ${mult === 2 ? "active-d" : ""}" onclick="ui.dbdMult=2; render();">Double</button>
        <button class="sdt-btn ${mult === 3 ? "active-t" : ""}" onclick="ui.dbdMult=3; render();">Treble</button>
      </div>
      <div class="dbd-grid num">
        ${Array.from({ length: 20 }, (_, i) => i + 1).map(n => `<button class="dbd-btn" onclick="recordDart({label:'${pre}${n}',base:${n},mult:${mult},points:${n * mult}},'dbd')">${pre === "S" ? n : pre + n}</button>`).join("")}
      </div>
      <div class="dbd-actions">
        <button style="color:var(--crimson-text);" onclick="recordDart({label:'MISS',base:0,mult:0,points:0},'dbd')">MISS</button>
        <button onclick="recordDart({label:'25',base:25,mult:1,points:25},'dbd')">25</button>
        <button style="color:var(--amber-text);" onclick="recordDart({label:'BULL',base:25,mult:2,points:50},'dbd')">BULL</button>
        <button onclick="undoOneDart()">${uiIcon("undo", 13)} Undo</button>
      </div>
    `}
  `;
}

function renderBoardZone(tz, m, live) {
  const actInfo = getPlayer(m.players[m.currentTurnIndex].id);
  const hintsMode = ui.settings?.coachHints || "all";
  const co = live.startedIn && hintsMode !== "off" ? getCheckout(live.score, live.dartsLeft, m.config.outMode, actInfo) : null;
  const hl = co ? parseTargetHighlight(co) : null;
  const pins = ui.visitDarts.filter(d => typeof d.x === "number" && typeof d.y === "number");
  const pendingConfirm = ui.visitDarts.length >= 3;
  const sum = ui.visitDarts.reduce((s, d) => s + (d.scoredPts ?? d.points ?? 0), 0);

  tz.innerHTML = `
    ${visitStripHTML()}
    ${pendingConfirm ? `
      <div class="grid-2 mb-1">
        <button class="btn btn-sm btn-primary" onclick="confirmPendingVisit()">✓ Confirm Visit (${sum})</button>
        <button class="btn btn-sm btn-danger" onclick="undoOneDart()">${uiIcon("undo", 13)} Undo Dart 3</button>
      </div>
    ` : ""}
    <div class="board-wrap" id="live-board-box"></div>
    ${!pendingConfirm ? `
      <div class="dbd-actions" style="grid-template-columns:1fr 1fr 1fr;">
        <button style="color:var(--crimson-text);" onclick="recordDart({label:'MISS',base:0,mult:0,points:0},'board')">MISS</button>
        <button onclick="undoOneDart()">${uiIcon("undo", 13)} Undo</button>
        <button style="background:var(--emerald-bg);border-color:var(--emerald-bd);color:var(--emerald-text);" onclick="submitCurrentVisitManual()">Submit</button>
      </div>
    ` : ""}
  `;

  requestAnimationFrame(() => {
    mountInteractiveBoard(document.getElementById("live-board-box"), {
      id: "live-board-cv",
      pins,
      highlightTarget: hl,
      onThrow: (hit) => recordDart(hit, "board")
    });
  });
}

function openRosterSheet() {
  const m = getActiveMatch();
  if (!m) return;
  const stats = computeMatchStats(m);
  openSheet(`
    <div class="sheet-title"><span>Player Rotation</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    ${m.players.map((pl, idx) => {
      const info = getPlayer(pl.id);
      const act = idx === m.currentTurnIndex;
      return `
        <div class="order-item" style="border-color:${act ? info.color : "var(--border)"};">
          <div class="row">
            <span class="pill num">${idx + 1}</span>
            <span class="dot" style="background:${info.color};"></span>
            <div>
              <div class="fw-bold">${esc(info.name)} ${act ? `<span class="pill pill-em">THROWING</span>` : ""} ${idx === m.legStarterIndex ? `<span class="starter-mark" title="Threw first"></span>` : ""}</div>
              <div class="text-xs muted num">3DA ${stats[pl.id].avg3.toFixed(1)} · ${pl.legsWon}L ${m.config.setsTarget > 1 ? pl.setsWon + "S" : ""}</div>
            </div>
          </div>
          <span class="fw-black num" style="font-size:20px;">${pl.score}</span>
        </div>
      `;
    }).join("")}
  `);
}

function openExitMatchSheet() {
  openSheet(`
    <div class="sheet-title"><span>Exit Match</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="muted text-sm mb-2">Save this match to resume anytime later, or permanently abandon it.</div>
    <button class="btn btn-primary btn-block mb-2" onclick="closeSheet(); cancelBotThrow(); if(typeof stopOnlineMatchListener==='function') stopOnlineMatchListener(); ui.activeMatchId=null; ui.visitDarts=[]; ui.keypadBuf=''; ui.kbBuf=''; broadcastTVState(); render();">Save &amp; Exit to Menu</button>
    <button class="btn btn-danger btn-block" onclick="closeSheet(); confirmAbandonActiveMatch();">Abandon &amp; Delete Match</button>
  `);
}

function confirmAbandonActiveMatch() {
  const m = getActiveMatch();
  if (!m) return;
  openConfirm({
    title: "Abandon Match?",
    message: "This match and all recorded darts will be permanently deleted.",
    confirmText: "Delete Match",
    danger: true,
    onConfirm: () => {
      cancelBotThrow();
      if (typeof stopOnlineMatchListener === "function") stopOnlineMatchListener();
      state.savedMatches = state.savedMatches.filter(x => x.id !== m.id);
      if (!Array.isArray(state.deletedLiveMatchIds)) state.deletedLiveMatchIds = [];
      state.deletedLiveMatchIds.push(m.id);
      ui.activeMatchId = null;
      ui.visitDarts = [];
      ui.keypadBuf = "";
      ui.kbBuf = "";
      saveState();
      broadcastTVState();
      render();
    }
  });
}

function openMatchOptionsSheet() {
  const m = getActiveMatch();
  if (!m) return;
  openSheet(`
    <div class="sheet-title"><span>Match Options</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="toggle-row">
      <div><div class="fw-bold text-sm">Finish / Missed Doubles Prompt</div><div class="text-xs muted">Keypad mode</div></div>
      <div class="switch ${m.config.coPrompt ? "on" : ""}" onclick="getActiveMatch().config.coPrompt=!getActiveMatch().config.coPrompt; saveState(); openMatchOptionsSheet();"></div>
    </div>
    <div class="toggle-row">
      <div><div class="fw-bold text-sm">Alternate Starter Each Leg</div><div class="text-xs muted">Tracks breaks of throw</div></div>
      <div class="switch ${m.config.alternateThrow ? "on" : ""}" onclick="getActiveMatch().config.alternateThrow=!getActiveMatch().config.alternateThrow; saveState(); openMatchOptionsSheet();"></div>
    </div>
    <div class="divider"></div>
    ${!(typeof isBarKioskLocked === "function" && isBarKioskLocked()) ? `<button class="btn btn-sm btn-ghost btn-block mb-2" onclick="closeSheet(); openAppSettingsSheet();">${uiIcon("settings", 14)} App Settings &amp; Theme</button>` : ""}
    <button class="btn btn-sm btn-block mb-2" onclick="closeSheet(); openTVSheet();">${uiIcon("tv", 14)} TV Display</button>
    ${typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches ? `<button class="btn btn-sm btn-ghost btn-block mb-2" onclick="closeSheet(); openKeyboardShortcutsSheet();">${uiIcon("keyboard", 14)} Keyboard Shortcuts (?)</button>` : ""}
    <button class="btn btn-sm btn-primary btn-block" onclick="closeSheet();">Done</button>
  `);
}
