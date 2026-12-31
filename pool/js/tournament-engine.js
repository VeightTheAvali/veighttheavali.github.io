"use strict";

/* ============================================================================
   MINI TOURNAMENT GENERATOR (KNOCKOUT & ROUND-ROBIN)
   ============================================================================ */

const tourneyDraft = {
  name: "Friday Pub Cup",
  mode: "8ball",
  format: "knockout", // "knockout" | "round_robin"
  raceTo: 1,
  playerIds: []
};

function toggleTourneyPlayer(id) {
  const idx = tourneyDraft.playerIds.indexOf(id);
  if (idx >= 0) tourneyDraft.playerIds.splice(idx, 1);
  else if (tourneyDraft.playerIds.length < 8) tourneyDraft.playerIds.push(id);
  render();
}

function createClubTournament() {
  if (tourneyDraft.playerIds.length < 3) {
    showToast("Pick at least 3 players for a tournament.");
    return;
  }
  const club = getActiveClub();
  const shuffled = tourneyDraft.playerIds.slice().sort(() => Math.random() - 0.5);
  const fixtures = [];

  if (tourneyDraft.format === "round_robin") {
    let idx = 1;
    for (let i = 0; i < shuffled.length; i++) {
      for (let j = i + 1; j < shuffled.length; j++) {
        fixtures.push({
          id: genId("fix"),
          round: 1,
          label: `Match ${idx++}`,
          pA: shuffled[i],
          pB: shuffled[j],
          winnerId: null
        });
      }
    }
  } else {
    // Knockout bracket (pad to next power of 2: 4 or 8)
    const size = shuffled.length <= 4 ? 4 : 8;
    const slots = shuffled.slice();
    while (slots.length < size) slots.push(null); // BYE
    const totalRounds = Math.log2(size);
    let r1Count = size / 2;
    for (let i = 0; i < r1Count; i++) {
      const pA = slots[i * 2];
      const pB = slots[i * 2 + 1];
      const byeWinner = (pA && !pB) ? pA : (!pA && pB) ? pB : null;
      fixtures.push({
        id: `r1_m${i}`,
        round: 1,
        slotIndex: i,
        label: totalRounds === 2 ? `Semi ${i + 1}` : `QF ${i + 1}`,
        pA,
        pB,
        winnerId: byeWinner
      });
    }
    for (let r = 2; r <= totalRounds; r++) {
      const count = size / Math.pow(2, r);
      for (let i = 0; i < count; i++) {
        fixtures.push({
          id: `r${r}_m${i}`,
          round: r,
          slotIndex: i,
          label: r === totalRounds ? "Final" : `Semi ${i + 1}`,
          pA: null,
          pB: null,
          winnerId: null
        });
      }
    }
    propagateKnockoutByes(fixtures);
  }

  const tourney = {
    id: genId("trn"),
    name: (tourneyDraft.name || "Pub Cup").trim(),
    mode: tourneyDraft.mode,
    format: tourneyDraft.format,
    raceTo: tourneyDraft.raceTo || 1,
    playerIds: shuffled,
    fixtures,
    status: "in_progress",
    championId: null,
    createdAt: Date.now()
  };

  club.tournaments.unshift(tourney);
  appState.ui.activeTourneyId = tourney.id;
  appState.ui.playSubView = "tourney_view";
  saveLocalState();
  render();
}

function propagateKnockoutByes(fixtures) {
  const maxRound = Math.max(...fixtures.map(f => f.round));
  for (let r = 1; r < maxRound; r++) {
    const cur = fixtures.filter(f => f.round === r);
    for (const f of cur) {
      if (!f.winnerId) continue;
      const nextIdx = Math.floor(f.slotIndex / 2);
      const nextMatch = fixtures.find(x => x.round === r + 1 && x.slotIndex === nextIdx);
      if (nextMatch) {
        if (f.slotIndex % 2 === 0) nextMatch.pA = f.winnerId;
        else nextMatch.pB = f.winnerId;
      }
    }
  }
}

function recordTourneyFixtureWinner(tourneyId, fixtureId, winnerId) {
  const club = getActiveClub();
  const t = (club.tournaments || []).find(x => x.id === tourneyId);
  if (!t) return;
  const f = t.fixtures.find(x => x.id === fixtureId);
  if (!f || !f.pA || !f.pB || f.winnerId) return;

  f.winnerId = winnerId;

  // Also record into Club Match Feed + Elo!
  const loserId = winnerId === f.pA ? f.pB : f.pA;
  recordCompletedMatch({
    mode: t.mode,
    playerIds: [f.pA, f.pB],
    winnerId,
    raceTo: t.raceTo || 1,
    score: { [winnerId]: t.raceTo || 1, [loserId]: 0 },
    details: {
      tournamentName: t.name,
      frames: [{ frameNumber: 1, winnerId, winType: "clean" }]
    }
  });

  if (t.format === "knockout") {
    propagateKnockoutByes(t.fixtures);
    const maxRound = Math.max(...t.fixtures.map(x => x.round));
    const finalMatch = t.fixtures.find(x => x.round === maxRound);
    if (finalMatch && finalMatch.winnerId) {
      t.status = "completed";
      t.championId = finalMatch.winnerId;
      showToast(`🏆 ${getMemberName(t.championId)} won ${t.name}!`);
    }
  } else {
    const allDone = t.fixtures.every(x => !!x.winnerId);
    if (allDone) {
      const wins = {};
      for (const pid of t.playerIds) wins[pid] = 0;
      for (const x of t.fixtures) wins[x.winnerId] = (wins[x.winnerId] || 0) + 1;
      const top = Object.entries(wins).sort((a, b) => b[1] - a[1])[0];
      t.status = "completed";
      t.championId = top ? top[0] : null;
      showToast(`🏆 ${getMemberName(t.championId)} won ${t.name}!`);
    }
  }

  saveLocalState();
  render();
}

function openTournamentById(id) {
  appState.ui.activeTourneyId = id;
  appState.ui.playSubView = "tourney_view";
  render();
}

function renderTournamentViews() {
  if (appState.ui.playSubView === "tourney_view") {
    const club = getActiveClub();
    const t = (club.tournaments || []).find(x => x.id === appState.ui.activeTourneyId);
    if (!t) {
      setPlaySubView("hub");
      return;
    }

    // Round-robin standings table
    let standingsHtml = "";
    if (t.format === "round_robin") {
      const table = t.playerIds.map(pid => {
        const w = t.fixtures.filter(f => f.winnerId === pid).length;
        const l = t.fixtures.filter(f => f.winnerId && f.winnerId !== pid && (f.pA === pid || f.pB === pid)).length;
        return { pid, w, l };
      }).sort((a, b) => b.w - a.w || a.l - b.l);

      standingsHtml = `
        <div class="section-label">Standings</div>
        <div class="card card-tight" style="margin-bottom:12px;">
          ${table.map((row, idx) => `
            <div class="row-between" style="padding:5px 0; ${idx > 0 ? "border-top:1px solid var(--border);" : ""}">
              <span><strong>${idx + 1}.</strong> ${esc(getMemberName(row.pid))}</span>
              <span class="mono">${row.w}W – ${row.l}L</span>
            </div>
          `).join("")}
        </div>
      `;
    }

    document.getElementById("shell-body").innerHTML = `
      <div class="row-between" style="margin-bottom:10px;">
        <button class="btn btn-xs btn-ghost" onclick="setPlaySubView('hub')">← Back</button>
        <strong class="display" style="font-size:16px;">${esc(t.name)}</strong>
        <span class="pill pill-accent">${formatModeLabel(t.mode)}</span>
      </div>

      ${t.championId ? `
        <div class="card card-accent" style="text-align:center; margin-bottom:12px;">
          <div class="pill pill-amber" style="margin-bottom:4px;">TOURNAMENT CHAMPION</div>
          <h2 class="display" style="margin:0;">🏆 ${esc(getMemberName(t.championId))}</h2>
        </div>
      ` : ""}

      ${standingsHtml}

      <div class="section-label">${t.format === "round_robin" ? "Matches" : "Bracket"}</div>
      <div class="col">
        ${t.fixtures.map(f => {
          const canTap = !f.winnerId && f.pA && f.pB;
          return `
            <div class="bracket-match">
              <div class="row-between" style="padding:5px 11px; background:var(--surface-2); font-size:11px; color:var(--text-3); font-weight:700;">
                <span>${esc(f.label)}</span>
                <span>${f.winnerId ? "Finished" : canTap ? "Tap winner to record" : "Waiting..."}</span>
              </div>
              <div class="bracket-slot ${f.winnerId && f.winnerId === f.pA ? "winner" : ""}"
                   style="${canTap ? "cursor:pointer;" : ""}"
                   onclick="${canTap ? `recordTourneyFixtureWinner('${esc(t.id)}','${esc(f.id)}','${esc(f.pA)}')` : ""}">
                <span>${f.pA ? esc(getMemberName(f.pA)) : `<span class="subtle">TBD / BYE</span>`}</span>
                ${f.winnerId === f.pA ? "<span>✓</span>" : canTap ? `<span class="pill">Win</span>` : ""}
              </div>
              <div class="bracket-slot ${f.winnerId && f.winnerId === f.pB ? "winner" : ""}"
                   style="${canTap ? "cursor:pointer;" : ""}"
                   onclick="${canTap ? `recordTourneyFixtureWinner('${esc(t.id)}','${esc(f.id)}','${esc(f.pB)}')` : ""}">
                <span>${f.pB ? esc(getMemberName(f.pB)) : `<span class="subtle">TBD / BYE</span>`}</span>
                ${f.winnerId === f.pB ? "<span>✓</span>" : canTap ? `<span class="pill">Win</span>` : ""}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
    return;
  }

  // Tournament setup view
  const members = getClubMembersList();
  if (tourneyDraft.playerIds.length === 0 && members.length >= 3) {
    tourneyDraft.playerIds = members.slice(0, Math.min(4, members.length)).map(m => m.id);
  }

  document.getElementById("shell-body").innerHTML = `
    <div class="row-between" style="margin-bottom:10px;">
      <button class="btn btn-xs btn-ghost" onclick="setPlaySubView('hub')">← Back</button>
      <strong class="display" style="font-size:16px;">New Mini Tournament</strong>
      <button class="btn btn-xs" onclick="openAddGuestSheet()">+ Guest</button>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="field" style="margin-bottom:10px;">
        <label>Tournament Name</label>
        <input class="input" value="${esc(tourneyDraft.name)}" oninput="tourneyDraft.name=this.value" maxlength="32">
      </div>

      <div class="grid-2" style="margin-bottom:10px;">
        <div class="field">
          <label>Game Mode</label>
          <select class="select" onchange="tourneyDraft.mode=this.value">
            <option value="8ball" ${tourneyDraft.mode === "8ball" ? "selected" : ""}>8-Ball Pool</option>
            <option value="9ball" ${tourneyDraft.mode === "9ball" ? "selected" : ""}>9-Ball Pool</option>
            <option value="snooker" ${tourneyDraft.mode === "snooker" ? "selected" : ""}>Snooker</option>
          </select>
        </div>
        <div class="field">
          <label>Format</label>
          <select class="select" onchange="tourneyDraft.format=this.value">
            <option value="knockout" ${tourneyDraft.format === "knockout" ? "selected" : ""}>Knockout Bracket</option>
            <option value="round_robin" ${tourneyDraft.format === "round_robin" ? "selected" : ""}>Round-Robin League</option>
          </select>
        </div>
      </div>

      <div class="field">
        <label>Players (${tourneyDraft.playerIds.length} selected — 3 to 8)</label>
        <div class="chip-row">
          ${members.map(m => {
            const sel = tourneyDraft.playerIds.includes(m.id);
            return `<button class="chip ${sel ? "active" : ""}" onclick="toggleTourneyPlayer('${esc(m.id)}')">${sel ? "✓ " : ""}${esc(m.displayName)}</button>`;
          }).join("")}
        </div>
      </div>
    </div>

    <button class="btn btn-primary btn-lg btn-block" onclick="createClubTournament()">
      Generate Bracket &amp; Start
    </button>
  `;
}
