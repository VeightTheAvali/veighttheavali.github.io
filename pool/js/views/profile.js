"use strict";

/* ============================================================================
   TAB 5: PROFILE, CAREER STATS, ELO GRAPH & CLUB / GUEST MANAGEMENT
   ============================================================================ */

function renderProfileTab() {
  const club = getActiveClub();
  const members = getClubMembersList(club);
  if (members.length === 0) {
    document.getElementById("shell-body").innerHTML = `
      <div class="card empty-state">
        <h3>No Players in Club</h3>
        <button class="btn btn-primary" onclick="openAddGuestSheet()">+ Add Player</button>
      </div>
    `;
    return;
  }

  // Default to signed-in user's member slot if available, else first member
  if (!appState.ui.profileMemberId || !club.members[appState.ui.profileMemberId]) {
    const myMem = appState.cloud.user
      ? members.find(m => m.uid === appState.cloud.user.uid)
      : null;
    appState.ui.profileMemberId = myMem ? myMem.id : members[0].id;
  }

  const mem = club.members[appState.ui.profileMemberId];
  const mode = appState.ui.profileMode || "8ball";
  const s = getMemberModeStats(mem, mode);
  const ov = getMemberOverallStats(mem);
  const games = (s.wins || 0) + (s.losses || 0);
  const winPct = games > 0 ? Math.round((s.wins / games) * 100) : 0;
  const tier = getEloTier(s.elo, games);
  const { nemesis, favorite } = getNemesisAndFavorite(mem.id, club);

  const snookerFrames = (s.framesWon || 0) + (s.framesLost || 0);
  const avgPtsPerFrame = snookerFrames > 0 ? Math.round((s.totalPointsScored || 0) / snookerFrames) : 0;
  const avgFoulsPerFrame = snookerFrames > 0 ? ((s.foulPointsConceded || 0) / snookerFrames).toFixed(1) : "0.0";
  const avgOppBallsLeft = (s.oppBallsLeftSamples || 0) > 0
    ? ((s.totalOppBallsLeft || 0) / s.oppBallsLeftSamples).toFixed(1)
    : "—";

  const modeSpecificTiles = mode === "snooker"
    ? `
      <div class="grid-3">
        <div class="stat-tile"><div class="stat-val">${s.highBreak || 0}</div><div class="stat-lbl">High Break</div></div>
        <div class="stat-tile"><div class="stat-val">${s.breaks20Plus || 0}</div><div class="stat-lbl">20+ Breaks</div></div>
        <div class="stat-tile"><div class="stat-val">${s.breaks50Plus || 0}</div><div class="stat-lbl">50+ / 100s (${s.centuries || 0})</div></div>
        <div class="stat-tile"><div class="stat-val">${avgPtsPerFrame}</div><div class="stat-lbl">Avg Pts / Frame</div></div>
        <div class="stat-tile"><div class="stat-val">${avgFoulsPerFrame}</div><div class="stat-lbl">Foul Pts / Frame</div></div>
        <div class="stat-tile"><div class="stat-val">${s.snookerComebacks || 0}</div><div class="stat-lbl">Snooker Comebacks</div></div>
      </div>
    `
    : `
      <div class="grid-3">
        <div class="stat-tile"><div class="stat-val">${s.breakAndRuns || 0}</div><div class="stat-lbl">Break &amp; Runs</div></div>
        ${mode === "8ball"
          ? `<div class="stat-tile"><div class="stat-val">${s.eightBallFouls || 0}</div><div class="stat-lbl">8-Ball Fouls</div></div>`
          : `<div class="stat-tile"><div class="stat-val">${s.goldenBreaks || 0}</div><div class="stat-lbl">Golden Breaks</div></div>`}
        <div class="stat-tile"><div class="stat-val">${avgOppBallsLeft}</div><div class="stat-lbl">Avg Opp Balls Left</div></div>
      </div>
    `;

  document.getElementById("shell-body").innerHTML = `
    <div class="row-between" style="margin-bottom:10px;">
      <select class="select" style="flex:1;" onchange="appState.ui.profileMemberId=this.value; render();" aria-label="Select player profile">
        ${members.map(m => `<option value="${esc(m.id)}" ${mem.id === m.id ? "selected" : ""}>${esc(m.displayName)}${m.isGuest ? " (Guest)" : ""}</option>`).join("")}
      </select>
      <button class="btn btn-sm" onclick="openEditMemberSheet('${esc(mem.id)}')">Edit</button>
    </div>

    <div class="card card-accent" style="margin-bottom:12px;">
      <div class="row" style="gap:12px;">
        ${renderAvatar(mem, "avatar-lg")}
        <div style="flex:1; min-width:0;">
          <div class="row" style="gap:6px; flex-wrap:wrap;">
            <strong class="display" style="font-size:19px;">${esc(mem.displayName)}</strong>
            ${mem.isGuest ? `<span class="pill">Guest</span>` : `<span class="pill pill-accent">Linked</span>`}
          </div>
          <div class="row" style="gap:6px; margin-top:4px; flex-wrap:wrap;">
            <span class="pill" style="color:${tier.color}; background:${tier.bg}; border-color:transparent;">${esc(tier.name)}</span>
            <span class="subtle mono">Overall ${ov.elo} · ${ov.wins}W–${ov.losses}L</span>
          </div>
        </div>
      </div>

      ${mem.isGuest ? `
        <div class="col" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border); gap:8px;">
          <div class="row-between" style="flex-wrap:wrap; gap:6px;">
            <span class="subtle">Guest · Code <strong class="mono" style="color:var(--text);">${esc(mem.claimCode || "—")}</strong></span>
            <div class="row" style="gap:6px;">
              ${appState.cloud.user
                ? `<button class="btn btn-xs btn-primary" onclick="claimGuestDirectly('${esc(mem.id)}').then(ok => { if(ok) render(); })">This is me (Claim)</button>`
                : ""}
              ${!club.isLocal && mem.claimCode
                ? `<button class="btn btn-xs" onclick="copyGuestClaimLink('${esc(mem.claimCode)}')">Share Claim Link</button>`
                : `<button class="btn btn-xs" onclick="copyText('${esc(mem.claimCode || "")}', 'Claim code copied!')">Copy Code</button>`}
            </div>
          </div>
        </div>
      ` : ""}
    </div>

    <div class="seg-bar" style="margin-bottom:12px;">
      ${["8ball", "9ball", "snooker"].map(m => `
        <button class="seg-btn ${mode === m ? "active" : ""}" onclick="appState.ui.profileMode='${m}'; render();">${formatModeLabel(m)}</button>
      `).join("")}
    </div>

    <div class="grid-3" style="margin-bottom:10px;">
      <div class="stat-tile">
        <div class="stat-val" style="color:var(--accent);">${s.elo}</div>
        <div class="stat-lbl">${formatModeLabel(mode)} Elo</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val">${winPct}%</div>
        <div class="stat-lbl">${s.wins}W – ${s.losses}L</div>
      </div>
      <div class="stat-tile">
        <div class="stat-val">${s.bestStreak || 0}</div>
        <div class="stat-lbl">Best Streak (Now ${s.currentStreak || 0})</div>
      </div>
    </div>

    <div class="section-label">Elo History (${formatModeLabel(mode)})</div>
    <div style="margin-bottom:12px;">
      ${renderEloChartSvg(s.eloHistory)}
    </div>

    <div class="section-label">${formatModeLabel(mode)} Highlights</div>
    <div style="margin-bottom:12px;">
      ${modeSpecificTiles}
    </div>

    <div class="section-label">Rivalries (Min 3 Games)</div>
    <div class="grid-2" style="margin-bottom:14px;">
      <div class="stat-tile">
        <div class="stat-lbl" style="margin-top:0; margin-bottom:4px;">😈 Nemesis</div>
        ${nemesis
          ? `<strong>${esc(getMemberName(nemesis.oppId, club))}</strong>
             <div class="subtle mono">${nemesis.wins}W–${nemesis.losses}L (${Math.round(nemesis.winPct * 100)}%)</div>`
          : `<span class="subtle">Play 3+ vs same opponent</span>`}
      </div>
      <div class="stat-tile">
        <div class="stat-lbl" style="margin-top:0; margin-bottom:4px;">🎯 Favorite Opponent</div>
        ${favorite
          ? `<strong>${esc(getMemberName(favorite.oppId, club))}</strong>
             <div class="subtle mono">${favorite.wins}W–${favorite.losses}L (${Math.round(favorite.winPct * 100)}%)</div>`
          : `<span class="subtle">Play 3+ vs same opponent</span>`}
      </div>
    </div>

    <div class="card card-tight row-between">
      <div>
        <strong style="font-size:13.5px;">Club Roster &amp; Guests</strong>
        <div class="subtle">${members.length} player${members.length === 1 ? "" : "s"} in ${esc(club.name)}</div>
      </div>
      <div class="row" style="gap:6px;">
        <button class="btn btn-xs" onclick="openClubRosterSheet()">Manage Roster</button>
        <button class="btn btn-xs btn-primary" onclick="openAddGuestSheet()">+ Friend</button>
      </div>
    </div>
  `;
}

function copyGuestClaimLink(claimCode) {
  const club = getActiveClub();
  const url = `${window.location.origin}${window.location.pathname}?club=${encodeURIComponent(club.inviteCode || "")}&claim=${encodeURIComponent(claimCode)}`;
  copyText(url, "1-tap guest claim link copied!");
}

function openClubRosterSheet() {
  const club = getActiveClub();
  const members = getClubMembersList(club);
  const myUid = appState.cloud.user?.uid;

  openSheet(`Club Roster (${members.length})`, `
    <div class="col" style="margin-bottom:14px;">
      ${members.map(m => {
        const isMe = myUid && m.uid === myUid;
        const mCount = getMemberMatchCount(m.id, club);
        return `
          <div class="card card-tight row-between" style="gap:8px;">
            <div class="row" style="min-width:0;">
              ${renderAvatar(m, "avatar-sm")}
              <div style="min-width:0;">
                <div style="font-weight:700; font-size:13.5px; display:flex; align-items:center; gap:5px;">
                  <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(m.displayName)}</span>
                  ${isMe ? `<span class="pill pill-accent" style="font-size:9.5px; padding:1px 5px;">You</span>` : ""}
                  ${m.isGuest ? `<span class="pill" style="font-size:9.5px; padding:1px 5px;">Guest</span>` : ""}
                </div>
                <div class="subtle mono">${mCount} match${mCount === 1 ? "" : "es"}</div>
              </div>
            </div>
            <div class="row" style="gap:5px; flex-shrink:0;">
              ${m.isGuest && myUid ? `<button class="btn btn-xs btn-primary" onclick="claimGuestDirectly('${esc(m.id)}').then(ok => { if(ok){ openClubRosterSheet(); render(); } })">Claim</button>` : ""}
              <button class="btn btn-xs" onclick="openEditMemberSheet('${esc(m.id)}')">Edit</button>
              ${!isMe ? `<button class="btn btn-xs btn-danger" onclick="confirmDeleteMember('${esc(m.id)}')" title="Remove player">✕</button>` : ""}
            </div>
          </div>
        `;
      }).join("")}
    </div>
    <div class="grid-2">
      <button class="btn btn-primary" onclick="openAddGuestSheet()">+ Add Friend / Guest</button>
      <button class="btn" onclick="openClaimGuestSheet()">Enter Claim Code</button>
    </div>
  `);
}

function confirmDeleteMember(memberId) {
  const m = getMemberById(memberId);
  if (!m) return;
  const count = getMemberMatchCount(memberId);
  const msg = count > 0
    ? `${m.displayName} has ${count} recorded match${count === 1 ? "" : "es"}. Removing them will delete those matches and recalculate club Elo.`
    : `Remove ${m.displayName} from this club? They have no matches recorded.`;

  openConfirm(`Remove ${m.displayName}?`, msg, "Remove Player", () => {
    deleteMemberById(memberId);
    closeSheet();
    showToast(`Removed ${m.displayName}`);
    render();
  }, true);
}

function openEditMemberSheet(memberId) {
  const m = getMemberById(memberId);
  if (!m) return;
  const isMe = appState.cloud.user && m.uid === appState.cloud.user.uid;
  openSheet("Edit Player", `
    <div class="field" style="margin-bottom:12px;">
      <label>Display Name</label>
      <input id="edit-mem-name" class="input" value="${esc(m.displayName)}" maxlength="28">
    </div>
    <div class="col">
      <button class="btn btn-primary btn-block" onclick="
        const val = document.getElementById('edit-mem-name').value;
        if (renameMember('${esc(m.id)}', val)) { closeSheet(); showToast('Player renamed'); render(); }
      ">Save Name</button>
      ${m.isGuest && appState.cloud.user ? `
        <button class="btn btn-block" onclick="claimGuestDirectly('${esc(m.id)}').then(ok => { if(ok){ closeSheet(); render(); } })">
          This is me — Link to My Account
        </button>
      ` : ""}
      ${!isMe ? `
        <button class="btn btn-danger btn-block" onclick="confirmDeleteMember('${esc(m.id)}')">
          Delete Player from Club
        </button>
      ` : ""}
    </div>
  `);
}

function openAddGuestSheet() {
  openSheet("Add Player / Guest", `
    <p class="subtle" style="margin:0 0 10px;">Add a friend immediately without waiting for them to sign up. They get a claim code to link their account later without losing stats.</p>
    <div class="field" style="margin-bottom:12px;">
      <label>Player Name</label>
      <input id="new-guest-name" class="input" placeholder="e.g. Dave (Guest)" maxlength="28" autofocus>
    </div>
    <button class="btn btn-primary btn-block" onclick="
      const val = document.getElementById('new-guest-name').value;
      const added = addGuestMember(val);
      if (added) { closeSheet(); showToast('Added ' + added.displayName); render(); }
    ">Add to Club</button>
  `);
}

function openClaimGuestSheet() {
  openSheet("Claim Guest Profile", `
    <p class="subtle" style="margin:0 0 10px;">Enter a guest's 6-character Claim Code to link their historical matches and Elo to your signed-in account.</p>
    <div class="field" style="margin-bottom:12px;">
      <label>Claim Code</label>
      <input id="claim-code-input" class="input mono" placeholder="e.g. A7K2PQ" maxlength="8" style="text-transform:uppercase;">
    </div>
    <button class="btn btn-primary btn-block" onclick="
      const code = document.getElementById('claim-code-input').value;
      claimGuestProfileByCode(code).then(ok => { if (ok) { closeSheet(); render(); } });
    ">Claim Profile</button>
  `);
}
