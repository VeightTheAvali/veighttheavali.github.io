"use strict";

/* ============================================================================
   KILLER / CUTTHROAT SETUP & LIVE BOARD VIEW
   ============================================================================ */

const killerSetupDraft = {
  selectedIds: [],
  startingLives: 3
};

function toggleKillerPlayer(id) {
  const idx = killerSetupDraft.selectedIds.indexOf(id);
  if (idx >= 0) killerSetupDraft.selectedIds.splice(idx, 1);
  else if (killerSetupDraft.selectedIds.length < 8) killerSetupDraft.selectedIds.push(id);
  else showToast("Max 8 players in Killer.");
  render();
}

function renderKillerSetupView() {
  const members = getClubMembersList();
  // Auto-select first 3 if empty
  if (killerSetupDraft.selectedIds.length === 0 && members.length >= 2) {
    killerSetupDraft.selectedIds = members.slice(0, Math.min(4, members.length)).map(m => m.id);
  }

  document.getElementById("shell-body").innerHTML = `
    <div class="row-between" style="margin-bottom:10px;">
      <button class="btn btn-xs btn-ghost" onclick="setPlaySubView('hub')">← Back</button>
      <strong class="display" style="font-size:16px;">Killer / Cutthroat Setup</strong>
      <button class="btn btn-xs" onclick="openAddGuestSheet()">+ Guest</button>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="field" style="margin-bottom:12px;">
        <label>Select Players (${killerSetupDraft.selectedIds.length} / 8 — pick 3 to 8)</label>
        <div class="chip-row">
          ${members.map(m => {
            const sel = killerSetupDraft.selectedIds.includes(m.id);
            return `<button class="chip ${sel ? "active" : ""}" onclick="toggleKillerPlayer('${esc(m.id)}')">${sel ? "✓ " : ""}${esc(m.displayName)}</button>`;
          }).join("")}
        </div>
      </div>

      <div class="field">
        <label>Starting Lives</label>
        <div class="chip-row">
          ${[3, 5].map(n => `
            <button class="chip ${killerSetupDraft.startingLives === n ? "active" : ""}" onclick="killerSetupDraft.startingLives=${n}; render();">${n} Lives ${"♥".repeat(n)}</button>
          `).join("")}
        </div>
      </div>
    </div>

    <button class="btn btn-primary btn-lg btn-block" onclick="launchKillerMatch()">
      Shuffle Order &amp; Start Killer
    </button>
  `;
}

function launchKillerMatch() {
  if (killerSetupDraft.selectedIds.length < 2) {
    showToast("Select at least 2 players (3+ recommended).");
    return;
  }
  const players = killerSetupDraft.selectedIds
    .map(id => ({ id, name: getMemberName(id) }))
    .sort(() => Math.random() - 0.5);

  appState.activeKiller = {
    id: genId("kil"),
    players,
    startingLives: killerSetupDraft.startingLives || 3,
    actions: [],
    startedAt: Date.now()
  };
  appState.ui.playSubView = "hub";
  saveLocalState();
  render();
}

function dispatchKillerAction(type) {
  const k = appState.activeKiller;
  if (!k) return;
  k.actions.push({ type, at: Date.now() });
  haptic(12);
  saveLocalState();
  render();
}

function undoKillerAction() {
  const k = appState.activeKiller;
  if (!k || k.actions.length === 0) return;
  k.actions.pop();
  haptic(8);
  saveLocalState();
  render();
}

function finishKillerMatch() {
  const k = appState.activeKiller;
  if (!k) return;
  const st = computeKillerState(k.players, k.startingLives, k.actions);
  if (st.winner) {
    recordCompletedMatch({
      id: k.id,
      mode: "killer",
      playerIds: k.players.map(p => p.id),
      winnerId: st.winner.id,
      score: {},
      details: {
        startingLives: k.startingLives,
        eliminationOrder: st.eliminationOrder,
        players: st.players
      }
    });
    showToast(`🏆 ${st.winner.name} won Killer!`);
  }
  appState.activeKiller = null;
  saveLocalState();
  switchTab("feed");
}

function renderKillerBoard() {
  const k = appState.activeKiller;
  if (!k) return;
  const st = computeKillerState(k.players, k.startingLives, k.actions);
  const activePlayer = st.players[st.activeIdx];

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <button class="btn btn-xs btn-ghost" onclick="openConfirm('Exit Killer?', 'Discard this Killer session?', 'Discard', () => { appState.activeKiller=null; saveLocalState(); render(); }, true)">✕ Exit</button>
      <strong class="display" style="font-size:15px;">Killer · ${st.aliveCount} Alive</strong>
      <button class="btn btn-xs" ${st.actionCount === 0 ? "disabled" : ""} onclick="undoKillerAction()">↶ Undo</button>
    </div>
  `;

  document.getElementById("shell-body").innerHTML = `
    <div class="snk-shell">
      ${st.finished && st.winner ? `
        <div class="card card-accent" style="text-align:center; padding:18px;">
          <div class="pill pill-amber" style="margin-bottom:6px;">LAST PLAYER STANDING</div>
          <h2 class="display" style="margin:0 0 6px;">🏆 ${esc(st.winner.name)}</h2>
          <div class="subtle" style="margin-bottom:14px;">${st.winner.pots} pots · Best streak ${st.winner.bestStreak}</div>
          <button class="btn btn-primary btn-lg btn-block" onclick="finishKillerMatch()">Save to Club Feed</button>
        </div>
      ` : ""}

      <div class="col" style="overflow-y:auto; flex:1;">
        ${st.players.map((p, i) => {
          const isAct = !st.finished && i === st.activeIdx;
          const hearts = p.eliminated
            ? `<span class="pill pill-crimson">OUT</span>`
            : `<span class="hearts" style="color:var(--crimson);">${"♥".repeat(p.lives)}</span>`;
          return `
            <div class="killer-player-card ${isAct ? "active" : ""} ${p.eliminated ? "eliminated" : ""}">
              <div>
                <div style="font-weight:700; font-size:14.5px;">${isAct ? "▸ " : ""}${esc(p.name)}</div>
                <div class="subtle mono">${p.pots} pots${p.streak >= 2 ? ` · 🔥${p.streak}` : ""}</div>
              </div>
              <div>${hearts}</div>
            </div>
          `;
        }).join("")}
      </div>

      ${!st.finished && activePlayer ? `
        <div class="snk-pad-wrap">
          <div class="subtle" style="text-align:center;">At the table: <strong style="color:var(--text);">${esc(activePlayer.name)}</strong></div>
          <div class="grid-3">
            <button class="btn btn-danger btn-lg" onclick="dispatchKillerAction('MISS')">Miss (-1 ♥)</button>
            <button class="btn btn-primary btn-lg" onclick="dispatchKillerAction('POT')">Pot ✓</button>
            <button class="btn btn-amber btn-lg" onclick="dispatchKillerAction('BONUS_POT')">+1 ♥ Bonus</button>
          </div>
        </div>
      ` : ""}
    </div>
  `;
}
