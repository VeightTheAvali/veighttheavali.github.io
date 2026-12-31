"use strict";

/* ============================================================================
   SNOOKER SETUP, LIVE THUMB-ZONE SCOREBOARD & SPECTATOR VIEW
   ============================================================================ */

const snookerSetupDraft = {
  playerA: "",
  playerB: "",
  startingReds: 15,
  raceTo: 1
};

function renderSnookerSetupView() {
  const members = getClubMembersList();
  if (!snookerSetupDraft.playerA && members[0]) snookerSetupDraft.playerA = members[0].id;
  if (!snookerSetupDraft.playerB && members[1]) snookerSetupDraft.playerB = members[1].id;

  document.getElementById("shell-body").innerHTML = `
    <div class="row-between" style="margin-bottom:10px;">
      <button class="btn btn-xs btn-ghost" onclick="setPlaySubView('hub')">← Back</button>
      <strong class="display" style="font-size:16px;">New Snooker Match</strong>
      <button class="btn btn-xs" onclick="openAddGuestSheet()">+ Guest</button>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="grid-2" style="margin-bottom:12px;">
        <div class="field">
          <label>Player 1 (Breaks First)</label>
          <select class="select" onchange="snookerSetupDraft.playerA=this.value">
            ${members.map(m => `<option value="${esc(m.id)}" ${snookerSetupDraft.playerA === m.id ? "selected" : ""}>${esc(m.displayName)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Player 2</label>
          <select class="select" onchange="snookerSetupDraft.playerB=this.value">
            ${members.map(m => `<option value="${esc(m.id)}" ${snookerSetupDraft.playerB === m.id ? "selected" : ""}>${esc(m.displayName)}</option>`).join("")}
          </select>
        </div>
      </div>

      <div class="field" style="margin-bottom:12px;">
        <label>Table Format (Reds)</label>
        <div class="grid-3">
          ${[
            { n: 15, lbl: "15-Red", sub: "Full" },
            { n: 10, lbl: "10-Red", sub: "Medium" },
            { n: 6,  lbl: "6-Red",  sub: "Quick Pub" }
          ].map(opt => `
            <button class="btn ${snookerSetupDraft.startingReds === opt.n ? "btn-primary" : ""}" style="flex-direction:column; gap:1px; padding:10px 6px;" onclick="snookerSetupDraft.startingReds=${opt.n}; render();">
              <span>${opt.lbl}</span>
              <span style="font-size:10.5px; opacity:0.8;">${opt.sub}</span>
            </button>
          `).join("")}
        </div>
      </div>

      <div class="field">
        <label>Race to Frames</label>
        <div class="chip-row">
          ${[1, 2, 3, 5, 7].map(n => `
            <button class="chip ${snookerSetupDraft.raceTo === n ? "active" : ""}" onclick="snookerSetupDraft.raceTo=${n}; render();">Race to ${n}</button>
          `).join("")}
        </div>
      </div>
    </div>

    <button class="btn btn-primary btn-lg btn-block" onclick="launchSnookerMatch()">
      Start Live Snooker Scoreboard
    </button>
  `;
}

function launchSnookerMatch() {
  const pA = snookerSetupDraft.playerA;
  const pB = snookerSetupDraft.playerB;
  if (!pA || !pB || pA === pB) {
    showToast("Please pick two different players.");
    return;
  }
  const match = {
    id: genId("snk"),
    playerIds: [pA, pB],
    playerNames: [getMemberName(pA), getMemberName(pB)],
    startingReds: snookerSetupDraft.startingReds || 15,
    raceTo: snookerSetupDraft.raceTo || 1,
    framesWon: { [pA]: 0, [pB]: 0 },
    frames: [],
    currentFrameStarterIdx: 0,
    currentFrameActions: [],
    startedAt: Date.now()
  };
  appState.activeSnooker = match;
  appState.ui.playSubView = "hub";
  saveLocalState();
  pushLiveSnookerDraft(match);
  render();
}

function dispatchSnookerAction(action) {
  const m = appState.activeSnooker;
  if (!m) return;
  m.currentFrameActions.push({ ...action, at: Date.now() });
  haptic(12);
  saveLocalState();
  pushLiveSnookerDraft(m);

  const fState = computeSnookerFrameState(m.startingReds, m.currentFrameStarterIdx, m.currentFrameActions);
  render();

  if (fState.phase === "FRAME_OVER" && fState.winnerIdx !== null) {
    handleSnookerFrameEnded(fState);
  }
}

function undoSnookerAction() {
  const m = appState.activeSnooker;
  if (!m || m.currentFrameActions.length === 0) return;
  m.currentFrameActions.pop();
  haptic(8);
  saveLocalState();
  pushLiveSnookerDraft(m);
  render();
}

function handleSnookerFrameEnded(fState) {
  const m = appState.activeSnooker;
  if (!m) return;
  const wIdx = fState.winnerIdx;
  const wId = m.playerIds[wIdx];
  const wName = m.playerNames[wIdx];

  openSheet("Frame Complete", `
    <div class="card card-accent" style="margin-bottom:14px; text-align:center;">
      <div class="pill pill-accent" style="margin-bottom:6px;">Frame ${m.frames.length + 1} Winner</div>
      <h2 class="display" style="margin:0 0 6px; font-size:22px;">${esc(wName)}</h2>
      <div class="mono" style="font-size:24px; font-weight:800;">${fState.scores[0]} – ${fState.scores[1]}</div>
      <div class="subtle" style="margin-top:4px;">
        High Breaks: ${fState.highBreaks[0]} / ${fState.highBreaks[1]} · Ended by ${esc(fState.endedBy || "clearance")}
      </div>
    </div>
    <div class="grid-2">
      <button class="btn btn-ghost" onclick="closeSheet(); undoSnookerAction();">Undo Last Action</button>
      <button class="btn btn-primary" onclick="closeSheet(); commitSnookerFrame();">Confirm Frame →</button>
    </div>
  `);
}

function commitSnookerFrame() {
  const m = appState.activeSnooker;
  if (!m) return;
  const fState = computeSnookerFrameState(m.startingReds, m.currentFrameStarterIdx, m.currentFrameActions);
  if (fState.winnerIdx === null) return;

  const [pA, pB] = m.playerIds;
  const wIdx = fState.winnerIdx;
  const wId = m.playerIds[wIdx];

  m.frames.push({
    frameNumber: m.frames.length + 1,
    winnerId: wId,
    points: { [pA]: fState.scores[0], [pB]: fState.scores[1] },
    highBreaks: { [pA]: fState.highBreaks[0], [pB]: fState.highBreaks[1] },
    breaks: { [pA]: fState.breaks[0], [pB]: fState.breaks[1] },
    foulsConceded: { [pA]: fState.foulsConceded[0], [pB]: fState.foulsConceded[1] },
    snookerComebackWinnerId: fState.neededSnookersEver[wIdx] ? wId : null,
    endedBy: fState.endedBy
  });

  m.framesWon[wId] = (m.framesWon[wId] || 0) + 1;

  // Check if match is won
  if (m.framesWon[wId] >= m.raceTo) {
    const saved = recordCompletedMatch({
      id: m.id,
      mode: "snooker",
      playerIds: [pA, pB],
      winnerId: wId,
      raceTo: m.raceTo,
      score: { [pA]: m.framesWon[pA], [pB]: m.framesWon[pB] },
      playedAt: Date.now(),
      details: {
        startingReds: m.startingReds,
        frames: m.frames
      }
    });
    const dW = saved.eloDelta?.[wId];
    showToast(`${getMemberName(wId)} wins Snooker ${m.framesWon[pA]}–${m.framesWon[pB]}${typeof dW === "number" ? ` (${dW >= 0 ? "+" : ""}${dW} Elo)` : ""}!`);
    appState.activeSnooker = null;
    saveLocalState();
    switchTab("feed");
    return;
  }

  // Otherwise start next frame with alternating breaker
  m.currentFrameStarterIdx = m.currentFrameStarterIdx === 0 ? 1 : 0;
  m.currentFrameActions = [];
  saveLocalState();
  pushLiveSnookerDraft(m);
  render();
}

/* Foul Modal */
const foulModalDraft = {
  points: 4,
  redsPotted: 0,
  freeBall: false,
  forceReplay: false
};

function openSnookerFoulModal() {
  foulModalDraft.points = 4;
  foulModalDraft.redsPotted = 0;
  foulModalDraft.freeBall = false;
  foulModalDraft.forceReplay = false;
  renderSnookerFoulSheet();
}

function renderSnookerFoulSheet() {
  const m = appState.activeSnooker;
  if (!m) return;
  const fState = computeSnookerFrameState(m.startingReds, m.currentFrameStarterIdx, m.currentFrameActions);
  const foulingName = m.playerNames[fState.activePlayer];
  const oppName = m.playerNames[fState.activePlayer === 0 ? 1 : 0];

  openSheet(`Foul by ${esc(foulingName)}`, `
    <p class="subtle" style="margin:0 0 10px;">Points go directly to <strong>${esc(oppName)}</strong> and current break resets to 0.</p>

    <div class="field" style="margin-bottom:12px;">
      <label>Foul Penalty Points</label>
      <div class="grid-2" style="grid-template-columns:repeat(4,1fr);">
        ${[4, 5, 6, 7].map(pts => `
          <button class="btn ${foulModalDraft.points === pts ? "btn-primary" : ""}" style="font-size:18px; font-family:var(--font-mono);" onclick="foulModalDraft.points=${pts}; renderSnookerFoulSheet();">
            +${pts}
          </button>
        `).join("")}
      </div>
    </div>

    ${fState.redsRemaining > 0 ? `
      <div class="field" style="margin-bottom:12px;">
        <label>Reds Potted on Foul (Removed from table)</label>
        <div class="chip-row">
          ${[0, 1, 2, 3].filter(n => n <= fState.redsRemaining).map(n => `
            <button class="chip ${foulModalDraft.redsPotted === n ? "active" : ""}" onclick="foulModalDraft.redsPotted=${n}; renderSnookerFoulSheet();">${n === 0 ? "None" : `${n} Red${n > 1 ? "s" : ""}`}</button>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="col" style="margin-bottom:14px;">
      <label class="card card-tight row-between" style="cursor:pointer;">
        <div>
          <strong style="font-size:13.5px;">Free Ball</strong>
          <div class="subtle">${esc(oppName)} may nominate any color as the ball-on</div>
        </div>
        <input type="checkbox" ${foulModalDraft.freeBall ? "checked" : ""} onchange="foulModalDraft.freeBall=this.checked; if(this.checked) foulModalDraft.forceReplay=false; renderSnookerFoulSheet();">
      </label>

      <label class="card card-tight row-between" style="cursor:pointer;">
        <div>
          <strong style="font-size:13.5px;">Force Replay (Miss)</strong>
          <div class="subtle">Keep ${esc(foulingName)} at the table</div>
        </div>
        <input type="checkbox" ${foulModalDraft.forceReplay ? "checked" : ""} onchange="foulModalDraft.forceReplay=this.checked; if(this.checked) foulModalDraft.freeBall=false; renderSnookerFoulSheet();">
      </label>
    </div>

    <button class="btn btn-danger btn-lg btn-block" onclick="submitSnookerFoul()">
      Award +${foulModalDraft.points} to ${esc(oppName)} ${foulModalDraft.forceReplay ? "(Keep Turn)" : "& Switch Turn"}
    </button>
  `);
}

function submitSnookerFoul() {
  closeSheet();
  dispatchSnookerAction({
    type: "FOUL",
    points: foulModalDraft.points,
    redsPotted: foulModalDraft.redsPotted,
    freeBall: foulModalDraft.freeBall,
    forceReplay: foulModalDraft.forceReplay
  });
}

function openMultiRedModal() {
  const m = appState.activeSnooker;
  if (!m) return;
  const fState = computeSnookerFrameState(m.startingReds, m.currentFrameStarterIdx, m.currentFrameActions);
  if (fState.phase !== "ON_RED" || fState.redsRemaining < 2) {
    showToast("Multi-Red is only available when ON RED with 2+ reds left.");
    return;
  }
  openSheet("Multi-Red Legal Pot", `
    <p class="subtle" style="margin:0 0 12px;">Potted multiple reds on one legal shot? Select how many reds went down:</p>
    <div class="grid-3">
      ${[2, 3, 4].filter(n => n <= fState.redsRemaining).map(n => `
        <button class="btn btn-primary btn-lg" onclick="closeSheet(); dispatchSnookerAction({type:'MULTI_RED', count:${n}});">
          +${n} Reds
        </button>
      `).join("")}
    </div>
  `);
}

function confirmConcedeSnookerFrame() {
  const m = appState.activeSnooker;
  if (!m) return;
  const fState = computeSnookerFrameState(m.startingReds, m.currentFrameStarterIdx, m.currentFrameActions);
  const trailingIdx = fState.scores[0] <= fState.scores[1] ? 0 : 1;
  openSheet("Concede Frame", `
    <p class="muted" style="margin:0 0 12px;">Who is conceding Frame ${m.frames.length + 1}?</p>
    <div class="col">
      <button class="btn btn-danger btn-block" onclick="closeSheet(); dispatchSnookerAction({type:'CONCEDE', concededBy:${trailingIdx}});">
        ${esc(m.playerNames[trailingIdx])} Concedes (Award to ${esc(m.playerNames[trailingIdx === 0 ? 1 : 0])})
      </button>
      <button class="btn btn-ghost btn-block" onclick="closeSheet(); dispatchSnookerAction({type:'CONCEDE', concededBy:${trailingIdx === 0 ? 1 : 0}});">
        ${esc(m.playerNames[trailingIdx === 0 ? 1 : 0])} Concedes (Award to ${esc(m.playerNames[trailingIdx])})
      </button>
    </div>
  `);
}

function confirmExitSnookerMatch() {
  openConfirm(
    "Exit Snooker Match?",
    "Your current match will be discarded without saving to the leaderboard.",
    "Discard Match",
    () => {
      appState.activeSnooker = null;
      saveLocalState();
      render();
    },
    true
  );
}

function openShareLiveSnookerSheet() {
  const m = appState.activeSnooker;
  if (!m) return;
  const url = `${window.location.origin}${window.location.pathname}?live=${encodeURIComponent(m.id)}`;
  const qrUrl = renderQrDataUrl(url);
  openSheet("Live Spectator Link", `
    <div style="text-align:center;">
      ${getActiveClub().isLocal ? `<p class="pill pill-amber" style="margin-bottom:10px;">Sign in &amp; use a Cloud Club for real-time cross-phone spectating.</p>` : ""}
      ${qrUrl ? `<div class="qr-box" style="margin-bottom:12px;"><img src="${qrUrl}" alt="Live match QR"></div>` : ""}
      <div class="subtle" style="word-break:break-all; margin-bottom:12px;">${esc(url)}</div>
      <button class="btn btn-primary btn-block" onclick="copyText('${esc(url)}', 'Spectator link copied!')">Copy Live Link</button>
    </div>
  `);
}

/* Main Live Scoreboard Renderer (works for both Active Scorer & Read-Only Spectator!) */
function renderSnookerScoreboard(isSpectator = false) {
  const src = isSpectator ? appState.spectatingMatch : appState.activeSnooker;
  if (!src) return;

  const pIds = src.playerIds || [];
  const pNames = src.playerNames || [getMemberName(pIds[0]), getMemberName(pIds[1])];
  const framesWon = isSpectator ? (src.score || {}) : (src.framesWon || {});
  const startingReds = isSpectator ? (src.liveState?.startingReds || 15) : (src.startingReds || 15);
  const starterIdx = isSpectator ? (src.liveState?.startingPlayerIdx || 0) : (src.currentFrameStarterIdx || 0);
  const actions = isSpectator ? (src.liveState?.actions || []) : (src.currentFrameActions || []);
  const frameNum = isSpectator ? (src.liveState?.currentFrameNumber || 1) : (src.frames.length + 1);
  const raceTo = src.raceTo || 1;

  const fState = computeSnookerFrameState(startingReds, starterIdx, actions);

  const phaseText =
    fState.phase === "RESPOTTED_BLACK" ? "⚡ RE-SPOTTED BLACK (Sudden Death)" :
    fState.freeBallActive ? "★ FREE BALL — Nominate any color" :
    fState.phase === "ON_RED" ? `ON RED (${fState.redsRemaining} left)` :
    fState.phase === "ON_COLOR" ? "ON COLOR (Pick 2–7)" :
    fState.phase === "CLEARANCE" ? `CLEARANCE — On ${CLEARANCE_ORDER[fState.clearanceIndex] || "BLACK"}` :
    "FRAME OVER";

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <div class="row" style="gap:8px;">
        ${isSpectator
          ? `<button class="btn btn-xs btn-ghost" onclick="stopSpectatingMatch(); render();">← Leave</button>
             <span class="pill pill-crimson"><span class="live-dot"></span> LIVE SPECTATOR</span>`
          : `<button class="btn btn-xs btn-ghost" onclick="confirmExitSnookerMatch()">✕ Exit</button>
             <strong class="display" style="font-size:14.5px;">Snooker · Frame ${frameNum}</strong>`}
      </div>
      <div class="row" style="gap:6px;">
        <span class="pill">Race to ${raceTo}</span>
        ${!isSpectator ? `<button class="btn btn-xs" onclick="openShareLiveSnookerSheet()">Share Live</button>` : ""}
      </div>
    </div>
  `;

  const breakMiniBalls = fState.currentBreakBalls.slice(-14).map(bid => {
    const b = SNOOKER_BALLS.find(x => x.id === bid);
    return b ? `<span class="mini-ball ${b.css}">${b.value}</span>` : "";
  }).join("");

  document.getElementById("shell-body").innerHTML = `
    <div class="snk-shell">
      <div class="snk-players">
        ${[0, 1].map(idx => {
          const isAct = fState.activePlayer === idx && fState.phase !== "FRAME_OVER";
          return `
            <div class="snk-pcard ${isAct ? "active" : ""}">
              <div class="snk-pname">
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${isAct ? "▸ " : ""}${esc(pNames[idx])}</span>
                <span class="snk-pframes">${framesWon[pIds[idx]] || 0}</span>
              </div>
              <div class="snk-pscore">${fState.scores[idx]}</div>
              <div class="snk-pmeta">
                <span>HB ${fState.highBreaks[idx]}</span>
                <span>Fouls ${fState.foulsConceded[idx]}</span>
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <div class="snk-math">
        <div>
          <div class="snk-math-val">${fState.pointsRemaining}</div>
          <div class="snk-math-lbl">Remaining</div>
        </div>
        <div>
          <div class="snk-math-val">${fState.leadDiff}</div>
          <div class="snk-math-lbl">Difference</div>
        </div>
        <div>
          <div class="snk-math-val">${fState.redsRemaining}</div>
          <div class="snk-math-lbl">Reds Left</div>
        </div>
      </div>

      ${fState.snookersRequired ? `
        <div class="snookers-banner">
          Snookers Required — Needs ${fState.snookerPointsNeeded} foul pt${fState.snookerPointsNeeded > 1 ? "s" : ""} (${fState.snookersCount} snooker${fState.snookersCount > 1 ? "s" : ""})
        </div>
      ` : ""}

      <div class="snk-break-strip">
        <div class="row" style="gap:6px; flex-shrink:0;">
          <span class="subtle">Break</span>
          <strong class="mono" style="font-size:17px; color:var(--accent);">${fState.currentBreak}</strong>
        </div>
        <div class="snk-break-balls">${breakMiniBalls || `<span class="subtle">Tap a ball to score</span>`}</div>
      </div>

      ${isSpectator ? `
        <div class="card card-tight" style="text-align:center; margin-top:auto;">
          <div class="pill pill-accent" style="margin-bottom:4px;">${esc(phaseText)}</div>
          <div class="subtle">Auto-updating live from the table via Cloud Firestore</div>
        </div>
      ` : `
        <div class="snk-pad-wrap">
          <div class="snk-phase-bar">
            <span style="color:var(--accent);">${esc(phaseText)}</span>
            ${fState.phase === "ON_RED" && fState.redsRemaining >= 2
              ? `<button class="btn btn-xs" onclick="openMultiRedModal()">+Multi-Red</button>`
              : `<span></span>`}
          </div>

          <div class="snk-ball-grid">
            ${SNOOKER_BALLS.map(b => `
              <button
                class="snk-ball-btn ${b.css}"
                ${!fState.legalBalls[b.id] ? "disabled" : ""}
                onclick="dispatchSnookerAction({type:'POT', ball:'${b.id}'})"
                aria-label="Pot ${b.name} (${b.value})">
                <span>${b.value}</span>
                <span class="ball-lbl">${b.name}</span>
              </button>
            `).join("")}
            <button
              class="btn"
              style="width:68px; height:68px; border-radius:50%; flex-direction:column; gap:1px; font-size:12px;"
              ${fState.actionCount === 0 ? "disabled" : ""}
              onclick="undoSnookerAction()"
              aria-label="Undo last action">
              <span style="font-size:18px; line-height:1;">↶</span>
              <span>Undo</span>
            </button>
          </div>

          <div class="snk-controls">
            <button class="btn btn-danger" style="padding:12px 8px;" onclick="openSnookerFoulModal()">
              Foul
            </button>
            <button class="btn btn-ghost" style="padding:12px 8px;" onclick="confirmConcedeSnookerFrame()">
              Concede
            </button>
            <button class="btn btn-primary" style="padding:12px 8px;" onclick="dispatchSnookerAction({type:'END_TURN'})">
              No Foul →
            </button>
          </div>
        </div>
      `}
    </div>
  `;
}
