"use strict";

/* ============================================================================
   18. PLAYERS TAB
   ============================================================================ */
function renderPlayersTab() {
  const body = document.getElementById("shell-body");
  const ranked = [...state.players].sort((a, b) => {
    const eA = getPlayerElo(a.id), eB = getPlayerElo(b.id);
    return eB.rating - eA.rating || eB.matches - eA.matches;
  });

  body.innerHTML = `
    <div class="row-between mb-2">
      <div class="fw-black" style="font-size:17px;">Players &amp; Elo (${state.players.length})</div>
      <button class="btn btn-xs btn-primary" onclick="openPlayerEditor()">+ Add Player</button>
    </div>
    <div class="card-grid-2">
      ${ranked.map((p, idx) => {
        const played = state.completedMatches.filter(m => m.players.some(x => x.id === p.id)).length;
        const wins = state.completedMatches.filter(m => m.winnerId === p.id).length;
        const customCount = p.customCheckouts ? Object.keys(p.customCheckouts).length : 0;
        const elo = getPlayerElo(p.id);
        const isSelf = typeof isSignedInAccount === "function" && isSignedInAccount() && p.linkedUid === ui.account.user.uid;
        const linkBadge = p.linkedUid
          ? `<span class="pill ${isSelf ? "pill-em" : "pill-sky"}" style="padding:1px 6px;margin-left:5px;">${isSelf ? "YOU" : "@" + esc(p.linkedHandle || "official")}</span>`
          : p.pendingLinkUid
            ? `<span class="pill pill-am" style="padding:1px 6px;margin-left:5px;">Pending @${esc(p.pendingLinkHandle || "")}</span>`
            : "";
        return `
          <div class="order-item" style="border-left:4px solid ${p.color}; padding:10px; flex-direction:column; align-items:stretch; gap:8px;">
            <div class="row-between">
              <div class="row" style="min-width:0;">
                <span class="pill num" style="padding:2px 6px;">#${idx + 1}</span>
                <span class="dot" style="width:11px;height:11px;background:${p.color};"></span>
                <div style="min-width:0;">
                  <div class="fw-bold" style="font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${p.seed ? `<span class="pill num" style="padding:1px 5px;margin-right:4px;">S${esc(p.seed)}</span>` : ""}${p.flag ? `<span style="margin-right:4px;">${esc(p.flag)}</span>` : ""}${esc(p.name)}${linkBadge}</div>
                  <div class="text-xs muted num">${played} matches · ${wins} wins${p.favDouble ? " · Fav " + esc(p.favDouble) : ""}${customCount ? ` · ${customCount} CO` : ""}</div>
                </div>
              </div>
              <div class="row" style="gap:5px; flex-shrink:0;">
                <button class="btn btn-xs btn-ghost" onclick="openLinkGuestSheet('${p.id}')" title="${p.linkedUid ? "Manage linked official account" : "Link guest to an official account"}">${uiIcon("link", 12)}</button>
                <button class="btn btn-xs btn-ghost" onclick="openPlayerEditor('${p.id}')">Edit</button>
                <button class="btn btn-xs btn-danger" onclick="deletePlayer('${p.id}')">Del</button>
              </div>
            </div>
            <div class="row-between num" style="padding-top:6px; border-top:1px solid rgba(255,255,255,0.06);">
              <div class="row" style="gap:6px;">
                <span class="fw-black" style="font-size:17px; font-family:var(--font-display); color:${elo.tier.color};">${elo.rating}${elo.provisional ? "?" : ""}</span>
                <span class="pill" style="border-color:${elo.tier.color}; color:${elo.tier.color};">${elo.tier.name}</span>
                ${elo.matches ? formatEloDeltaBadge(elo.lastDelta) : `<span class="text-xs muted">Unrated</span>`}
              </div>
              <span class="text-xs muted">Peak ${elo.peak}</span>
            </div>
          </div>
        `;
      }).join("")}
    </div>
    <div class="card mt-2">
      <div class="card-title"><span>Data</span></div>
      <div class="grid-2">
        <button class="btn btn-sm" onclick="loadDemoData()">Load Sample Data</button>
        <button class="btn btn-sm" onclick="openBackupSheet()">Export / Import</button>
      </div>
    </div>
  `;
}

