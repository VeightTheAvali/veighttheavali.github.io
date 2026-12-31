"use strict";

/* ============================================================================
   TAB 1: LEADERBOARD VIEW
   Mode switcher (8-Ball | 9-Ball | Snooker | Overall), Ranked vs All toggle,
   Season selector, Skill Tier badges, Elo sparklines & Club switcher.
   ============================================================================ */

function setLeaderboardMode(mode) {
  appState.ui.lbMode = mode;
  saveLocalState();
  render();
}

function setLeaderboardRankedOnly(val) {
  appState.ui.lbRankedOnly = !!val;
  saveLocalState();
  render();
}

function setSeasonFilter(season) {
  appState.ui.seasonFilter = season;
  saveLocalState();
  render();
}

function openPlayerFromLeaderboard(memberId) {
  appState.ui.profileMemberId = memberId;
  if (appState.ui.lbMode !== "overall") {
    appState.ui.profileMode = appState.ui.lbMode;
  }
  switchTab("profile");
}

function renderLeaderboardTab() {
  const club = getActiveClub();
  const mode = appState.ui.lbMode || "8ball";
  const season = appState.ui.seasonFilter || "all";
  const seasons = getAvailableSeasons(club);

  // If filtering by a specific season, compute season-scoped stats on the fly
  const computed = season === "all"
    ? { members: club.members }
    : recomputeClubStatsFromMatches(club.members, club.matches, season);

  const membersList = Object.values(computed.members || {});
  const rows = membersList.map(m => {
    if (mode === "overall") {
      const ov = getMemberOverallStats(m);
      return {
        member: m,
        elo: ov.elo,
        wins: ov.wins,
        losses: ov.losses,
        games: ov.games,
        streak: 0,
        highBreak: getMemberModeStats(m, "snooker").highBreak || 0,
        history: []
      };
    }
    const s = getMemberModeStats(m, mode);
    const games = (s.wins || 0) + (s.losses || 0);
    return {
      member: m,
      elo: s.elo || ELO_START,
      wins: s.wins || 0,
      losses: s.losses || 0,
      games,
      streak: s.currentStreak || 0,
      highBreak: s.highBreak || 0,
      breakAndRuns: s.breakAndRuns || 0,
      history: s.eloHistory || []
    };
  });

  const filtered = rows
    .filter(r => !appState.ui.lbRankedOnly || r.games >= ELO_MIN_RANKED_GAMES)
    .sort((a, b) => {
      if (b.elo !== a.elo) return b.elo - a.elo;
      return b.wins - a.wins;
    });

  const liveBanner = (appState.cloud.liveMatches || []).length > 0 ? `
    <div class="card card-live card-tight row-between" style="margin-bottom:10px; cursor:pointer;" onclick="switchTab('feed')">
      <div class="row" style="gap:8px;">
        <span class="live-dot"></span>
        <span style="font-weight:700; font-size:13px;">${appState.cloud.liveMatches.length} Live Snooker Match${appState.cloud.liveMatches.length > 1 ? "es" : ""}</span>
      </div>
      <span class="pill pill-crimson">Watch Live →</span>
    </div>
  ` : "";

  const html = `
    ${liveBanner}
    <div class="card card-tight" style="margin-bottom:10px;">
      <div class="row-between" style="margin-bottom:8px;">
        <div class="row" style="min-width:0;">
          <strong class="display" style="font-size:16px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(club.name)}</strong>
          ${club.isLocal
            ? `<span class="pill">Local</span>`
            : `<span class="pill pill-accent">Cloud</span>`}
        </div>
        <div class="row" style="gap:6px;">
          <button class="btn btn-xs" onclick="openClubSwitcherSheet()">Clubs</button>
          <button class="btn btn-xs" onclick="openClubRosterSheet()">Roster</button>
          <button class="btn btn-xs btn-primary" onclick="openAddGuestSheet()">+ Friend</button>
        </div>
      </div>
      ${club.isLocal && appState.cloud.user ? `
        <div class="row-between" style="padding:7px 9px; margin-bottom:8px; border-radius:8px; background:var(--accent-bg); border:1px solid var(--accent-bd);">
          <span style="font-size:12px;">This club is local-only.</span>
          <button class="btn btn-xs btn-primary" onclick="upgradeLocalClubToCloud('${esc(club.id)}').then(c => { if(c) render(); })">Upload to Cloud</button>
        </div>
      ` : ""}
      <div class="row-between" style="gap:8px;">
        <div class="row" style="gap:6px;">
          <button class="chip ${!appState.ui.lbRankedOnly ? "active" : ""}" style="padding:4px 10px; font-size:11.5px;" onclick="setLeaderboardRankedOnly(false)">All Players</button>
          <button class="chip ${appState.ui.lbRankedOnly ? "active" : ""}" style="padding:4px 10px; font-size:11.5px;" onclick="setLeaderboardRankedOnly(true)">Ranked (${ELO_MIN_RANKED_GAMES}+)</button>
        </div>
        <select class="select" style="width:auto; padding:4px 8px; font-size:11.5px;" onchange="setSeasonFilter(this.value)" aria-label="Season filter">
          <option value="all" ${season === "all" ? "selected" : ""}>All-Time</option>
          ${seasons.map(s => `<option value="${esc(s)}" ${season === s ? "selected" : ""}>Season ${esc(s)}</option>`).join("")}
        </select>
      </div>
    </div>

    <div class="seg-bar" style="margin-bottom:12px;">
      ${["8ball", "9ball", "snooker", "overall"].map(m => `
        <button class="seg-btn ${mode === m ? "active" : ""}" onclick="setLeaderboardMode('${m}')">${formatModeLabel(m)}</button>
      `).join("")}
    </div>

    ${filtered.length === 0 ? `
      <div class="card empty-state">
        <h3>${appState.ui.lbRankedOnly ? "No Ranked Players Yet" : "No Players Yet"}</h3>
        <p class="subtle">${appState.ui.lbRankedOnly
          ? `Players need at least ${ELO_MIN_RANKED_GAMES} matches in ${formatModeLabel(mode)} to appear on the Ranked tab.`
          : "Add players or log your first match to build the leaderboard."}</p>
        <div style="margin-top:12px;">
          <button class="btn btn-primary" onclick="switchTab('play')">+ Log First Match</button>
        </div>
      </div>
    ` : `
      <div class="col">
        ${filtered.map((r, i) => {
          const rank = i + 1;
          const rankCls = rank === 1 ? "top-1" : rank === 2 ? "top-2" : rank === 3 ? "top-3" : "";
          const tier = getEloTier(r.elo, r.games);
          const winPct = r.games > 0 ? Math.round((r.wins / r.games) * 100) : 0;
          return `
            <div class="lb-row" onclick="openPlayerFromLeaderboard('${esc(r.member.id)}')">
              <div class="lb-rank ${rankCls}">${rank}</div>
              ${renderAvatar(r.member)}
              <div class="lb-info">
                <div class="lb-name">
                  <span>${esc(r.member.displayName)}</span>
                  ${r.member.isGuest ? `<span class="pill" style="font-size:9.5px; padding:1px 5px;">Guest</span>` : ""}
                  ${r.streak >= 3 ? `<span class="pill pill-amber" style="font-size:9.5px; padding:1px 5px;">🔥${r.streak}</span>` : ""}
                </div>
                <div class="lb-meta">
                  <span class="mono">${r.wins}W–${r.losses}L (${winPct}%)</span>
                  <span class="pill" style="font-size:9.5px; padding:1px 6px; color:${tier.color}; background:${tier.bg}; border-color:transparent;">${esc(tier.name)}</span>
                  ${mode === "snooker" && r.highBreak > 0 ? `<span class="mono">HB ${r.highBreak}</span>` : ""}
                  ${mode !== "snooker" && mode !== "overall" && r.breakAndRuns > 0 ? `<span>B&amp;R ${r.breakAndRuns}</span>` : ""}
                </div>
              </div>
              <div class="lb-elo-col">
                <div class="lb-elo">${r.elo}</div>
                <div style="margin-top:2px;">${renderSparklineSvg(r.history)}</div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `}
  `;

  document.getElementById("shell-body").innerHTML = html;
}
