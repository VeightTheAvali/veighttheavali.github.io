"use strict";

/* ============================================================================
   TAB 4: HEAD-TO-HEAD (H2H) RIVALRY TRACKER
   Pick any 2 friends for side-by-side dominance stats across 8-Ball, 9-Ball & Snooker.
   ============================================================================ */

function renderH2HTab() {
  const club = getActiveClub();
  const members = getClubMembersList(club);

  if (members.length < 2) {
    document.getElementById("shell-body").innerHTML = `
      <div class="card empty-state">
        <h3>Need at Least 2 Players</h3>
        <p class="subtle">Add another friend or guest to compare Head-to-Head rivalries.</p>
        <button class="btn btn-primary" style="margin-top:10px;" onclick="openAddGuestSheet()">+ Add Player</button>
      </div>
    `;
    return;
  }

  if (!appState.ui.h2hPlayerA || !club.members[appState.ui.h2hPlayerA]) {
    appState.ui.h2hPlayerA = members[0].id;
  }
  if (!appState.ui.h2hPlayerB || !club.members[appState.ui.h2hPlayerB] || appState.ui.h2hPlayerB === appState.ui.h2hPlayerA) {
    appState.ui.h2hPlayerB = members.find(m => m.id !== appState.ui.h2hPlayerA)?.id || members[1].id;
  }

  const idA = appState.ui.h2hPlayerA;
  const idB = appState.ui.h2hPlayerB;
  const memA = club.members[idA];
  const memB = club.members[idB];
  const pairId = getSortedPairId(idA, idB);
  const h = club.h2h?.[pairId] || null;

  const totalA = h?.total?.[idA] || 0;
  const totalB = h?.total?.[idB] || 0;
  const totalGames = totalA + totalB;
  const pctA = totalGames > 0 ? Math.round((totalA / totalGames) * 100) : 50;
  const pctB = 100 - pctA;

  const pairMatches = (club.matches || [])
    .filter(m => m.status === "completed" && m.mode !== "killer" &&
      (m.playerIds || []).includes(idA) && (m.playerIds || []).includes(idB))
    .slice()
    .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0));

  const streakHolder = h?.currentStreak?.holderId ? getMemberName(h.currentStreak.holderId, club) : null;
  const streakCount = h?.currentStreak?.count || 0;

  document.getElementById("shell-body").innerHTML = `
    <div class="card" style="margin-bottom:12px;">
      <div class="grid-2">
        <div class="field">
          <label>Player A</label>
          <select class="select" onchange="appState.ui.h2hPlayerA=this.value; render();">
            ${members.map(m => `<option value="${esc(m.id)}" ${idA === m.id ? "selected" : ""}>${esc(m.displayName)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Player B</label>
          <select class="select" onchange="appState.ui.h2hPlayerB=this.value; render();">
            ${members.map(m => `<option value="${esc(m.id)}" ${idB === m.id ? "selected" : ""}>${esc(m.displayName)}</option>`).join("")}
          </select>
        </div>
      </div>
    </div>

    ${idA === idB ? `
      <div class="card empty-state"><p class="subtle">Select two different players to compare.</p></div>
    ` : `
      <div class="card card-accent" style="margin-bottom:12px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div class="row">
            ${renderAvatar(memA)}
            <div>
              <strong style="display:block;">${esc(memA.displayName)}</strong>
              <span class="subtle mono">${getMemberOverallStats(memA).elo} Elo</span>
            </div>
          </div>
          <div class="match-score-box">${totalA} – ${totalB}</div>
          <div class="row" style="text-align:right;">
            <div>
              <strong style="display:block;">${esc(memB.displayName)}</strong>
              <span class="subtle mono">${getMemberOverallStats(memB).elo} Elo</span>
            </div>
            ${renderAvatar(memB)}
          </div>
        </div>

        <div class="h2h-bar">
          <div class="h2h-bar-a" style="width:${pctA}%"></div>
          <div class="h2h-bar-b" style="width:${pctB}%"></div>
        </div>
        <div class="row-between subtle" style="margin-top:6px;">
          <span>${totalGames > 0 ? `${pctA}% wins` : "No matches yet"}</span>
          ${streakHolder && streakCount >= 2
            ? `<span class="pill pill-amber">🔥 ${esc(streakHolder)} won last ${streakCount}</span>`
            : `<span>${totalGames} total match${totalGames === 1 ? "" : "es"}</span>`}
          <span>${totalGames > 0 ? `${pctB}% wins` : ""}</span>
        </div>
      </div>

      <div class="section-label">Breakdown by Mode</div>
      <div class="grid-3" style="margin-bottom:14px;">
        ${["8ball", "9ball", "snooker"].map(mode => {
          const wA = h?.[mode]?.[idA] || 0;
          const wB = h?.[mode]?.[idB] || 0;
          return `
            <div class="stat-tile" style="text-align:center;">
              <div class="stat-lbl" style="margin-top:0; margin-bottom:4px;">${formatModeLabel(mode)}</div>
              <div class="stat-val" style="font-size:18px;">${wA} – ${wB}</div>
            </div>
          `;
        }).join("")}
      </div>

      <div class="section-label">Recent Meetings (${pairMatches.length})</div>
      ${pairMatches.length === 0 ? `
        <div class="card empty-state">
          <p class="subtle">These two haven't played each other yet. Time to settle it at the table!</p>
        </div>
      ` : `
        <div class="col">
          ${pairMatches.slice(0, 15).map(m => renderMatchFeedCard(m, club)).join("")}
        </div>
      `}
    `}
  `;
}
