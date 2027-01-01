"use strict";

/* ============================================================================
   PUB PARTY GAMES: SHANGHAI, KILLER & HALVE-IT
   ============================================================================ */

const HALVE_IT_ROUNDS = [
  { id: "15",     label: "15s",        desc: "Hit any 15 (S/D/T)",         type: "num", num: 15 },
  { id: "16",     label: "16s",        desc: "Hit any 16 (S/D/T)",         type: "num", num: 16 },
  { id: "double", label: "Any Double", desc: "Hit any Double (D1–D20/Bull)", type: "double" },
  { id: "17",     label: "17s",        desc: "Hit any 17 (S/D/T)",         type: "num", num: 17 },
  { id: "18",     label: "18s",        desc: "Hit any 18 (S/D/T)",         type: "num", num: 18 },
  { id: "treble", label: "Any Treble", desc: "Hit any Treble (T1–T20)",    type: "treble" },
  { id: "19",     label: "19s",        desc: "Hit any 19 (S/D/T)",         type: "num", num: 19 },
  { id: "20",     label: "20s",        desc: "Hit any 20 (S/D/T)",         type: "num", num: 20 },
  { id: "bull",   label: "Bull",       desc: "Hit Outer Bull (25) or Bull (50)", type: "bull" }
];

function persistPartyGame() {
  state.savedPartyGame = ui.partyActive && !ui.partyActive.winnerId ? ui.partyActive : null;
  saveState();
}

function resumeSavedPartyGame() {
  if (!state.savedPartyGame) return;
  ui.partyActive = state.savedPartyGame;
  render();
}

function deleteSavedPartyGame() {
  state.savedPartyGame = null;
  ui.partyActive = null;
  saveState();
  render();
}

function handlePartyBoardHit(hit) {
  const g = ui.partyActive;
  if (!g || g.winnerId || !hit) return;
  if (g.type === "shanghai") {
    recordShanghaiDart(hit.base === g.round ? hit.mult : 0);
  } else if (g.type === "killer") {
    const idx = g.players.findIndex(p => !p.eliminated && p.number === hit.base);
    if (idx < 0 || !hit.mult) {
      recordKillerDart(-1);
    } else {
      g.mult = hit.mult;
      recordKillerDart(idx);
    }
  } else if (g.type === "halveit") {
    const r = HALVE_IT_ROUNDS[Math.min(g.round - 1, HALVE_IT_ROUNDS.length - 1)];
    let ok = false;
    if (r.type === "num") ok = hit.base === r.num && hit.mult > 0;
    else if (r.type === "double") ok = hit.mult === 2;
    else if (r.type === "treble") ok = hit.mult === 3;
    else if (r.type === "bull") ok = hit.base === 25 && hit.mult > 0;
    recordHalveItDart(ok ? hit.points : 0, ok ? hit.label : "MISS");
  }
}

function startPartyGame(gameType, playerIds, opts = {}) {
  const pids = (playerIds || []).filter(id => state.players.some(p => p.id === id));
  if (gameType === "killer" && pids.length < 3) {
    toast("Killer needs at least 3 players", "am");
    return;
  }
  if (pids.length < 2) {
    toast("Pick at least 2 players", "am");
    return;
  }

  let players;
  if (gameType === "killer") {
    const nums = Array.from({ length: 20 }, (_, i) => i + 1);
    for (let i = nums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    players = pids.slice(0, 8).map((id, idx) => ({
      id,
      number: nums[idx],
      lives: 0,
      isKiller: false,
      eliminated: false
    }));
  } else {
    players = pids.slice(0, 8).map(id => ({
      id,
      score: gameType === "halveit" ? 40 : 0,
      lastDelta: null
    }));
  }

  ui.partyActive = {
    type: gameType, // "shanghai" | "killer" | "halveit"
    players,
    turnIdx: 0,
    round: 1,
    maxRounds: gameType === "shanghai" ? (opts.maxRounds || 20) : gameType === "halveit" ? HALVE_IT_ROUNDS.length : 999,
    visitDarts: [],
    mult: 1,
    inputMode: "buttons",
    undoStack: [],
    winnerId: null,
    winReason: ""
  };
  persistPartyGame();
  haptic("tap");
  render();
}

function pushPartyUndo() {
  const g = ui.partyActive;
  if (!g) return;
  g.undoStack.push(JSON.stringify({
    players: g.players,
    turnIdx: g.turnIdx,
    round: g.round,
    visitDarts: g.visitDarts,
    winnerId: g.winnerId,
    winReason: g.winReason
  }));
  if (g.undoStack.length > 60) g.undoStack.shift();
}

function undoPartyDart() {
  const g = ui.partyActive;
  if (!g || !g.undoStack.length) { toast("Nothing to undo", "am"); return; }
  const snap = JSON.parse(g.undoStack.pop());
  Object.assign(g, snap);
  persistPartyGame();
  haptic("tap");
  render();
}

function exitPartyGame() {
  openSheet(`
    <div class="sheet-title"><span>Exit Party Game</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="muted text-sm mb-2">Save this game to resume later, or end and delete it.</div>
    <button class="btn btn-primary btn-block mb-2" onclick="closeSheet(); persistPartyGame(); ui.partyActive=null; render();">Save &amp; Exit to Menu</button>
    <button class="btn btn-danger btn-block" onclick="closeSheet(); deleteSavedPartyGame();">Abandon &amp; Delete</button>
  `);
}

function finishPartyGame(winnerId, reason = "") {
  const g = ui.partyActive;
  if (!g) return;
  g.winnerId = winnerId;
  g.winReason = reason;
  state.savedPartyGame = null;
  saveState();
  haptic("checkout");
  const w = getPlayer(winnerId);
  const titleMap = { shanghai: "Shanghai", killer: "Killer", halveit: "Halve-It" };
  const sorted = g.type === "killer"
    ? [...g.players].sort((a, b) => Number(a.eliminated) - Number(b.eliminated) || b.lives - a.lives)
    : [...g.players].sort((a, b) => b.score - a.score);

  openSheet(`
    <div class="sheet-title"><span>🎉 ${titleMap[g.type]} Complete</span><button class="icon-btn" onclick="closeSheet(); ui.partyActive=null; render();">${uiIcon("close", 15)}</button></div>
    <div class="card" style="text-align:center; border-color:${w.color};">
      <div class="text-xs muted" style="letter-spacing:0.08em;font-weight:800;">WINNER</div>
      <div style="font-size:26px;font-weight:900;font-family:var(--font-display);color:${w.color};margin:4px 0;">🏆 ${esc(w.name)}</div>
      ${reason ? `<div class="pill pill-am mt-1">${esc(reason)}</div>` : ""}
    </div>
    <div class="card">
      <div class="card-title"><span>Final Standings</span></div>
      ${sorted.map((pl, i) => {
        const info = getPlayer(pl.id);
        return `
          <div class="order-item">
            <div class="row">
              <span class="pill num">#${i + 1}</span>
              ${typeof renderAvatarDot === "function" ? renderAvatarDot(info, 22) : `<span class="dot" style="background:${info.color};"></span>`}
              <span class="fw-bold">${esc(info.name)}</span>
            </div>
            <span class="fw-black num">${g.type === "killer" ? (pl.eliminated ? "💀 Out" : `❤️ ${pl.lives}`) : pl.score + " pts"}</span>
          </div>
        `;
      }).join("")}
    </div>
    <div class="grid-2">
      <button class="btn btn-primary" onclick="closeSheet(); startPartyGame('${g.type}', ui.partyActive.players.map(x=>x.id), { maxRounds: ui.partyActive.maxRounds });">Play Again</button>
      <button class="btn btn-ghost" onclick="closeSheet(); ui.partyActive=null; render();">Done</button>
    </div>
  `);
}

function advancePartyTurn() {
  const g = ui.partyActive;
  if (!g) return;
  g.visitDarts = [];
  g.mult = 1;

  if (g.type === "killer") {
    const alive = g.players.filter(p => !p.eliminated);
    if (alive.length <= 1) {
      if (alive[0]) finishPartyGame(alive[0].id, "Last survivor standing!");
      return;
    }
    let next = (g.turnIdx + 1) % g.players.length;
    let guard = 0;
    while (g.players[next].eliminated && guard++ < g.players.length) {
      next = (next + 1) % g.players.length;
    }
    if (next <= g.turnIdx) g.round += 1;
    g.turnIdx = next;
    return;
  }

  // Shanghai & Halve-It
  const nextTurn = g.turnIdx + 1;
  if (nextTurn >= g.players.length) {
    g.turnIdx = 0;
    g.round += 1;
    if (g.round > g.maxRounds) {
      const top = [...g.players].sort((a, b) => b.score - a.score)[0];
      finishPartyGame(top.id, `Highest score (${top.score} pts)`);
      return;
    }
  } else {
    g.turnIdx = nextTurn;
  }
}

/* --- SHANGHAI THROW --- */
function recordShanghaiDart(mult) {
  const g = ui.partyActive;
  if (!g || g.type !== "shanghai" || g.winnerId) return;
  pushPartyUndo();
  const pl = g.players[g.turnIdx];
  const pts = mult > 0 ? g.round * mult : 0;
  const lbl = mult === 3 ? `T${g.round}` : mult === 2 ? `D${g.round}` : mult === 1 ? `S${g.round}` : "MISS";
  pl.score += pts;
  g.visitDarts.push({ mult, pts, lbl });
  haptic(mult === 3 ? "high" : "tap");

  if (g.visitDarts.length >= 3) {
    const mults = new Set(g.visitDarts.map(d => d.mult));
    if (mults.has(1) && mults.has(2) && mults.has(3)) {
      pl.lastDelta = g.visitDarts.reduce((s, d) => s + d.pts, 0);
      render();
      finishPartyGame(pl.id, `SHANGHAI on ${g.round}s! (S + D + T)`);
      return;
    }
    pl.lastDelta = g.visitDarts.reduce((s, d) => s + d.pts, 0);
    advancePartyTurn();
  }
  persistPartyGame();
  render();
}

/* --- KILLER THROW --- */
function recordKillerDart(targetPlayerIdx) {
  const g = ui.partyActive;
  if (!g || g.type !== "killer" || g.winnerId) return;
  pushPartyUndo();
  const me = g.players[g.turnIdx];
  const mult = targetPlayerIdx === -1 ? 0 : (g.mult || 1);

  if (targetPlayerIdx === -1) {
    g.visitDarts.push({ lbl: "MISS" });
    haptic("tap");
  } else {
    const tgt = g.players[targetPlayerIdx];
    const pre = mult === 3 ? "T" : mult === 2 ? "D" : "S";
    g.visitDarts.push({ lbl: `${pre}${tgt.number}` });
    if (targetPlayerIdx === g.turnIdx) {
      if (me.lives < 3) {
        me.lives = Math.min(3, me.lives + mult);
        if (me.lives >= 3 && !me.isKiller) {
          me.isKiller = true;
          toast(`🔪 ${getPlayer(me.id).name} is now a KILLER!`, "am");
          haptic("high");
        } else {
          haptic("tap");
        }
      } else {
        // Hitting your own number while already a Killer costs a life!
        me.lives = Math.max(0, me.lives - mult);
        if (me.lives === 0) {
          me.eliminated = true;
          me.isKiller = false;
          toast(`💀 ${getPlayer(me.id).name} self-eliminated!`, "cr");
        } else {
          toast(`Self-hit! ${getPlayer(me.id).name} drops to ${me.lives} ❤️`, "cr");
        }
        haptic("bust");
      }
    } else if (me.isKiller && !tgt.eliminated) {
      tgt.lives = Math.max(0, tgt.lives - mult);
      if (tgt.lives === 0) {
        tgt.eliminated = true;
        tgt.isKiller = false;
        toast(`💀 ${getPlayer(tgt.id).name} eliminated!`, "cr");
        haptic("high");
      } else {
        haptic("tap");
      }
    } else {
      haptic("tap");
    }
  }

  g.mult = 1;
  const alive = g.players.filter(p => !p.eliminated);
  if (alive.length <= 1) {
    render();
    if (alive[0]) finishPartyGame(alive[0].id, "Last Killer standing!");
    return;
  }
  if (g.visitDarts.length >= 3 || me.eliminated) {
    advancePartyTurn();
  }
  persistPartyGame();
  render();
}

/* --- HALVE-IT THROW --- */
function recordHalveItDart(pts, lbl) {
  const g = ui.partyActive;
  if (!g || g.type !== "halveit" || g.winnerId) return;
  pushPartyUndo();
  const pl = g.players[g.turnIdx];
  const scored = Number(pts) || 0;
  g.visitDarts.push({ pts: scored, lbl: lbl || (scored ? String(scored) : "MISS") });
  if (scored > 0) {
    pl.score += scored;
    haptic("tap");
  }

  if (g.visitDarts.length >= 3) {
    const visitSum = g.visitDarts.reduce((s, d) => s + d.pts, 0);
    if (visitSum === 0) {
      const before = pl.score;
      pl.score = Math.floor(pl.score / 2);
      pl.lastDelta = pl.score - before;
      toast(`😱 HALVED! ${getPlayer(pl.id).name}: ${before} → ${pl.score}`, "cr");
      haptic("bust");
    } else {
      pl.lastDelta = visitSum;
    }
    advancePartyTurn();
  }
  persistPartyGame();
  render();
}

/* --- RENDERER --- */
function renderActivePartyGame() {
  const g = ui.partyActive;
  if (!g) return;
  const curPl = g.players[g.turnIdx];
  const curInfo = getPlayer(curPl.id);
  const titleMap = { shanghai: "Shanghai", killer: "Killer", halveit: "Halve-It" };
  const roundBadge = g.type === "killer"
    ? `Round ${g.round}`
    : `Round ${Math.min(g.round, g.maxRounds)}/${g.maxRounds}`;

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <button class="btn btn-xs btn-ghost" onclick="exitPartyGame()">← Exit</button>
      <span class="pill pill-am num">${titleMap[g.type]} · ${roundBadge}</span>
      <button class="icon-btn" onclick="undoPartyDart()" title="Undo">${uiIcon("undo", 15)}</button>
    </div>
  `;

  const stripHTML = `
    <div class="visit-strip num mb-2" style="grid-template-columns:repeat(3,1fr);">
      ${[0, 1, 2].map(i => {
        const d = g.visitDarts[i];
        return `<div class="v-slot ${i === g.visitDarts.length ? "curr" : ""} ${d ? "filled" : ""}">${d ? esc(d.lbl) : "D" + (i + 1)}</div>`;
      }).join("")}
    </div>
  `;

  let targetBanner = "";
  let controlsHTML = "";

  if (g.type === "shanghai") {
    targetBanner = `
      <div class="card" style="text-align:center; padding:12px; border-color:${curInfo.color};">
        <div class="text-xs muted">TARGET NUMBER · ${esc(curInfo.name).toUpperCase()}</div>
        <div class="fw-black num" style="font-size:44px; font-family:var(--font-display); color:${curInfo.color}; line-height:1.1;">${g.round}</div>
        <div class="text-xs muted">Hit S${g.round} + D${g.round} + T${g.round} in 1 visit for instant SHANGHAI!</div>
      </div>
    `;
    controlsHTML = `
      ${stripHTML}
      <div class="grid-3 mb-2">
        <button class="btn btn-primary" style="padding:18px 8px; font-size:16px;" onclick="recordShanghaiDart(1)">S${g.round} <span class="text-xs">(${g.round})</span></button>
        <button class="btn btn-amber" style="padding:18px 8px; font-size:16px;" onclick="recordShanghaiDart(2)">D${g.round} <span class="text-xs">(${g.round * 2})</span></button>
        <button class="btn" style="padding:18px 8px; font-size:16px; border-color:var(--violet-bd); color:var(--violet);" onclick="recordShanghaiDart(3)">T${g.round} <span class="text-xs">(${g.round * 3})</span></button>
      </div>
      <button class="btn btn-danger btn-block" style="padding:14px;" onclick="recordShanghaiDart(0)">MISS (0)</button>
    `;
  } else if (g.type === "killer") {
    targetBanner = `
      <div class="card" style="text-align:center; padding:10px; border-color:${curInfo.color};">
        <div class="fw-bold" style="color:${curInfo.color};">${esc(curInfo.name)} · #${curPl.number} ${curPl.isKiller ? `<span class="pill pill-am">🔪 KILLER</span>` : `<span class="pill">Build to 3 ❤️</span>`}</div>
        <div class="text-xs muted mt-1">${curPl.isKiller ? "Tap an opponent's number to take lives (avoid your own!)." : `Hit your own number (#${curPl.number}) to reach 3 lives and unlock Killer.`}</div>
      </div>
    `;
    controlsHTML = `
      ${stripHTML}
      <div class="seg mb-2">
        ${[1, 2, 3].map(m => `<button class="seg-btn ${g.mult === m ? "active-am" : ""}" onclick="ui.partyActive.mult=${m}; render();">${m === 1 ? "Single (1)" : m === 2 ? "Double (2)" : "Treble (3)"}</button>`).join("")}
      </div>
      <div class="grid-2 mb-2">
        ${g.players.map((pl, idx) => {
          const inf = getPlayer(pl.id);
          const isMe = idx === g.turnIdx;
          return `
            <button class="btn ${isMe ? "btn-primary" : ""}" style="justify-content:space-between; gap:6px; padding:12px 10px; ${pl.eliminated ? "opacity:0.35;" : ""}" ${pl.eliminated ? "disabled" : ""} onclick="recordKillerDart(${idx})">
              <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><strong>#${pl.number}</strong> ${esc(inf.name.slice(0, 10))}</span>
              <span class="num" style="flex-shrink:0;">${pl.eliminated ? "💀" : "❤️".repeat(pl.lives) || "0"}</span>
            </button>
          `;
        }).join("")}
      </div>
      <button class="btn btn-danger btn-block" onclick="recordKillerDart(-1)">MISS</button>
    `;
  } else {
    const r = HALVE_IT_ROUNDS[Math.min(g.round - 1, HALVE_IT_ROUNDS.length - 1)];
    targetBanner = `
      <div class="card" style="text-align:center; padding:12px; border-color:${curInfo.color};">
        <div class="text-xs muted">${esc(curInfo.name).toUpperCase()} · MISS ALL 3 = SCORE HALVED!</div>
        <div class="fw-black" style="font-size:32px; font-family:var(--font-display); color:var(--amber-text); line-height:1.15;">${esc(r.label)}</div>
        <div class="text-xs muted">${esc(r.desc)}</div>
      </div>
    `;
    let pad = "";
    if (r.type === "num") {
      pad = `
        <div class="grid-3 mb-2">
          <button class="btn btn-primary" style="padding:16px 8px;" onclick="recordHalveItDart(${r.num}, 'S${r.num}')">S${r.num} (${r.num})</button>
          <button class="btn btn-amber" style="padding:16px 8px;" onclick="recordHalveItDart(${r.num * 2}, 'D${r.num}')">D${r.num} (${r.num * 2})</button>
          <button class="btn" style="padding:16px 8px; border-color:var(--violet-bd); color:var(--violet);" onclick="recordHalveItDart(${r.num * 3}, 'T${r.num}')">T${r.num} (${r.num * 3})</button>
        </div>
      `;
    } else if (r.type === "bull") {
      pad = `
        <div class="grid-2 mb-2">
          <button class="btn btn-primary" style="padding:16px 8px;" onclick="recordHalveItDart(25, '25')">Outer Bull (25)</button>
          <button class="btn btn-amber" style="padding:16px 8px;" onclick="recordHalveItDart(50, 'BULL')">Inner Bull (50)</button>
        </div>
      `;
    } else {
      const mult = r.type === "double" ? 2 : 3;
      const pre = mult === 2 ? "D" : "T";
      const beds = [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
      pad = `
        <div style="display:grid; grid-template-columns:repeat(5, 1fr); gap:5px; margin-bottom:8px;">
          ${beds.map(n => `<button class="btn btn-xs" style="padding:9px 2px;" onclick="recordHalveItDart(${n * mult}, '${pre}${n}')">${pre}${n}</button>`).join("")}
          ${mult === 2 ? `<button class="btn btn-xs btn-amber" style="grid-column:span 5; padding:9px;" onclick="recordHalveItDart(50, 'BULL')">BULL (50)</button>` : ""}
        </div>
      `;
    }
    controlsHTML = `${stripHTML}${pad}<button class="btn btn-danger btn-block" onclick="recordHalveItDart(0, 'MISS')">MISS (0)</button>`;
  }

  const useBoard = g.inputMode === "board";
  const modeToggleHTML = `
    <div class="seg mb-2">
      <button class="seg-btn ${!useBoard ? "active-em" : ""}" onclick="ui.partyActive.inputMode='buttons'; render();">Buttons</button>
      <button class="seg-btn ${useBoard ? "active-em" : ""}" onclick="ui.partyActive.inputMode='board'; render();">Board</button>
    </div>
  `;

  if (useBoard) {
    controlsHTML = `
      ${stripHTML}
      <div class="board-wrap" id="party-board-box" style="height:clamp(180px, 46dvh, 440px); margin-bottom:8px;"></div>
      <div class="grid-2">
        <button class="btn btn-sm btn-danger" onclick="handlePartyBoardHit({label:'MISS',base:0,mult:0,points:0})">MISS (0)</button>
        <button class="btn btn-sm" onclick="undoPartyDart()">${uiIcon("undo", 13)} Undo</button>
      </div>
    `;
  }

  document.getElementById("shell-body").innerHTML = `
    <div style="flex:1 1 auto; min-height:0; width:100%; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:2px 2px 18px;">
      <div style="max-width:720px; margin:0 auto;">
        ${targetBanner}
        <div class="card-grid-2 mb-2">
          ${g.players.map((pl, idx) => {
            const inf = getPlayer(pl.id);
            const act = idx === g.turnIdx;
            return `
              <div class="order-item" style="border-left:4px solid ${inf.color}; ${act ? `border-color:${inf.color}; background:#141b27;` : ""} ${pl.eliminated ? "opacity:0.4;" : ""}">
                <div class="row" style="min-width:0;">
                  ${typeof renderAvatarDot === "function" ? renderAvatarDot(inf, 22) : `<span class="dot" style="background:${inf.color};"></span>`}
                  <div style="min-width:0;">
                    <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(inf.name)} ${g.type === "killer" ? `<span class="pill num" style="font-size:10px;">#${pl.number}</span>` : ""}</div>
                    <div class="text-xs muted num">${g.type === "killer" ? (pl.eliminated ? "Eliminated" : pl.isKiller ? "🔪 KILLER" : "Building lives") : (pl.lastDelta !== null ? `Last: ${pl.lastDelta >= 0 ? "+" : ""}${pl.lastDelta}` : "Ready")}</div>
                  </div>
                </div>
                <div class="fw-black num" style="font-size:20px; font-family:var(--font-display);">${g.type === "killer" ? (pl.eliminated ? "💀" : "❤️".repeat(pl.lives) || "0") : pl.score}</div>
              </div>
            `;
          }).join("")}
        </div>
        <div class="card">${modeToggleHTML}${controlsHTML}</div>
      </div>
    </div>
  `;

  if (useBoard && typeof mountInteractiveBoard === "function") {
    requestAnimationFrame(() => {
      mountInteractiveBoard(document.getElementById("party-board-box"), {
        id: "party-board-cv",
        pins: [],
        onThrow: (hit) => handlePartyBoardHit(hit)
      });
    });
  }
}
