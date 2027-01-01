"use strict";

/* 16. Tourneys & Leagues Tab */
// Drop picks that point to players who no longer exist
function pruneTourneyDraftPlayers() {
  const d = ui.tourney.draft;
  d.playerIds = d.playerIds.filter(id => state.players.some(p => p.id === id));
}

function toggleTourneyDraftPlayer(pid) {
  const arr = ui.tourney.draft.playerIds;
  const idx = arr.indexOf(pid);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(pid);
  render();
}

function autoSeedTourneyByElo() {
  pruneTourneyDraftPlayers();
  const ids = ui.tourney.draft.playerIds;
  if (ids.length < 2) { toast("Select at least 2 players first", "am"); return; }
  const sorted = [...ids].sort((a, b) => getPlayerElo(b).rating - getPlayerElo(a).rating);
  sorted.forEach((pid, idx) => {
    const p = state.players.find(x => x.id === pid);
    if (p) p.seed = String(idx + 1);
  });
  ui.tourney.draft.playerIds = sorted;
  saveState();
  toast("Players seeded by Elo", "em");
  render();
}

function confirmDeleteTournament(id) {
  const t = state.tournaments.find(x => x.id === id);
  if (!t) return;
  openConfirm({
    title: "Delete Event?",
    message: `Permanently delete "${t.name}"? Completed match stats remain in your history.`,
    confirmText: "Delete",
    danger: true,
    onConfirm: () => {
      state.tournaments = state.tournaments.filter(x => x.id !== id);
      if (ui.tourney.selectedId === id) {
        ui.tourney.selectedId = null;
        ui.tourney.view = "list";
      }
      saveState();
      render();
    }
  });
}

function renderTourneysTab() {
  const body = document.getElementById("shell-body");
  const tv = ui.tourney;

  if (tv.view === "create") {
    const d = tv.draft;
    pruneTourneyDraftPlayers();
    const stages = getTourneyDraftStages(d);
    body.innerHTML = `
      <div class="row-between mb-2">
        <button class="btn btn-xs btn-ghost" onclick="ui.tourney.view='list'; render();">← Back</button>
        <div class="fw-black" style="font-size:15px;">New League / Tournament</div>
        <span style="width:48px;"></span>
      </div>
      <div class="tab-grid">
        <div class="card">
          <label class="field-label">Event Name</label>
          <input class="input mb-2" placeholder="e.g. Friday Night Premier League" value="${esc(d.name)}" oninput="ui.tourney.draft.name=this.value;">
          <label class="field-label">Format Type</label>
          <div class="seg mb-2">
            <button class="seg-btn ${d.type === "roundRobin" ? "active-em" : ""}" onclick="ui.tourney.draft.type='roundRobin'; ui.tourney.draft.stageOverrides={}; render();">Round-Robin</button>
            <button class="seg-btn ${d.type === "singleElim" ? "active-em" : ""}" onclick="ui.tourney.draft.type='singleElim'; ui.tourney.draft.stageOverrides={}; render();">Single Elim</button>
            <button class="seg-btn ${d.type === "doubleElim" ? "active-em" : ""}" onclick="ui.tourney.draft.type='doubleElim'; ui.tourney.draft.stageOverrides={}; render();">Double Elim</button>
          </div>
          <div class="row-between mb-1">
            <label class="field-label" style="margin-bottom:0;">Players (${d.playerIds.length})</label>
            <button class="btn btn-xs btn-ghost" onclick="autoSeedTourneyByElo()">Auto-Seed by Elo</button>
          </div>
          <div class="chip-wrap mb-2">
            ${state.players.map(p => {
              const sel = d.playerIds.includes(p.id);
              const elo = getPlayerElo(p.id);
              return `<button class="player-chip ${sel ? "selected" : ""}" style="--p-accent:${p.color};" onclick="toggleTourneyDraftPlayer('${p.id}')"><span class="dot" style="background:${p.color};"></span>${esc(p.name)} <span class="text-xs muted num">${elo.rating}</span></button>`;
            }).join("")}
          </div>
          <div class="grid-3 mb-2">
            <div>
              <label class="field-label">Score</label>
              <select class="select" onchange="ui.tourney.draft.startScore=parseInt(this.value,10);">
                ${[301, 501, 701].map(sc => `<option value="${sc}" ${d.startScore === sc ? "selected" : ""}>${sc}</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="field-label">Default Sets</label>
              <select class="select" onchange="ui.tourney.draft.sets=parseInt(this.value,10); render();">
                ${[1, 2, 3, 5, 7].map(n => `<option value="${n}" ${d.sets === n ? "selected" : ""}>${n}</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="field-label">Default Legs</label>
              <select class="select" onchange="ui.tourney.draft.legs=parseInt(this.value,10); render();">
                ${[1, 2, 3, 5, 7, 9, 11].map(n => `<option value="${n}" ${d.legs === n ? "selected" : ""}>${n}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="grid-3 mb-2">
            <div>
              <label class="field-label">Format</label>
              <select class="select" onchange="ui.tourney.draft.formatType=this.value;">
                <option value="firstTo" ${d.formatType === "firstTo" ? "selected" : ""}>First to X</option>
                <option value="bestOf" ${d.formatType === "bestOf" ? "selected" : ""}>Best of X</option>
              </select>
            </div>
            <div>
              <label class="field-label">In Rule</label>
              <select class="select" onchange="ui.tourney.draft.inMode=this.value;">
                <option value="straight" ${d.inMode === "straight" ? "selected" : ""}>Straight In</option>
                <option value="double" ${d.inMode === "double" ? "selected" : ""}>Double In</option>
                <option value="master" ${d.inMode === "master" ? "selected" : ""}>Master In</option>
              </select>
            </div>
            <div>
              <label class="field-label">Out Rule</label>
              <select class="select" onchange="ui.tourney.draft.outMode=this.value;">
                <option value="double" ${d.outMode === "double" ? "selected" : ""}>Double Out</option>
                <option value="straight" ${d.outMode === "straight" ? "selected" : ""}>Straight Out</option>
                <option value="master" ${d.outMode === "master" ? "selected" : ""}>Master Out</option>
              </select>
            </div>
          </div>
          <div class="toggle-row">
            <div><div class="fw-bold text-sm">Two Clear Legs</div><div class="text-xs muted">Apply 2-clear-legs rule by default</div></div>
            <div class="switch ${d.twoClearLegs ? "on" : ""}" onclick="ui.tourney.draft.twoClearLegs=!ui.tourney.draft.twoClearLegs; render();"></div>
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>Per-Stage Sets &amp; Legs</span><span class="text-xs muted">Optional</span></div>
          ${stages.map(st => {
            const ov = (d.stageOverrides && d.stageOverrides[st.key]) || { sets: d.sets, legs: d.legs };
            return `
              <div class="order-item" style="padding:6px 8px;">
                <span class="fw-bold text-xs">${esc(st.label)}</span>
                <div class="row" style="gap:5px;">
                  <select class="select" style="width:66px;padding:4px 6px;font-size:11.5px;" onchange="setTourneyStageOverride('${st.key}','sets',this.value)">
                    ${[1, 2, 3, 5, 7, 9].map(n => `<option value="${n}" ${ov.sets === n ? "selected" : ""}>${n}S</option>`).join("")}
                  </select>
                  <select class="select" style="width:66px;padding:4px 6px;font-size:11.5px;" onchange="setTourneyStageOverride('${st.key}','legs',this.value)">
                    ${[1, 2, 3, 4, 5, 6, 7, 9, 11].map(n => `<option value="${n}" ${ov.legs === n ? "selected" : ""}>${n}L</option>`).join("")}
                  </select>
                </div>
              </div>
            `;
          }).join("")}
        </div>

        <button class="btn btn-primary btn-block tab-span-2" style="height:46px;" onclick="createTournament()">Create Event</button>
      </div>
    `;
    return;
  }

  if (tv.view === "detail") {
    const t = state.tournaments.find(x => x.id === tv.selectedId);
    if (!t) { tv.view = "list"; renderTourneysTab(); return; }
    const typeLbl = t.type === "roundRobin" ? "Round-Robin League" : t.type === "singleElim" ? "Single Elimination" : "Double Elimination";

    const renderMatchBox = (fx) => {
      const p1 = fx.p1 && fx.p1 !== "BYE" ? getPlayer(fx.p1) : null;
      const p2 = fx.p2 && fx.p2 !== "BYE" ? getPlayer(fx.p2) : null;
      const ready = fx.status === "pending" && p1 && p2;
      const fmtBadge = formatMatchRuleBadge(fx, t.config);
      return `
        <div class="bracket-match" style="opacity:${fx.status === "standby" ? "0.45" : "1"};">
          <div class="row-between mb-1">
            <span class="text-xs muted fw-bold num">${fx.label ? esc(fx.label) : fmtBadge}</span>
            <div class="row" style="gap:4px;">
              ${fx.status !== "done" && fx.status !== "standby" ? `<button class="btn btn-xs btn-ghost" style="padding:2px 6px;font-size:10px;" onclick="openFixtureFormatSheet('${t.id}','${fx.id}')" title="Format">${uiIcon("settings", 12)}</button>` : ""}
              ${fx.status === "done" && fx.p1 !== "BYE" && fx.p2 !== "BYE" ? `<button class="btn btn-xs btn-ghost" style="padding:2px 6px;font-size:10px;" onclick="resetTourneyFixture('${t.id}','${fx.id}')">↺</button>` : ""}
            </div>
          </div>
          <div class="bracket-slot ${fx.winnerId && fx.winnerId === fx.p1 ? "win" : ""}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p1 ? `<span class="dot" style="background:${p1.color};margin-right:5px;"></span>${esc(p1.name)}` : fx.p1 === "BYE" ? "BYE" : "TBD"}</span>
            <span class="num">${fx.status === "done" && p1 ? fx.p1Legs : ""}</span>
          </div>
          <div class="bracket-slot ${fx.winnerId && fx.winnerId === fx.p2 ? "win" : ""}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p2 ? `<span class="dot" style="background:${p2.color};margin-right:5px;"></span>${esc(p2.name)}` : fx.p2 === "BYE" ? "BYE" : "TBD"}</span>
            <span class="num">${fx.status === "done" && p2 ? fx.p2Legs : ""}</span>
          </div>
          ${ready ? `
            <div class="grid-2 mt-1" style="gap:4px;">
              <button class="btn btn-xs btn-primary" onclick="launchTourneyFixture('${t.id}','${fx.id}',false)">Play</button>
              <button class="btn btn-xs btn-amber" onclick="launchTourneyFixture('${t.id}','${fx.id}',true)">Bull</button>
            </div>
            ${typeof getActiveVenue === "function" && getActiveVenue() ? `<button class="btn btn-xs btn-ghost btn-block mt-1" style="font-size:10.5px; padding:3px 6px;" onclick="openDispatchBoardSheet('${t.id}','${fx.id}')">📺 Send to Board 1–4</button>` : ""}
          ` : ""}
        </div>
      `;
    };

    let contentHTML = "";
    if (t.type === "roundRobin") {
      const standings = computeRoundRobinStandings(t);
      contentHTML = `
        <div class="tab-grid">
          <div class="card">
            <div class="card-title"><span>League Standings</span><span class="pill num">${t.config.startScore}</span></div>
            <div class="table-wrap">
              <table class="tbl num">
                <thead><tr><th>#</th><th>Player</th><th class="r">P</th><th class="r">W</th><th class="r">+/-</th><th class="r">3DA</th><th class="r">Pts</th></tr></thead>
                <tbody>
                  ${standings.map((row, i) => {
                    const pl = getPlayer(row.id);
                    const diff = row.lf - row.la;
                    const avg = row.darts ? ((row.scoredPts / row.darts) * 3).toFixed(1) : "0.0";
                    return `<tr>
                      <td>${i + 1}</td>
                      <td><span class="dot" style="background:${pl.color};margin-right:5px;"></span><strong>${esc(pl.name)}</strong></td>
                      <td class="r">${row.p}</td>
                      <td class="r">${row.w}</td>
                      <td class="r" style="color:${diff > 0 ? "var(--emerald)" : diff < 0 ? "var(--crimson)" : "var(--text-2)"};">${diff > 0 ? "+" + diff : diff}</td>
                      <td class="r">${avg}</td>
                      <td class="r fw-black">${row.pts}</td>
                    </tr>`;
                  }).join("")}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <div class="card-title"><span>Fixtures (${t.fixtures.filter(f => f.status === "done").length}/${t.fixtures.length})</span></div>
            ${t.fixtures.map(fx => `<div class="mb-1">${renderMatchBox(fx)}</div>`).join("")}
          </div>
        </div>
      `;
    } else if (t.bracket) {
      const renderRounds = (title, rounds) => !rounds.length ? "" : `
        <div class="card">
          <div class="card-title"><span>${title}</span></div>
          <div class="bracket-scroll">
            ${rounds.map((ms, rIdx) => `
              <div class="bracket-round">
                <div class="text-xs muted fw-bold" style="text-transform:uppercase;">Round ${rIdx + 1}</div>
                ${ms.map(fx => renderMatchBox(fx)).join("")}
              </div>
            `).join("")}
          </div>
        </div>
      `;
      contentHTML = `
        ${renderRounds(t.type === "doubleElim" ? "Winners Bracket" : "Tournament Bracket", t.bracket.wb)}
        ${renderRounds("Losers Bracket", t.bracket.lb)}
        ${renderRounds("Grand Final", t.bracket.gf)}
      `;
    }

    const champ = getTournamentChampion(t);
    const champWinner = champ ? getPlayer(champ.winnerId) : null;
    const champRunnerUp = champ && champ.runnerUpId ? getPlayer(champ.runnerUpId) : null;
    const champBannerHTML = champ && champWinner ? `
      <div class="champion-banner" style="border-color:${champWinner.color};">
        <div class="champion-banner-tag">${uiIcon("trophy", 14)} ${esc(champ.label)}</div>
        <div class="champion-banner-name" style="color:${champWinner.color};">
          ${champWinner.flag ? `${esc(champWinner.flag)} ` : ""}${esc(champWinner.name)}
        </div>
        <div class="champion-banner-sub num">
          ${esc(champ.summary)}${champRunnerUp ? ` · Runner-up: ${esc(champRunnerUp.name)}` : ""}
        </div>
      </div>
    ` : "";

    body.innerHTML = `
      <div class="row-between mb-2">
        <button class="btn btn-xs btn-ghost" onclick="ui.tourney.view='list'; render();">← Events</button>
        <div style="text-align:center;min-width:0;flex:1;">
          <div class="fw-black" style="font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(t.name)}</div>
          <div class="text-xs muted">${typeLbl}</div>
        </div>
        <div class="row" style="gap:5px;">
          ${typeof getActiveVenue === "function" && getActiveVenue() ? `<button class="btn btn-xs btn-primary" onclick="publishTournamentToVenue('${t.id}')">☁️ Sync Venue</button>` : ""}
          <button class="btn btn-xs btn-danger" onclick="confirmDeleteTournament('${t.id}')">Del</button>
        </div>
      </div>
      ${champBannerHTML}
      ${contentHTML}
    `;
    return;
  }

  // List view (with King of the Oche switcher)
  const mode = ui.tourney.subMode || "events";
  const topTabsHTML = `
    <div class="seg mb-2">
      <button class="seg-btn ${mode === "events" ? "active-em" : ""}" onclick="ui.tourney.subMode='events'; render();">Leagues &amp; Brackets</button>
      <button class="seg-btn ${mode === "koth" ? "active-am" : ""}" onclick="ui.tourney.subMode='koth'; render();">👑 King of the Oche${state.koth?.active ? " ●" : ""}</button>
    </div>
  `;

  if (mode === "koth" && typeof renderKothView === "function") {
    renderKothView(body, topTabsHTML);
    return;
  }

  body.innerHTML = `
    ${topTabsHTML}
    <div class="row-between mb-2">
      <div class="fw-black" style="font-size:17px;">Leagues &amp; Tourneys</div>
      <button class="btn btn-xs btn-primary" onclick="ui.tourney.view='create'; render();">+ New Event</button>
    </div>
    ${state.tournaments.length ? `<div class="card-grid-2">${state.tournaments.map(t => {
      const typeLbl = t.type === "roundRobin" ? "Round-Robin" : t.type === "singleElim" ? "Single Elim" : "Double Elim";
      const champ = getTournamentChampion(t);
      const champInfo = champ ? getPlayer(champ.winnerId) : null;
      return `
        <div class="card" style="cursor:pointer;" onclick="ui.tourney.selectedId='${t.id}'; ui.tourney.view='detail'; render();">
          <div class="row-between">
            <div>
              <div class="fw-bold" style="font-size:15px;">${esc(t.name)}</div>
              <div class="text-xs muted">${typeLbl} · ${t.playerIds.length} players · ${t.config.startScore}</div>
            </div>
            ${champInfo
              ? `<span class="pill pill-am">${uiIcon("trophy", 11)} ${esc(champInfo.name)}</span>`
              : `<span class="pill pill-em">Open →</span>`}
          </div>
        </div>
      `;
    }).join("")}</div>` : `
      <div class="card" style="text-align:center; padding:24px 14px;">
        <div class="fw-bold mb-1">No events yet</div>
        <div class="text-xs muted mb-2">Round-robin leagues and knockout brackets.</div>
        <button class="btn btn-sm btn-primary" onclick="ui.tourney.view='create'; render();">New Event</button>
      </div>
    `}
  `;
}

