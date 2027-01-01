"use strict";

/* 12. Play Tab */
function renderPlayTab() {
  const s = ui.setup;
  const body = document.getElementById("shell-body");
  const savedCrk = state.savedCricketMatches || [];
  const savedParty = state.savedPartyGame && !state.savedPartyGame.winnerId ? state.savedPartyGame : null;
  const totalSaved = state.savedMatches.length + savedCrk.length + (savedParty ? 1 : 0);
  const isCricket = s.gameMode === "cricket";
  const isParty = s.gameMode === "party";
  const isTeams = s.playFormat === "teams";

  const savedHTML = totalSaved ? `
    <div class="card">
      <div class="card-title"><span>Live &amp; Saved Matches (${totalSaved})</span></div>
      <div class="card-grid-2">
        ${state.savedMatches.map(m => {
          const names = m.players.map(p => esc(getPlayer(p.id).name)).join(" vs ");
          const scoreLine = m.players.map(p => `${m.config.setsTarget > 1 ? p.setsWon + "S " : ""}${p.legsWon}L (${p.score})`).join(" · ");
          const outLbl = m.config.outMode === "straight" ? "SO" : m.config.outMode === "master" ? "MO" : "DO";
          const isLiveNow = (Date.now() - (m.updatedAt || m.createdAt || 0)) < 10 * 60 * 1000;
          return `
            <div class="order-item">
              <div style="min-width:0;flex:1;">
                <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${isLiveNow ? `<span class="pill pill-em" style="padding:0 5px;font-size:10px;margin-right:4px;">● LIVE</span>` : ""}${names}</div>
                <div class="text-xs muted num">${m.config.startScore} ${outLbl} · ${scoreLine}</div>
              </div>
              <div class="row" style="gap:5px;flex-shrink:0;">
                <button class="btn btn-xs btn-primary" onclick="resumeSavedMatch('${m.id}')">Resume</button>
                <button class="btn btn-xs btn-danger" onclick="confirmDeleteSavedMatch('${m.id}')">✕</button>
              </div>
            </div>
          `;
        }).join("")}
        ${savedCrk.map(m => {
          const names = m.players.map(p => esc(getPlayer(p.id).name)).join(" vs ");
          const ptsLine = m.players.map(p => `${p.points} pts`).join(" · ");
          const vLbl = m.config.variant === "cutthroat" ? "Cut-Throat" : "Standard";
          return `
            <div class="order-item">
              <div style="min-width:0;flex:1;">
                <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${names}</div>
                <div class="text-xs muted num">Cricket (${vLbl}) · ${ptsLine}</div>
              </div>
              <div class="row" style="gap:5px;flex-shrink:0;">
                <button class="btn btn-xs btn-amber" onclick="resumeSavedCricket('${m.id}')">Resume</button>
                <button class="btn btn-xs btn-danger" onclick="confirmDeleteSavedCricket('${m.id}')">✕</button>
              </div>
            </div>
          `;
        }).join("")}
        ${savedParty ? `
          <div class="order-item">
            <div style="min-width:0;flex:1;">
              <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><span class="pill pill-am" style="padding:0 5px;font-size:10px;margin-right:4px;">PARTY</span>${esc(savedParty.type === "shanghai" ? "Shanghai" : savedParty.type === "killer" ? "Killer" : "Halve-It")} · Round ${savedParty.round}</div>
              <div class="text-xs muted num">${savedParty.players.map(p => esc(getPlayer(p.id).name)).join(", ")}</div>
            </div>
            <div class="row" style="gap:5px;flex-shrink:0;">
              <button class="btn btn-xs btn-amber" onclick="resumeSavedPartyGame()">Resume</button>
              <button class="btn btn-xs btn-danger" onclick="deleteSavedPartyGame()">✕</button>
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  ` : "";

  const teamsEditorHTML = `
    <div class="row-between mb-1">
      <span class="text-xs muted">Assign players to each team (partners rotate every visit).</span>
      ${s.teams.length < 4 ? `<button class="btn btn-xs btn-ghost" onclick="addSetupTeam()">+ Team</button>` : ""}
    </div>
    ${s.teams.map((tm, tIdx) => `
      <div class="order-item" style="flex-direction:column; align-items:stretch; gap:6px; border-left:3px solid ${tm.color};">
        <div class="row-between">
          <div class="row" style="flex:1;">
            <span class="dot" style="background:${tm.color};"></span>
            <input class="input" style="padding:5px 8px; font-size:13px;" value="${esc(tm.name)}" placeholder="Team ${tIdx + 1}" oninput="ui.setup.teams[${tIdx}].name=this.value; saveUIPrefs();">
          </div>
          ${s.teams.length > 2 ? `<button class="btn btn-xs btn-danger" onclick="removeSetupTeam(${tIdx})">✕</button>` : ""}
        </div>
        <div class="chip-wrap">
          ${state.players.map(p => {
            const inThis = tm.memberIds.includes(p.id);
            return `<button class="player-chip ${inThis ? "selected" : ""}" style="--p-accent:${tm.color}; padding:4px 8px; font-size:12px;" onclick="toggleTeamMember(${tIdx}, '${p.id}')"><span class="dot" style="background:${p.color};"></span>${esc(p.name)}</button>`;
          }).join("")}
        </div>
      </div>
    `).join("")}
  `;

  const lastDone = (state.completedMatches || []).find(m => Array.isArray(m.players) && m.players.length >= 2 && !m.players.some(p => String(p.id).startsWith("ghost_")));
  const quickPlayHTML = !totalSaved && lastDone ? `
    <div class="card" style="padding:10px 14px;">
      <div class="row-between">
        <div style="min-width:0; flex:1;">
          <div class="card-title" style="margin-bottom:2px;"><span>Quick Play Last Match</span></div>
          <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${lastDone.players.map(p => esc(getPlayer(p.id).name)).join(" vs ")}</div>
          <div class="text-xs muted num">${lastDone.config.startScore} · ${lastDone.config.formatType === "bestOf" ? "BO" : "FT"}${lastDone.config.legsTarget}L${lastDone.config.setsTarget > 1 ? `/${lastDone.config.setsTarget}S` : ""}</div>
        </div>
        <button class="btn btn-sm btn-primary" onclick="startRematch('${lastDone.id}')">${uiIcon("repeat", 13)} Replay</button>
        ${savedParty ? `
          <div class="order-item">
            <div style="min-width:0;flex:1;">
              <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><span class="pill pill-am" style="padding:0 5px;font-size:10px;margin-right:4px;">PARTY</span>${esc(savedParty.type === "shanghai" ? "Shanghai" : savedParty.type === "killer" ? "Killer" : "Halve-It")} · Round ${savedParty.round}</div>
              <div class="text-xs muted num">${savedParty.players.map(p => esc(getPlayer(p.id).name)).join(", ")}</div>
            </div>
            <div class="row" style="gap:5px;flex-shrink:0;">
              <button class="btn btn-xs btn-amber" onclick="resumeSavedPartyGame()">Resume</button>
              <button class="btn btn-xs btn-danger" onclick="deleteSavedPartyGame()">✕</button>
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  ` : "";

  body.innerHTML = `
    ${savedHTML}
    ${quickPlayHTML}
    <div class="tab-grid">
      <div class="tab-col">
        <div class="card">
          <div class="card-title"><span>Game Mode</span></div>
          <div class="seg mb-2">
            <button class="seg-btn ${!isCricket && !isParty ? "active-em" : ""}" onclick="ui.setup.gameMode='x01'; render();">X01</button>
            <button class="seg-btn ${isCricket ? "active-am" : ""}" onclick="ui.setup.gameMode='cricket'; render();">Cricket</button>
            <button class="seg-btn ${isParty ? "active-am" : ""}" onclick="ui.setup.gameMode='party'; render();">Party</button>
          </div>
          ${isParty ? `
            <label class="field-label">Pub Party Game</label>
            <div class="seg mb-2">
              <button class="seg-btn ${(s.partyType || "shanghai") === "shanghai" ? "active-em" : ""}" onclick="ui.setup.partyType='shanghai'; render();">Shanghai</button>
              <button class="seg-btn ${s.partyType === "killer" ? "active-am" : ""}" onclick="ui.setup.partyType='killer'; render();">Killer</button>
              <button class="seg-btn ${s.partyType === "halveit" ? "active-am" : ""}" onclick="ui.setup.partyType='halveit'; render();">Halve-It</button>
            </div>
            <div class="text-xs muted">${(s.partyType || "shanghai") === "shanghai" ? "Rounds 1–20: score on the round number. Hit Single + Double + Treble in 1 visit for an instant SHANGHAI win!" : s.partyType === "killer" ? "3–8 players: each gets a random number. Build 3 lives to become a Killer, then eliminate opponents!" : "9-round gauntlet (15–20, Double, Treble, Bull). Miss all 3 darts and your score HALVES!"}</div>
            ${(s.partyType || "shanghai") === "shanghai" ? `
              <div class="seg mt-2">
                <button class="seg-btn ${(s.shanghaiRounds || 20) === 7 ? "active-em" : ""}" onclick="ui.setup.shanghaiRounds=7; render();">Quick (1–7)</button>
                <button class="seg-btn ${(s.shanghaiRounds || 20) === 20 ? "active-em" : ""}" onclick="ui.setup.shanghaiRounds=20; render();">Full (1–20)</button>
              </div>
            ` : ""}
          ` : isCricket ? `
            <label class="field-label">Cricket Rules</label>
            <div class="seg">
              <button class="seg-btn ${s.cricketVariant === "standard" ? "active-em" : ""}" onclick="ui.setup.cricketVariant='standard'; render();">Standard</button>
              <button class="seg-btn ${s.cricketVariant === "cutthroat" ? "active-am" : ""}" onclick="ui.setup.cricketVariant='cutthroat'; render();">Cut-Throat</button>
            </div>
            <div class="text-xs muted mt-1">${s.cricketVariant === "cutthroat" ? "Points go to opponents who haven't closed the bed. Lowest score wins." : "Close 20–15 &amp; Bull first and lead on points to win."}</div>
          ` : `
            <label class="field-label">Starting Score</label>
            <div class="seg">
              ${[301, 501, 701, 1001].map(sc => `<button class="seg-btn ${!s.isCustom && s.startScore === sc ? "active-em" : ""}" onclick="ui.setup.isCustom=false; ui.setup.startScore=${sc}; render();">${sc}</button>`).join("")}
              <button class="seg-btn ${s.isCustom ? "active-em" : ""}" onclick="ui.setup.isCustom=true; render();">Custom</button>
            </div>
            ${s.isCustom ? `<input type="number" class="input mt-2 num" min="2" max="10001" value="${s.customScore}" onchange="ui.setup.customScore=Math.max(2,parseInt(this.value,10)||301); saveUIPrefs();">` : ""}
          `}
        </div>

        <div class="card">
          <div class="card-title">
            <span>${isTeams ? `Teams (${s.teams.length}/4)` : `Players (${s.selectedPlayers.length}/${isCricket ? 4 : 8})`}</span>
            <div class="row" style="gap:5px;">
              ${!isTeams && s.selectedPlayers.length >= 2 ? `<button class="btn btn-xs btn-ghost" onclick="swapSetupStarter()" title="Swap throw order">⇅ Swap</button>` : ""}
              ${!isTeams ? `<button class="btn btn-xs btn-ghost" onclick="shuffleSetupPlayers()">Shuffle</button>` : ""}
              <button class="btn btn-xs btn-ghost" onclick="openPlayerEditor()">+ New</button>
            </div>
          </div>
          <div class="seg mb-2">
            <button class="seg-btn ${!isTeams ? "active-em" : ""}" onclick="ui.setup.playFormat='singles'; render();">Singles</button>
            <button class="seg-btn ${isTeams ? "active-em" : ""}" onclick="ui.setup.playFormat='teams'; render();">Teams / Doubles</button>
          </div>
          ${isTeams ? teamsEditorHTML : `
            <div class="chip-wrap mb-2">
              ${state.players.map(p => {
                const sel = s.selectedPlayers.includes(p.id);
                return `<button class="player-chip ${sel ? "selected" : ""}" style="--p-accent:${p.color};" onclick="toggleSetupPlayer('${p.id}')"><span class="dot" style="background:${p.color};"></span>${esc(p.name)}</button>`;
              }).join("")}
            </div>
            ${s.selectedPlayers.map((pid, idx) => {
              const p = getPlayer(pid);
              const formHtml = typeof renderRollingFormHTML === "function" ? renderRollingFormHTML(pid, 5) : "";
              return `
                <div class="order-item">
                  <div class="row" style="min-width:0;">
                    <span class="pill num">${idx + 1}</span>
                    ${typeof renderAvatarDot === "function" ? renderAvatarDot(p, 22) : `<span class="dot" style="background:${p.color};"></span>`}
                    <div style="min-width:0;">
                      <div class="fw-bold">${esc(p.name)}</div>
                      ${formHtml ? `<div style="margin-top:2px;">${formHtml}</div>` : ""}
                    </div>
                  </div>
                  <div class="row" style="gap:4px;">
                    <button class="icon-btn" style="width:28px;height:28px;font-size:12px;" ${idx === 0 ? "disabled" : ""} onclick="moveSetupPlayer(${idx}, -1)">▲</button>
                    <button class="icon-btn" style="width:28px;height:28px;font-size:12px;" ${idx === s.selectedPlayers.length - 1 ? "disabled" : ""} onclick="moveSetupPlayer(${idx}, 1)">▼</button>
                  </div>
                </div>
              `;
            }).join("")}
          `}
          ${!isCricket ? `<button class="btn btn-sm btn-amber btn-block mt-1" onclick="handleStartMatch(true)">${uiIcon("target", 14)} Throw for Bull</button>` : ""}
          ${!isCricket && !isTeams ? `
            <div class="divider"></div>
            <div class="toggle-row" style="padding-top:2px;">
              <div>
                <div class="fw-bold text-sm">CPU Opponent (Bot / Ghost)</div>
                <div class="text-xs muted">Fixed avg, Adaptive Bot, or Ghost of a past match</div>
              </div>
              <div class="switch ${s.useBot ? "on" : ""}" onclick="ui.setup.useBot=!ui.setup.useBot; render();"></div>
            </div>
            ${s.useBot ? `
              <div class="mt-2">
                <div class="seg mb-2">
                  <button class="seg-btn ${(s.botMode || "fixed") === "fixed" ? "active-em" : ""}" onclick="ui.setup.botMode='fixed'; render();">Fixed Avg</button>
                  <button class="seg-btn ${s.botMode === "adaptive" ? "active-em" : ""}" onclick="ui.setup.botMode='adaptive'; render();">Adaptive</button>
                  <button class="seg-btn ${s.botMode === "ghost" ? "active-em" : ""}" onclick="ui.setup.botMode='ghost'; render();">Ghost</button>
                </div>
                ${(s.botMode || "fixed") === "fixed" ? `
                  <div class="row-between text-xs fw-bold mb-1">
                    <span class="muted">DartBot Target 3-Dart Average</span>
                    <span id="bot-avg-pill" class="pill pill-am num">${s.botAvg} avg</span>
                  </div>
                  <input type="range" min="35" max="115" step="5" value="${s.botAvg}" style="width:100%;accent-color:var(--amber);" oninput="ui.setup.botAvg=parseInt(this.value,10); const b=document.getElementById('bot-avg-pill'); if(b) b.textContent=this.value+' avg';" onchange="ui.setup.botAvg=parseInt(this.value,10); render();">
                  <div class="row-between text-xs muted num"><span>35 (Beginner)</span><span>70 (Club)</span><span>115 (Pro)</span></div>
                ` : s.botMode === "adaptive" ? `
                  <div class="text-xs muted">Automatically matches your rolling 10-match 3DA (±3 pts) for close practice games.</div>
                ` : (() => {
                  const ghostOptions = [];
                  (state.completedMatches || []).slice(0, 20).forEach(cm => {
                    const st = computeMatchStats(cm);
                    (cm.players || []).forEach(pl => {
                      const inf = getPlayer(pl.id);
                      if (inf.isBot || inf.isGhost) return;
                      ghostOptions.push({
                        val: `${cm.id}::${pl.id}`,
                        label: `${inf.name} (${(st[pl.id]?.avg3 || 0).toFixed(1)} avg · ${cm.config.startScore} · ${new Date(cm.completedAt || cm.createdAt).toLocaleDateString()})`
                      });
                    });
                  });
                  const curVal = s.ghostMatchId && s.ghostPlayerId ? `${s.ghostMatchId}::${s.ghostPlayerId}` : (ghostOptions[0]?.val || "");
                  if (!s.ghostMatchId && ghostOptions[0]) {
                    const [mid, pid] = ghostOptions[0].val.split("::");
                    s.ghostMatchId = mid;
                    s.ghostPlayerId = pid;
                  }
                  return ghostOptions.length ? `
                    <label class="field-label">Replay Recorded Performance</label>
                    <select class="select" onchange="const parts=this.value.split('::'); ui.setup.ghostMatchId=parts[0]; ui.setup.ghostPlayerId=parts[1]; saveUIPrefs();">
                      ${ghostOptions.map(o => `<option value="${esc(o.val)}" ${o.val === curVal ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
                    </select>
                  ` : `<div class="text-xs muted">Finish at least 1 X01 match first to race against a Ghost!</div>`;
                })()}
              </div>
            ` : ""}
          ` : ""}
        </div>
      </div>

      <div class="tab-col">
        <div class="card">
          <div class="card-title"><span>Match Format</span></div>
          <div class="seg mb-2">
            <button class="seg-btn ${s.formatType === "firstTo" ? "active-em" : ""}" onclick="ui.setup.formatType='firstTo'; render();">First to X</button>
            <button class="seg-btn ${s.formatType === "bestOf" ? "active-em" : ""}" onclick="ui.setup.formatType='bestOf'; render();">Best of X</button>
          </div>
          <div class="${isCricket ? "" : "grid-2"} mb-2">
            <div>
              <label class="field-label">Legs</label>
              <select class="select" onchange="ui.setup.legs=parseInt(this.value,10); render();">
                ${[1, 2, 3, 4, 5, 6, 7, 9, 11, 13, 15, 17, 19, 21].map(n => `<option value="${n}" ${s.legs === n ? "selected" : ""}>${n}</option>`).join("")}
              </select>
            </div>
            ${!isCricket ? `
              <div>
                <label class="field-label">Sets</label>
                <select class="select" onchange="ui.setup.sets=parseInt(this.value,10); render();">
                  ${[1, 2, 3, 5, 7, 9].map(n => `<option value="${n}" ${s.sets === n ? "selected" : ""}>${n}</option>`).join("")}
                </select>
              </div>
            ` : ""}
          </div>
          ${!isCricket ? `
            <div class="grid-2 mb-2">
              <div>
                <label class="field-label">In Rule</label>
                <select class="select" onchange="ui.setup.inMode=this.value; saveUIPrefs();">
                  <option value="straight" ${s.inMode === "straight" ? "selected" : ""}>Straight In</option>
                  <option value="double" ${s.inMode === "double" ? "selected" : ""}>Double In</option>
                  <option value="master" ${s.inMode === "master" ? "selected" : ""}>Master In</option>
                </select>
              </div>
              <div>
                <label class="field-label">Out Rule</label>
                <select class="select" onchange="ui.setup.outMode=this.value; saveUIPrefs();">
                  <option value="straight" ${s.outMode === "straight" ? "selected" : ""}>Straight Out</option>
                  <option value="double" ${s.outMode === "double" ? "selected" : ""}>Double Out</option>
                  <option value="master" ${s.outMode === "master" ? "selected" : ""}>Master Out</option>
                </select>
              </div>
            </div>
            <div class="toggle-row">
              <div><div style="font-weight:700;font-size:13px;">Alternate Throw Every Leg</div><div class="text-xs muted">Tracks Holds &amp; Breaks of Throw</div></div>
              <div class="switch ${s.alternateThrow ? "on" : ""}" onclick="ui.setup.alternateThrow=!ui.setup.alternateThrow; render();"></div>
            </div>
            <div class="toggle-row">
              <div><div style="font-weight:700;font-size:13px;">Two Clear Legs</div><div class="text-xs muted">Must lead by 2 legs to win set/match</div></div>
              <div class="switch ${s.twoClearLegs ? "on" : ""}" onclick="ui.setup.twoClearLegs=!ui.setup.twoClearLegs; render();"></div>
            </div>
            ${s.twoClearLegs ? `
              <div class="mt-1 mb-1">
                <label class="field-label">Sudden Death Cap (extra legs)</label>
                <select class="select" onchange="ui.setup.suddenDeathCap=parseInt(this.value,10); saveUIPrefs();">
                  <option value="0" ${s.suddenDeathCap === 0 ? "selected" : ""}>Unlimited</option>
                  ${[1, 2, 3, 4, 5].map(c => `<option value="${c}" ${s.suddenDeathCap === c ? "selected" : ""}>Max +${c} extra legs</option>`).join("")}
                </select>
              </div>
            ` : ""}
            <div class="toggle-row">
              <div><div style="font-weight:700;font-size:13px;">Finish / Missed Doubles Prompt</div><div class="text-xs muted">Keypad mode</div></div>
              <div class="switch ${s.coPrompt ? "on" : ""}" onclick="ui.setup.coPrompt=!ui.setup.coPrompt; render();"></div>
            </div>
          ` : `
            <div class="toggle-row">
              <div><div style="font-weight:700;font-size:13px;">Alternate Starter Every Leg</div><div class="text-xs muted">Swap first thrower each leg</div></div>
              <div class="switch ${s.alternateThrow ? "on" : ""}" onclick="ui.setup.alternateThrow=!ui.setup.alternateThrow; render();"></div>
            </div>
          `}
        </div>

        ${!isCricket ? `
          <div class="card">
            <div class="card-title"><span>TV Display</span><span class="pill ${s.tvLayout !== "off" ? "pill-em" : ""}">${s.tvLayout === "off" ? "Off" : s.tvLayout === "clean" ? "Clean" : s.tvLayout === "stats" ? "Stats + Board" : "HUD"}</span></div>
            <div class="seg">
              <button class="seg-btn ${s.tvLayout === "off" ? "active-em" : ""}" onclick="ui.setup.tvLayout='off'; render();">Off</button>
              <button class="seg-btn ${s.tvLayout === "clean" ? "active-em" : ""}" onclick="ui.setup.tvLayout='clean'; render();">Clean</button>
              <button class="seg-btn ${s.tvLayout === "stats" ? "active-em" : ""}" onclick="ui.setup.tvLayout='stats'; render();">Stats</button>
              <button class="seg-btn ${s.tvLayout === "hud" ? "active-em" : ""}" onclick="ui.setup.tvLayout='hud'; render();">HUD</button>
            </div>
            <div class="text-xs muted mt-1">Opens a synced TV window when the match starts.</div>
          </div>
        ` : ""}
      </div>

      <button class="btn ${isCricket ? "btn-amber" : "btn-primary"} btn-block tab-span-2" style="height:48px; font-size:16px;" onclick="handleStartMatch(false)">${isCricket ? "Start Cricket Match" : "Start Match"}</button>
      ${!isCricket ? `<button class="btn btn-sm btn-ghost btn-block tab-span-2" onclick="openOnlineMatchSheet()">${uiIcon("radio", 14)} Play Live Online 1v1 (Firebase Room)</button>` : ""}
    </div>
  `;
}

function addSetupTeam() {
  if (ui.setup.teams.length >= 4) return;
  const idx = ui.setup.teams.length;
  ui.setup.teams.push({
    name: `Team ${idx + 1}`,
    color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
    memberIds: []
  });
  render();
}

function removeSetupTeam(idx) {
  if (ui.setup.teams.length <= 2) return;
  ui.setup.teams.splice(idx, 1);
  render();
}

function toggleTeamMember(teamIdx, pid) {
  const tm = ui.setup.teams[teamIdx];
  if (!tm) return;
  const pos = tm.memberIds.indexOf(pid);
  if (pos >= 0) {
    tm.memberIds.splice(pos, 1);
  } else {
    // Keep each player on one team at a time
    ui.setup.teams.forEach(t => { t.memberIds = t.memberIds.filter(id => id !== pid); });
    tm.memberIds.push(pid);
  }
  render();
}

function toggleSetupPlayer(pid) {
  const arr = ui.setup.selectedPlayers;
  const maxPlayers = ui.setup.gameMode === "cricket" ? 4 : 8;
  const idx = arr.indexOf(pid);
  if (idx >= 0) {
    if (arr.length <= 1) { toast("Select at least 1 player", "am"); return; }
    arr.splice(idx, 1);
  } else {
    if (arr.length >= maxPlayers) { toast(`Max ${maxPlayers} players`, "am"); return; }
    arr.push(pid);
  }
  render();
}

function moveSetupPlayer(idx, delta) {
  const arr = ui.setup.selectedPlayers;
  const t = idx + delta;
  if (t < 0 || t >= arr.length) return;
  [arr[idx], arr[t]] = [arr[t], arr[idx]];
  render();
}

function shuffleSetupPlayers() {
  const arr = ui.setup.selectedPlayers;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  render();
}

function handleStartMatch(withBullUp) {
  let pids = [];
  if (ui.setup.playFormat === "teams") {
    const validTeams = ui.setup.teams.filter(t => t.memberIds && t.memberIds.length > 0);
    if (validTeams.length < 2) {
      toast("Add at least 1 player to 2 teams", "am");
      return;
    }
    pids = validTeams.map(t => registerTeamProfile(t));
    saveState();
  } else {
    pids = [...ui.setup.selectedPlayers];
    if (ui.setup.gameMode !== "cricket" && ui.setup.useBot) {
      let botId = "bot_" + (ui.setup.botAvg || 65);
      if (ui.setup.botMode === "adaptive") {
        botId = "bot_adaptive";
      } else if (ui.setup.botMode === "ghost") {
        if (!ui.setup.ghostMatchId || !ui.setup.ghostPlayerId) {
          toast("Select a recorded match for Ghost Mode", "am");
          return;
        }
        botId = `ghost::${ui.setup.ghostMatchId}::${ui.setup.ghostPlayerId}`;
      }
      pids = pids.filter(id => !String(id).startsWith("bot_") && !String(id).startsWith("ghost::"));
      if (!pids.length && state.players[0]) pids.push(state.players[0].id);
      pids.push(botId);
    }
  }

  if (ui.setup.gameMode === "party") {
    if (typeof startPartyGame === "function") {
      startPartyGame(ui.setup.partyType || "shanghai", pids, { maxRounds: ui.setup.shanghaiRounds || 20 });
    }
    return;
  }

  if (ui.setup.gameMode === "cricket") {
    if (pids.length < 2) { toast("Select at least 2 players for Cricket", "am"); return; }
    if (pids.length > 4) pids = pids.slice(0, 4);
    startCricketMatch({
      variant: ui.setup.cricketVariant,
      formatType: ui.setup.formatType,
      legsTarget: ui.setup.legs,
      alternateThrow: ui.setup.alternateThrow
    }, pids);
    return;
  }

  if (!pids.length) { toast("Select at least 1 player", "am"); return; }
  const cfg = {
    startScore: ui.setup.isCustom ? ui.setup.customScore : ui.setup.startScore,
    inMode: ui.setup.inMode, outMode: ui.setup.outMode,
    formatType: ui.setup.formatType, legsTarget: ui.setup.legs, setsTarget: ui.setup.sets,
    alternateThrow: ui.setup.alternateThrow, twoClearLegs: ui.setup.twoClearLegs,
    suddenDeathCap: ui.setup.suddenDeathCap, coPrompt: ui.setup.coPrompt,
    tvLayout: ui.setup.tvLayout
  };
  if (withBullUp) startBullUp(cfg, pids, "casual");
  else startX01Match(cfg, pids, "casual");
}

function resumeSavedMatch(id) {
  ui.activeMatchId = id;
  ui.visitDarts = [];
  ui.keypadBuf = "";
  ui.kbBuf = "";
  ui.dbdMult = 1;
  const m = getActiveMatch();
  if (m && typeof reattachOnlineMatchIfNeeded === "function") reattachOnlineMatchIfNeeded(m);
  broadcastTVState();
  render();
  scheduleBotThrowIfNeeded();
}

function confirmDeleteSavedMatch(id) {
  openConfirm({
    title: "Delete Saved Match?",
    message: "This ongoing match will be permanently removed.",
    confirmText: "Delete Match",
    danger: true,
    onConfirm: () => {
      state.savedMatches = state.savedMatches.filter(m => m.id !== id);
      if (!Array.isArray(state.deletedLiveMatchIds)) state.deletedLiveMatchIds = [];
      state.deletedLiveMatchIds.push(id);
      if (ui.activeMatchId === id) ui.activeMatchId = null;
      saveState();
      render();
    }
  });
}


function swapSetupStarter() {
  const sel = ui.setup.selectedPlayers;
  if (!Array.isArray(sel) || sel.length < 2) return;
  const first = sel.shift();
  sel.push(first);
  saveUIPrefs();
  render();
}
