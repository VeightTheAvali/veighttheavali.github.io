"use strict";

/* ============================================================================
   TAB 3: PLAY (+) HUB — Quick 8-Ball & 9-Ball Logger, Snooker, Killer & Tourneys
   ============================================================================ */

function setPlaySubView(view) {
  appState.ui.playSubView = view;
  render();
}

function startPoolDraft(mode) {
  const members = getClubMembersList();
  const pA = members[0]?.id || "";
  const pB = members[1]?.id || "";
  appState.ui.poolDraft = {
    mode, // "8ball" | "9ball"
    playerA: pA,
    playerB: pB,
    raceTo: 1,
    rules: getActiveClub().defaultRules?.pool || "wpa_8ball",
    frames: [],
    currentWinner: pA,
    currentBreaker: pA,
    currentWinType: "clean",
    loserBallsRemaining: null
  };
  appState.ui.playSubView = "pool_log";
  render();
}

function updatePoolDraft(patch) {
  if (!appState.ui.poolDraft) return;
  Object.assign(appState.ui.poolDraft, patch);
  render();
}

function addFrameToPoolDraft() {
  const d = appState.ui.poolDraft;
  if (!d) return;
  if (!d.playerA || !d.playerB || d.playerA === d.playerB) {
    showToast("Pick two different players.");
    return;
  }
  const winnerId = d.currentWinner || d.playerA;
  d.frames.push({
    frameNumber: d.frames.length + 1,
    winnerId,
    breakerId: d.currentBreaker || d.playerA,
    winType: d.currentWinType || "clean",
    loserBallsRemaining: d.loserBallsRemaining
  });

  // Alternate breaker automatically for next rack
  d.currentBreaker = d.currentBreaker === d.playerA ? d.playerB : d.playerA;
  d.currentWinType = "clean";
  d.loserBallsRemaining = null;
  haptic(15);

  const scoreA = d.frames.filter(f => f.winnerId === d.playerA).length;
  const scoreB = d.frames.filter(f => f.winnerId === d.playerB).length;
  if (scoreA >= d.raceTo || scoreB >= d.raceTo) {
    finalizePoolDraftMatch();
    return;
  }
  render();
}

function undoFrameFromPoolDraft() {
  const d = appState.ui.poolDraft;
  if (!d || d.frames.length === 0) return;
  d.frames.pop();
  render();
}

function finalizePoolDraftMatch() {
  const d = appState.ui.poolDraft;
  if (!d || d.frames.length === 0) return;
  const scoreA = d.frames.filter(f => f.winnerId === d.playerA).length;
  const scoreB = d.frames.filter(f => f.winnerId === d.playerB).length;
  const winnerId = scoreA >= scoreB ? d.playerA : d.playerB;

  const saved = recordCompletedMatch({
    mode: d.mode,
    playerIds: [d.playerA, d.playerB],
    winnerId,
    raceTo: d.raceTo,
    score: { [d.playerA]: scoreA, [d.playerB]: scoreB },
    details: {
      rules: d.rules,
      frames: d.frames
    }
  });

  const deltaW = saved.eloDelta?.[winnerId];
  const deltaTxt = typeof deltaW === "number" ? ` (${deltaW >= 0 ? "+" : ""}${deltaW} Elo)` : "";
  showToast(`${getMemberName(winnerId)} wins ${scoreA}–${scoreB}${deltaTxt}!`);
  appState.ui.poolDraft = null;
  appState.ui.playSubView = "hub";
  switchTab("feed");
}

function renderPlayTab() {
  const sub = appState.ui.playSubView || "hub";
  if (sub === "pool_log") return renderPoolLoggerView();
  if (sub === "snooker_setup") return renderSnookerSetupView();
  if (sub === "killer_setup") return renderKillerSetupView();
  if (sub === "tourney_setup" || sub === "tourney_view") return renderTournamentViews();

  const club = getActiveClub();
  const tourneys = club.tournaments || [];

  document.getElementById("shell-body").innerHTML = `
    <div class="section-label">Start a Match</div>
    <div class="mode-hero-grid">
      <button class="mode-tile" onclick="startPoolDraft('8ball')">
        <span class="mode-tile-icon ball-black">8</span>
        <span class="mode-tile-title">8-Ball Pool</span>
        <span class="mode-tile-desc">3-second rack logger, Race to N, Break &amp; Run, 8-ball fouls.</span>
      </button>

      <button class="mode-tile" onclick="startPoolDraft('9ball')">
        <span class="mode-tile-icon ball-yellow" style="color:#1c1917;">9</span>
        <span class="mode-tile-title">9-Ball Pool</span>
        <span class="mode-tile-desc">Quick frame log, Golden Breaks, early combos &amp; Elo.</span>
      </button>

      <button class="mode-tile" onclick="setPlaySubView('snooker_setup')">
        <span class="mode-tile-icon ball-red">1</span>
        <span class="mode-tile-title">Snooker Board</span>
        <span class="mode-tile-desc">Live shot-by-shot scorer, 15/10/6-Red, fouls, free ball &amp; undo.</span>
      </button>

      <button class="mode-tile" onclick="setPlaySubView('killer_setup')">
        <span class="mode-tile-icon" style="background:var(--amber-bg); color:var(--amber-text); border:1px solid var(--amber-bd);">♥</span>
        <span class="mode-tile-title">Killer / Cutthroat</span>
        <span class="mode-tile-desc">3–8 friends pub mode with lives, streaks &amp; eliminations.</span>
      </button>
    </div>

    <div class="section-label" style="margin-top:16px;">Game Night &amp; Club Tools</div>
    <div class="col">
      <div class="card card-tight row-between" style="cursor:pointer;" onclick="setPlaySubView('tourney_setup')">
        <div>
          <strong class="display" style="font-size:15px;">🏆 Mini Tournament Generator</strong>
          <div class="subtle">Knockout or Round-Robin bracket for 3–8 friends</div>
        </div>
        <span class="btn btn-xs btn-primary">Create</span>
      </div>

      ${tourneys.length > 0 ? tourneys.slice(0, 3).map(t => `
        <div class="card card-tight row-between" style="cursor:pointer;" onclick="openTournamentById('${esc(t.id)}')">
          <div>
            <strong>${esc(t.name)}</strong>
            <div class="subtle">${formatModeLabel(t.mode)} · ${t.format === "round_robin" ? "Round-Robin" : "Knockout"} · ${t.status === "completed" ? "Finished" : "In Progress"}</div>
          </div>
          <span class="pill ${t.status === "completed" ? "pill-good" : "pill-accent"}">Open →</span>
        </div>
      `).join("") : ""}
    </div>
  `;
}

function renderPoolLoggerView() {
  const d = appState.ui.poolDraft;
  if (!d) {
    setPlaySubView("hub");
    return;
  }
  const members = getClubMembersList();
  const is8 = d.mode === "8ball";
  const scoreA = d.frames.filter(f => f.winnerId === d.playerA).length;
  const scoreB = d.frames.filter(f => f.winnerId === d.playerB).length;
  const winTypes = is8
    ? [
        { id: "clean", label: "Clean Win" },
        { id: "break_and_run", label: "Break & Run" },
        { id: "eight_ball_foul", label: "Opp 8-Ball Foul" },
        { id: "scratch_on_8", label: "Opp Scratch on 8" }
      ]
    : [
        { id: "clean", label: "Clean Win" },
        { id: "break_and_run", label: "Break & Run" },
        { id: "golden_break", label: "Golden Break" },
        { id: "early_combo", label: "Early Combo" }
      ];

  const lockedPlayers = d.frames.length > 0;

  document.getElementById("shell-body").innerHTML = `
    <div class="row-between" style="margin-bottom:10px;">
      <button class="btn btn-xs btn-ghost" onclick="setPlaySubView('hub')">← Back</button>
      <strong class="display" style="font-size:16px;">${is8 ? "8-Ball" : "9-Ball"} Quick Logger</strong>
      <button class="btn btn-xs" onclick="openAddGuestSheet()">+ Guest</button>
    </div>

    <div class="card" style="margin-bottom:10px;">
      <div class="grid-2" style="margin-bottom:10px;">
        <div class="field">
          <label>Player A</label>
          <select class="select" ${lockedPlayers ? "disabled" : ""} onchange="updatePoolDraft({playerA:this.value, currentWinner:this.value, currentBreaker:this.value})">
            ${members.map(m => `<option value="${esc(m.id)}" ${d.playerA === m.id ? "selected" : ""}>${esc(m.displayName)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Player B</label>
          <select class="select" ${lockedPlayers ? "disabled" : ""} onchange="updatePoolDraft({playerB:this.value})">
            ${members.map(m => `<option value="${esc(m.id)}" ${d.playerB === m.id ? "selected" : ""}>${esc(m.displayName)}</option>`).join("")}
          </select>
        </div>
      </div>

      <div class="row-between">
        <div>
          <div class="subtle" style="margin-bottom:4px;">Race to Frames</div>
          <div class="chip-row">
            ${[1, 2, 3, 5, 7].map(n => `
              <button class="chip ${d.raceTo === n ? "active" : ""}" ${lockedPlayers ? "disabled" : ""} onclick="updatePoolDraft({raceTo:${n}})">${n}</button>
            `).join("")}
          </div>
        </div>
        ${is8 ? `
          <div style="text-align:right;">
            <div class="subtle" style="margin-bottom:4px;">Rules</div>
            <select class="select" style="width:auto; padding:5px 8px; font-size:12px;" onchange="updatePoolDraft({rules:this.value})">
              <option value="wpa_8ball" ${d.rules === "wpa_8ball" ? "selected" : ""}>WPA / Int'l</option>
              <option value="english_8ball" ${d.rules === "english_8ball" ? "selected" : ""}>English / Pub</option>
            </select>
          </div>
        ` : ""}
      </div>
    </div>

    ${d.raceTo > 1 ? `
      <div class="card card-accent card-tight" style="margin-bottom:10px;">
        <div class="match-score-line" style="margin:2px 0;">
          <div class="match-p-left">${esc(getMemberName(d.playerA))}</div>
          <div class="match-score-box">${scoreA} – ${scoreB}</div>
          <div class="match-p-right">${esc(getMemberName(d.playerB))}</div>
        </div>
        <div class="row-between subtle" style="margin-top:4px;">
          <span>Rack ${d.frames.length + 1} · Race to ${d.raceTo}</span>
          ${d.frames.length > 0 ? `<button class="btn btn-xs btn-ghost" onclick="undoFrameFromPoolDraft()">Undo Rack</button>` : ""}
        </div>
      </div>
    ` : ""}

    <div class="card" style="margin-bottom:12px;">
      <div class="field" style="margin-bottom:11px;">
        <label>Who Won Rack ${d.frames.length + 1}?</label>
        <div class="grid-2">
          <button class="btn ${d.currentWinner === d.playerA ? "btn-primary" : ""}" onclick="updatePoolDraft({currentWinner:'${esc(d.playerA)}'})">
            ${esc(getMemberName(d.playerA))}
          </button>
          <button class="btn ${d.currentWinner === d.playerB ? "btn-primary" : ""}" onclick="updatePoolDraft({currentWinner:'${esc(d.playerB)}'})">
            ${esc(getMemberName(d.playerB))}
          </button>
        </div>
      </div>

      <div class="field" style="margin-bottom:11px;">
        <label>Who Broke?</label>
        <div class="grid-2">
          <button class="btn btn-sm ${d.currentBreaker === d.playerA ? "btn-primary" : "btn-ghost"}" onclick="updatePoolDraft({currentBreaker:'${esc(d.playerA)}'})">
            ${esc(getMemberName(d.playerA))}
          </button>
          <button class="btn btn-sm ${d.currentBreaker === d.playerB ? "btn-primary" : "btn-ghost"}" onclick="updatePoolDraft({currentBreaker:'${esc(d.playerB)}'})">
            ${esc(getMemberName(d.playerB))}
          </button>
        </div>
      </div>

      <div class="field" style="margin-bottom:11px;">
        <label>Win Type</label>
        <div class="chip-row">
          ${winTypes.map(w => `
            <button class="chip ${d.currentWinType === w.id ? "active" : ""}" onclick="updatePoolDraft({currentWinType:'${w.id}'})">${esc(w.label)}</button>
          `).join("")}
        </div>
      </div>

      <div class="field">
        <label>Loser's Balls Remaining on Table (Optional)</label>
        <div class="chip-row">
          <button class="chip ${d.loserBallsRemaining === null ? "active" : ""}" onclick="updatePoolDraft({loserBallsRemaining:null})">Skip</button>
          ${(is8 ? [0, 1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6, 7, 8]).map(n => `
            <button class="chip ${d.loserBallsRemaining === n ? "active" : ""}" onclick="updatePoolDraft({loserBallsRemaining:${n}})">${n}</button>
          `).join("")}
        </div>
      </div>
    </div>

    <button class="btn btn-primary btn-lg btn-block" onclick="addFrameToPoolDraft()">
      ${d.raceTo === 1 ? "Save Match & Update Elo" : `Log Rack ${d.frames.length + 1}`}
    </button>
  `;
}
