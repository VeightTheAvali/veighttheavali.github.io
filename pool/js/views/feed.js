"use strict";

/* ============================================================================
   TAB 2: MATCH FEED & LIVE SPECTATOR VIEW
   Recent matches with Elo delta badges, Unverified/Confirmed toggle,
   match detail breakdown, audit log & live Snooker spectator join.
   ============================================================================ */

function renderFeedTab() {
  const club = getActiveClub();
  const matches = (club.matches || []).slice().sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0));
  const liveMatches = appState.cloud.liveMatches || [];

  const liveHtml = liveMatches.length > 0 ? `
    <div class="section-label">Live Tables Now</div>
    <div class="col" style="margin-bottom:12px;">
      ${liveMatches.map(lm => {
        const p0 = lm.playerNames?.[0] || getMemberName(lm.playerIds?.[0], club);
        const p1 = lm.playerNames?.[1] || getMemberName(lm.playerIds?.[1], club);
        const s0 = lm.score?.[lm.playerIds?.[0]] || 0;
        const s1 = lm.score?.[lm.playerIds?.[1]] || 0;
        return `
          <div class="card card-live">
            <div class="row-between" style="margin-bottom:6px;">
              <span class="pill pill-crimson"><span class="live-dot"></span> LIVE SNOOKER</span>
              <span class="subtle">Race to ${lm.raceTo || 1} · ${lm.liveState?.startingReds || 15}-Red</span>
            </div>
            <div class="match-score-line">
              <div class="match-p-left">${esc(p0)}</div>
              <div class="match-score-box">${s0} – ${s1}</div>
              <div class="match-p-right">${esc(p1)}</div>
            </div>
            <button class="btn btn-sm btn-primary btn-block" style="margin-top:8px;" onclick="startSpectatingMatch('${esc(lm.id)}')">
              Watch Live Scoreboard
            </button>
          </div>
        `;
      }).join("")}
    </div>
  ` : "";

  const feedHtml = matches.length === 0 ? `
    <div class="card empty-state">
      <h3>No Matches Logged Yet</h3>
      <p class="subtle">Tap the center <strong>+ Play</strong> button to log a quick 8-Ball / 9-Ball rack or start a live Snooker board.</p>
    </div>
  ` : `
    <div class="col">
      ${matches.slice(0, 60).map(m => renderMatchFeedCard(m, club)).join("")}
    </div>
  `;

  document.getElementById("shell-body").innerHTML = `
    ${liveHtml}
    <div class="row-between" style="margin-bottom:8px;">
      <div class="section-label" style="margin:0;">Recent Matches (${matches.length})</div>
      <div class="row" style="gap:6px;">
        <button class="btn btn-xs btn-ghost" onclick="openAuditLogSheet()">Audit Log</button>
        <button class="btn btn-xs btn-ghost" onclick="handleRecalculateClubElo()">Recalc Elo</button>
      </div>
    </div>
    ${feedHtml}
  `;
}

function renderMatchFeedCard(m, club) {
  if (m.mode === "killer") {
    const winner = getMemberName(m.winnerId, club);
    const count = (m.playerIds || []).length;
    return `
      <div class="match-card">
        <div class="row-between">
          <div class="row" style="gap:6px;">
            <span class="pill pill-amber">Killer · ${count}P</span>
            <span class="subtle">${formatRelTime(m.playedAt)}</span>
          </div>
          <button class="btn btn-xs btn-ghost" onclick="confirmDeleteMatch('${esc(m.id)}')">✕</button>
        </div>
        <div style="margin-top:6px; font-weight:700;">
          🏆 ${esc(winner)} survived!
        </div>
        <div class="subtle" style="margin-top:3px;">
          Players: ${(m.playerIds || []).map(id => esc(getMemberName(id, club))).join(", ")}
        </div>
      </div>
    `;
  }

  const [pA, pB] = m.playerIds || [];
  const nameA = getMemberName(pA, club);
  const nameB = getMemberName(pB, club);
  const scoreA = m.score?.[pA] ?? 0;
  const scoreB = m.score?.[pB] ?? 0;
  const deltaA = m._computedEloDelta?.[pA] ?? m.eloDelta?.[pA];
  const deltaB = m._computedEloDelta?.[pB] ?? m.eloDelta?.[pB];
  const highlights = buildMatchHighlights(m);

  return `
    <div class="match-card" onclick="openMatchDetailSheet('${esc(m.id)}')" style="cursor:pointer;">
      <div class="row-between">
        <div class="row" style="gap:6px;">
          <span class="pill pill-accent">${formatModeLabel(m.mode)}</span>
          ${m.verified
            ? `<span class="pill pill-good">✓ Confirmed</span>`
            : `<span class="pill">Unverified</span>`}
        </div>
        <span class="subtle">${formatRelTime(m.playedAt)}</span>
      </div>

      <div class="match-score-line">
        <div class="match-p-left ${m.winnerId === pA ? "match-winner" : ""}">
          <div>${esc(nameA)}</div>
          ${typeof deltaA === "number" ? `<span class="${deltaA >= 0 ? "elo-pos" : "elo-neg"}">${deltaA >= 0 ? "+" : ""}${deltaA}</span>` : ""}
        </div>
        <div class="match-score-box">${scoreA} – ${scoreB}</div>
        <div class="match-p-right ${m.winnerId === pB ? "match-winner" : ""}">
          <div>${esc(nameB)}</div>
          ${typeof deltaB === "number" ? `<span class="${deltaB >= 0 ? "elo-pos" : "elo-neg"}">${deltaB >= 0 ? "+" : ""}${deltaB}</span>` : ""}
        </div>
      </div>

      ${highlights.length > 0 ? `
        <div class="row" style="flex-wrap:wrap; gap:5px; margin-top:4px;">
          ${highlights.map(h => `<span class="pill" style="font-size:10.5px;">${esc(h)}</span>`).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

function buildMatchHighlights(m) {
  const tags = [];
  const frames = m.details?.frames || [];
  if (m.mode === "snooker") {
    let topBreak = 0;
    for (const f of frames) {
      for (const v of Object.values(f.highBreaks || {})) {
        if (v > topBreak) topBreak = v;
      }
    }
    if (topBreak >= 15) tags.push(`High Break ${topBreak}`);
    if (m.details?.startingReds) tags.push(`${m.details.startingReds}-Red`);
  } else {
    const bnr = frames.filter(f => f.winType === "break_and_run").length;
    const golden = frames.filter(f => f.winType === "golden_break").length;
    const f8 = frames.filter(f => f.winType === "eight_ball_foul" || f.winType === "scratch_on_8").length;
    if (bnr > 0) tags.push(`Break & Run ×${bnr}`);
    if (golden > 0) tags.push(`Golden Break ×${golden}`);
    if (f8 > 0) tags.push(`8-Ball Foul ×${f8}`);
  }
  return tags;
}

function openMatchDetailSheet(matchId) {
  const club = getActiveClub();
  const m = club.matches.find(x => x.id === matchId);
  if (!m) return;
  const [pA, pB] = m.playerIds || [];
  const nameA = getMemberName(pA, club);
  const nameB = getMemberName(pB, club);
  const frames = m.details?.frames || [];

  const frameRows = frames.map((f, idx) => {
    const wName = getMemberName(f.winnerId, club);
    if (m.mode === "snooker") {
      return `
        <div class="row-between" style="padding:7px 0; border-bottom:1px solid var(--border); font-size:13px;">
          <span>Frame ${f.frameNumber || idx + 1} · <strong>${esc(wName)}</strong></span>
          <span class="mono">${f.points?.[pA] ?? 0}–${f.points?.[pB] ?? 0} (HB ${f.highBreaks?.[pA] ?? 0}/${f.highBreaks?.[pB] ?? 0})</span>
        </div>
      `;
    }
    const wt = formatWinTypeLabel(f.winType);
    const balls = typeof f.loserBallsRemaining === "number" ? ` · ${f.loserBallsRemaining} left` : "";
    return `
      <div class="row-between" style="padding:7px 0; border-bottom:1px solid var(--border); font-size:13px;">
        <span>Rack ${f.frameNumber || idx + 1} · <strong>${esc(wName)}</strong></span>
        <span class="subtle">${esc(wt)}${balls}</span>
      </div>
    `;
  }).join("");

  openSheet(`${formatModeLabel(m.mode)} Match Details`, `
    <div class="card card-tight" style="margin-bottom:12px;">
      <div class="match-score-line">
        <div class="match-p-left ${m.winnerId === pA ? "match-winner" : ""}">${esc(nameA)}</div>
        <div class="match-score-box">${m.score?.[pA] ?? 0} – ${m.score?.[pB] ?? 0}</div>
        <div class="match-p-right ${m.winnerId === pB ? "match-winner" : ""}">${esc(nameB)}</div>
      </div>
      <div class="row-between subtle" style="margin-top:6px;">
        <span>Season ${esc(m.season || "—")}</span>
        <span>Logged by ${esc(m.loggedByName || "Local")}</span>
      </div>
    </div>

    ${frameRows ? `<div class="section-label">Frame Breakdown</div><div style="margin-bottom:14px;">${frameRows}</div>` : ""}

    <div class="grid-2">
      <button class="btn ${m.verified ? "btn-ghost" : "btn-primary"}" onclick="toggleVerifyMatch('${esc(m.id)}'); closeSheet(); render();">
        ${m.verified ? "Mark Unverified" : "✓ Confirm Result"}
      </button>
      <button class="btn btn-danger" onclick="closeSheet(); confirmDeleteMatch('${esc(m.id)}');">
        Delete Match
      </button>
    </div>
  `);
}

function formatWinTypeLabel(wt) {
  const map = {
    clean: "Clean Win",
    break_and_run: "Break & Run",
    eight_ball_foul: "Opp 8-Ball Foul",
    scratch_on_8: "Opp Scratch on 8",
    golden_break: "Golden Break",
    early_combo: "Early Combo"
  };
  return map[wt] || "Clean Win";
}

function confirmDeleteMatch(matchId) {
  openConfirm(
    "Delete Match?",
    "This removes the match, logs the deletion in the club Audit Log, and recalculates club Elo ratings.",
    "Delete & Recalculate",
    () => {
      deleteMatchById(matchId);
      showToast("Match deleted & Elo recalculated");
      render();
    },
    true
  );
}

function handleRecalculateClubElo() {
  recalculateClub(getActiveClub());
  showToast("Club Elo & H2H recalculated from match history");
  render();
}

function openAuditLogSheet() {
  const club = getActiveClub();
  const logs = (club.auditLog || []).slice(0, 40);
  openSheet("Club Audit Log", logs.length === 0
    ? `<p class="muted">No edits, verifications, or deletions recorded yet.</p>`
    : `<div class="col">
        ${logs.map(l => `
          <div class="card card-tight">
            <div class="row-between">
              <strong style="font-size:13px;">${esc(l.summary)}</strong>
              <span class="subtle">${formatRelTime(l.at)}</span>
            </div>
            <div class="subtle">By ${esc(l.by || "Local")}</div>
          </div>
        `).join("")}
      </div>`
  );
}
