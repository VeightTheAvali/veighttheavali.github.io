"use strict";

/* ============================================================================
   18. PLAYERS TAB & GLOBAL ELO LEADERBOARD
   ============================================================================ */
function renderPlayersTab() {
  const body = document.getElementById("shell-body");
  const signedIn = typeof isSignedInAccount === "function" && isSignedInAccount();
  const subTab = ui.playersSubTab || "roster";

  const subTabsHTML = `
    <div class="seg mb-2">
      <button class="seg-btn ${subTab === "roster" ? "active-em" : ""}" onclick="ui.playersSubTab='roster'; render();">My Roster (${state.players.length})</button>
      <button class="seg-btn ${subTab === "global" ? "active-em" : ""}" onclick="ui.playersSubTab='global'; render();">Global Elo</button>
    </div>
  `;

  if (subTab === "global") {
    const globalLb = typeof getGlobalEloLeaderboard === "function" ? getGlobalEloLeaderboard() : [];
    const myUid = signedIn ? ui.account.user.uid : "";
    const eloCfg = ui.account?.eloConfig || {};
    const evtMult = Number(eloCfg.eventMultiplier) || 1;

    body.innerHTML = `
      ${subTabsHTML}
      <div class="row-between mb-2">
        <div class="fw-black" style="font-size:17px;">Global Elo Leaderboard</div>
        <div class="row" style="gap:5px;">
          ${evtMult !== 1 ? `<span class="pill pill-am">⚡ ${evtMult}×${eloCfg.eventLabel ? " " + esc(eloCfg.eventLabel) : " Event"}</span>` : ""}
          <span class="pill pill-em num">${globalLb.length} official</span>
        </div>
      </div>
      ${globalLb.length ? `
        <div class="card-grid-2">
          ${globalLb.map(r => {
            const isMe = r.uid === myUid;
            const allBadges = [...(Array.isArray(r.specialBadges) ? r.specialBadges : []), ...(Array.isArray(r.badges) ? r.badges : [])];
            return `
              <div class="order-item" style="border-left:4px solid ${safeHexColor(r.color, "#71e3ed")}; padding:10px; flex-direction:column; align-items:stretch; gap:8px; cursor:pointer;" data-uid="${esc(r.uid)}" onclick="openPublicProfile(this.dataset.uid)">
                <div class="row-between">
                  <div class="row" style="min-width:0;">
                    <span class="pill num" style="padding:2px 6px;">${r.rank ? "#" + r.rank : "—"}</span>
                    ${typeof renderAvatarDot === "function" ? renderAvatarDot(r, 28) : `<span class="dot" style="width:11px;height:11px;background:${safeHexColor(r.color, "#71e3ed")};"></span>`}
                    <div style="min-width:0;">
                      <div class="fw-bold" style="font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${r.flag ? `<span style="margin-right:4px;">${esc(r.flag)}</span>` : ""}${esc(r.name || "Player")}${isMe ? `<span class="pill pill-em" style="padding:1px 6px;margin-left:5px;">YOU</span>` : ""}${allBadges.length ? `<span style="margin-left:5px;font-size:12px;">${allBadges.slice(0, 5).map(b => esc(b)).join("")}</span>` : ""}</div>
                      <div class="text-xs muted num">${r.handle ? "@" + esc(r.handle) + " · " : ""}${r.matches} rated · ${r.wins} wins</div>
                    </div>
                  </div>
                </div>
                <div class="row-between num" style="padding-top:6px; border-top:1px solid var(--border);">
                  ${r.provisional ? `
                    <div class="row" style="gap:6px;">
                      ${typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo() ? `<span class="fw-black" style="font-size:16px; font-family:var(--font-display); color:${getEloTier(r.rating, false).color};">${r.rating}?</span>` : ""}
                      <span class="pill">Unranked</span>
                      <span class="text-xs muted">${r.matches}/${getProvisionalTarget()} placements</span>
                    </div>
                    <span class="text-xs muted">Global</span>
                  ` : `
                    <div class="row" style="gap:6px;">
                      <span class="fw-black" style="font-size:17px; font-family:var(--font-display); color:${r.tier.color};">${r.rating}</span>
                      <span class="pill" style="border-color:${r.tier.color}; color:${r.tier.color};">${r.tier.name}</span>
                      ${formatEloDeltaBadge(r.lastDelta)}
                    </div>
                    <span class="text-xs muted">Peak ${r.peak}</span>
                  `}
                </div>
              </div>
            `;
          }).join("")}
        </div>
        <div class="text-xs muted mt-2">Only 1v1 X01 matches between two confirmed official accounts update Global Elo.</div>
      ` : `
        <div class="card" style="text-align:center; padding:22px 14px;">
          <div class="text-sm fw-bold mb-1">No global ratings yet</div>
          <div class="text-xs muted">Finish a 1v1 X01 match between two linked official accounts to record Global Elo.</div>
        </div>
      `}
    `;
    return;
  }

  const ranked = [...state.players].sort((a, b) => {
    const eA = getPlayerElo(a.id), eB = getPlayerElo(b.id);
    return Number(eA.provisional) - Number(eB.provisional) || eB.rating - eA.rating || eB.matches - eA.matches;
  });

  body.innerHTML = `
    ${subTabsHTML}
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
        const isSelf = signedIn && p.linkedUid === ui.account.user.uid;
        const linkBadge = p.linkedUid
          ? `<button type="button" class="pill ${isSelf ? "pill-em" : "pill-sky"}" style="padding:1px 6px;margin-left:5px;cursor:pointer;" onclick="openPublicProfile('${p.linkedUid}')" title="Open official profile">${isSelf ? "YOU" : "@" + esc(p.linkedHandle || "official")}</button>`
          : p.pendingLinkUid
            ? `<span class="pill pill-am" style="padding:1px 6px;margin-left:5px;">Pending @${esc(p.pendingLinkHandle || "")}</span>`
            : "";
        return `
          <div class="order-item" style="border-left:4px solid ${p.color}; padding:10px; flex-direction:column; align-items:stretch; gap:8px;">
            <div class="row-between">
              <div class="row" style="min-width:0;">
                <span class="pill num" style="padding:2px 6px;" title="${elo.isGlobal ? "Global Rank" : "Local Rank"}">${elo.rank ? (elo.isGlobal ? "G#" : "L#") + elo.rank : "—"}</span>
                ${typeof renderAvatarDot === "function" ? renderAvatarDot(p, 26) : `<span class="dot" style="width:11px;height:11px;background:${p.color};"></span>`}
                <div style="min-width:0;">
                  <div class="fw-bold" style="font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${p.seed ? `<span class="pill num" style="padding:1px 5px;margin-right:4px;">S${esc(p.seed)}</span>` : ""}${p.flag ? `<span style="margin-right:4px;">${esc(p.flag)}</span>` : ""}${esc(p.name)}${linkBadge}</div>
                  <div class="text-xs muted num">${played} matches · ${wins} wins${p.favDouble ? " · Fav " + esc(p.favDouble) : ""}${customCount ? ` · ${customCount} CO` : ""}</div>
                  ${typeof renderRollingFormHTML === "function" && played > 0 ? `<div class="mt-1">${renderRollingFormHTML(p.id, 5)}</div>` : ""}
                </div>
              </div>
              <div class="row" style="gap:5px; flex-shrink:0;">
                ${!(typeof isBarKioskLocked === "function" && isBarKioskLocked()) ? `
                  <button class="btn btn-xs btn-ghost" onclick="openLinkGuestSheet('${p.id}')" title="${p.linkedUid ? "Manage linked official account" : "Link guest to an official account"}">${uiIcon("link", 12)}</button>
                  <button class="btn btn-xs btn-ghost" onclick="openPlayerEditor('${p.id}')">Edit</button>
                  <button class="btn btn-xs btn-danger" onclick="deletePlayer('${p.id}')">Del</button>
                ` : ""}
              </div>
            </div>
            <div class="row-between num" style="padding-top:6px; border-top:1px solid var(--border);">
              ${elo.provisional ? `
                <div class="row" style="gap:6px;">
                  ${typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo() ? `<span class="fw-black" style="font-size:16px; font-family:var(--font-display); color:${getEloTier(elo.rating, false).color};">${elo.rating}?</span>` : ""}
                  <span class="pill">Unranked</span>
                  <span class="text-xs muted">${elo.matches}/${getProvisionalTarget()} placements</span>
                </div>
                <span class="text-xs muted">${elo.isGlobal ? "Global" : "Local"}</span>
              ` : `
                <div class="row" style="gap:6px;">
                  <span class="fw-black" style="font-size:17px; font-family:var(--font-display); color:${elo.tier.color};">${elo.rating}</span>
                  <span class="pill" style="border-color:${elo.tier.color}; color:${elo.tier.color};">${elo.tier.name}</span>
                  ${formatEloDeltaBadge(elo.lastDelta)}
                </div>
                <span class="text-xs muted">${elo.isGlobal ? "Global" : "Local"} · Peak ${elo.peak}</span>
              `}
            </div>
          </div>
        `;
      }).join("")}
    </div>
    ${!signedIn && !(typeof isBarKioskLocked === "function" && isBarKioskLocked()) ? `
      <div class="card mt-2">
        <div class="card-title"><span>Local Backup</span><span class="pill">Guest Mode</span></div>
        <div class="text-xs muted mb-2">Sign in to sync automatically across devices, or back up your guest data manually.</div>
        <button class="btn btn-sm btn-block" onclick="openBackupSheet()">Export / Import JSON</button>
      </div>
    ` : ""}
  `;
}
