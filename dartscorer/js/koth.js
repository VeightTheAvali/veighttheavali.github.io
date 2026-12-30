"use strict";

/* ============================================================================
   PUB NIGHT: KING OF THE OCHE (WINNER-STAYS-ON QUEUE MODE)
   ============================================================================ */
const kothDraft = {
  playerIds: [],
  startScore: 501,
  outMode: "double",
  legsTarget: 1
};

function toggleKothDraftPlayer(pid) {
  const idx = kothDraft.playerIds.indexOf(pid);
  if (idx >= 0) kothDraft.playerIds.splice(idx, 1);
  else kothDraft.playerIds.push(pid);
  render();
}

function startKothSession() {
  const valid = kothDraft.playerIds.filter(id => state.players.some(p => p.id === id));
  if (valid.length < 3) { toast("Pick at least 3 players for King of the Oche", "am"); return; }
  const stats = {};
  valid.forEach(id => { stats[id] = { wins: 0, losses: 0, bestStreak: 0 }; });
  state.koth = {
    active: true,
    startedAt: Date.now(),
    config: {
      startScore: Number(kothDraft.startScore) || 501,
      inMode: "straight",
      outMode: kothDraft.outMode || "double",
      formatType: "firstTo",
      legsTarget: Number(kothDraft.legsTarget) || 1,
      setsTarget: 1,
      alternateThrow: true,
      twoClearLegs: false,
      suddenDeathCap: 0,
      coPrompt: ui.setup.coPrompt
    },
    kingId: valid[0],
    challengerId: valid[1],
    queue: valid.slice(2),
    streak: 0,
    bestStreak: 0,
    bestStreakPlayerId: null,
    stats,
    history: []
  };
  saveState();
  toast("Pub Night started — King of the Oche!", "em");
  render();
}

function launchKothMatch(withBull = false) {
  const k = state.koth;
  if (!k || !k.active || !k.kingId || !k.challengerId) return;
  const pids = [k.kingId, k.challengerId];
  const meta = { koth: true };
  if (withBull) startBullUp({ ...k.config }, pids, "casual", meta);
  else startX01Match({ ...k.config }, pids, "casual", meta);
}

function applyKothMatchResult(completedMatch) {
  const k = state.koth;
  if (!k || !k.active || !completedMatch?.winnerId) return;
  const winnerId = completedMatch.winnerId;
  const loserId = completedMatch.players.find(p => p.id !== winnerId)?.id;
  if (!loserId) return;

  if (!k.stats[winnerId]) k.stats[winnerId] = { wins: 0, losses: 0, bestStreak: 0 };
  if (!k.stats[loserId]) k.stats[loserId] = { wins: 0, losses: 0, bestStreak: 0 };
  k.stats[winnerId].wins += 1;
  k.stats[loserId].losses += 1;

  if (winnerId === k.kingId) {
    k.streak += 1;
  } else {
    k.kingId = winnerId;
    k.streak = 1;
  }

  if (k.streak > k.stats[winnerId].bestStreak) k.stats[winnerId].bestStreak = k.streak;
  if (k.streak > k.bestStreak) {
    k.bestStreak = k.streak;
    k.bestStreakPlayerId = winnerId;
  }

  k.history.unshift({
    ts: Date.now(),
    winnerId,
    loserId,
    streakAfter: k.streak
  });
  if (k.history.length > 40) k.history.length = 40;

  // Rotate loser to back of queue and bring up next challenger
  k.queue.push(loserId);
  const nextChal = k.queue.shift();
  k.challengerId = nextChal || loserId;
  saveState();
}

function cleanupKothPlayer(pid) {
  const k = state.koth;
  if (!k || !k.active || !pid) return;
  k.queue = (k.queue || []).filter(id => id !== pid);
  if (k.challengerId === pid) {
    k.challengerId = k.queue.shift() || null;
  }
  if (k.kingId === pid) {
    k.kingId = k.challengerId || k.queue.shift() || null;
    k.challengerId = k.queue.shift() || null;
    k.streak = 0;
  }
  if (!k.kingId || !k.challengerId) {
    state.koth = null;
  }
}

function addLateKothPlayer(pid) {
  const k = state.koth;
  if (!k || !k.active || !pid) return;
  if (k.kingId === pid || k.challengerId === pid || k.queue.includes(pid)) {
    toast("Already in the queue", "am");
    return;
  }
  k.queue.push(pid);
  if (!k.stats[pid]) k.stats[pid] = { wins: 0, losses: 0, bestStreak: 0 };
  saveState();
  toast(`${getPlayer(pid).name} joined the queue`, "em");
  render();
}

function endKothSession() {
  const k = state.koth;
  if (!k) return;
  openConfirm({
    title: "End Pub Night?",
    message: "Crown the King of the Night and close the active queue?",
    confirmText: "End Night",
    danger: true,
    onConfirm: () => {
      state.koth = null;
      saveState();
      toast("Pub Night ended", "am");
      render();
    }
  });
}

function renderKothView(body, topTabsHTML) {
  const k = state.koth;
  if (!k || !k.active) {
    kothDraft.playerIds = kothDraft.playerIds.filter(id => state.players.some(p => p.id === id));
    if (!kothDraft.playerIds.length && state.players.length >= 3) {
      kothDraft.playerIds = state.players.slice(0, Math.min(5, state.players.length)).map(p => p.id);
    }

    body.innerHTML = `
      ${topTabsHTML}
      <div class="tab-grid">
        <div class="card">
          <div class="card-title"><span>King of the Oche (Winner Stays On)</span><span class="pill pill-am">Pub Night</span></div>
          <div class="text-xs muted mb-2">Winner stays on the oche and builds a streak. Loser rotates to the back of the queue automatically.</div>
          <label class="field-label">Players (${kothDraft.playerIds.length} selected · min 3)</label>
          <div class="chip-wrap mb-2">
            ${state.players.map(p => {
              const sel = kothDraft.playerIds.includes(p.id);
              return `<button class="player-chip ${sel ? "selected" : ""}" style="--p-accent:${p.color};" onclick="toggleKothDraftPlayer('${p.id}')"><span class="dot" style="background:${p.color};"></span>${esc(p.name)}</button>`;
            }).join("")}
          </div>
          ${state.players.length < 3 ? `<div class="text-xs mb-2" style="color:var(--amber-text);">Add at least 3 players in the Players tab to run a queue.</div>` : ""}
        </div>
        <div class="card">
          <div class="card-title"><span>Quick Format</span></div>
          <label class="field-label">Start Score</label>
          <div class="seg mb-2">
            ${[301, 501].map(sc => `<button class="seg-btn ${kothDraft.startScore === sc ? "active-em" : ""}" onclick="kothDraft.startScore=${sc}; render();">${sc}</button>`).join("")}
          </div>
          <div class="grid-2 mb-2">
            <div>
              <label class="field-label">Legs (First to)</label>
              <select class="select" onchange="kothDraft.legsTarget=parseInt(this.value,10); render();">
                ${[1, 2, 3].map(n => `<option value="${n}" ${kothDraft.legsTarget === n ? "selected" : ""}>First to ${n}</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="field-label">Out Rule</label>
              <select class="select" onchange="kothDraft.outMode=this.value; render();">
                <option value="double" ${kothDraft.outMode === "double" ? "selected" : ""}>Double Out</option>
                <option value="straight" ${kothDraft.outMode === "straight" ? "selected" : ""}>Straight Out</option>
              </select>
            </div>
          </div>
          <button class="btn btn-primary btn-block" onclick="startKothSession()" ${kothDraft.playerIds.length < 3 ? "disabled" : ""}>👑 Start Pub Night</button>
        </div>
      </div>
    `;
    return;
  }

  const king = getPlayer(k.kingId);
  const chal = getPlayer(k.challengerId);
  const bestP = k.bestStreakPlayerId ? getPlayer(k.bestStreakPlayerId) : null;
  const availableLate = state.players.filter(p => p.id !== k.kingId && p.id !== k.challengerId && !k.queue.includes(p.id));
  const nightStandings = Object.entries(k.stats || {})
    .map(([pid, st]) => ({ pid, ...st }))
    .sort((a, b) => b.wins - a.wins || b.bestStreak - a.bestStreak);

  body.innerHTML = `
    ${topTabsHTML}
    <div class="champion-banner" style="border-color:${king.color};">
      <div class="champion-banner-tag">👑 CURRENT KING OF THE OCHE</div>
      <div class="champion-banner-name" style="color:${king.color};">${esc(king.name)}</div>
      <div class="champion-banner-sub num">${k.streak > 0 ? `🔥 ${k.streak}-win streak` : "Defending the throne"}${bestP && k.bestStreak > 0 ? ` · Best tonight: ${esc(bestP.name)} (${k.bestStreak})` : ""}</div>
    </div>

    <div class="tab-grid">
      <div class="card">
        <div class="card-title"><span>Next Match</span><span class="pill num">${k.config.startScore} · FT${k.config.legsTarget}</span></div>
        <div class="row-between mb-2">
          <div class="row"><span class="dot" style="background:${king.color};"></span><strong>${esc(king.name)}</strong> <span class="pill pill-am">KING</span></div>
          <span class="muted text-xs">vs</span>
          <div class="row"><strong>${esc(chal.name)}</strong><span class="dot" style="background:${chal.color};"></span></div>
        </div>
        <div class="grid-2">
          <button class="btn btn-primary" onclick="launchKothMatch(false)">Play Match</button>
          <button class="btn btn-amber" onclick="launchKothMatch(true)">${uiIcon("target", 14)} Bull Up</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>On Deck Queue (${k.queue.length})</span><button class="btn btn-xs btn-danger" onclick="endKothSession()">End Night</button></div>
        ${k.queue.map((pid, idx) => {
          const p = getPlayer(pid);
          return `
            <div class="order-item">
              <div class="row"><span class="pill num">#${idx + 1}</span><span class="dot" style="background:${p.color};"></span><span class="fw-bold text-sm">${esc(p.name)}</span></div>
              <span class="text-xs muted num">${k.stats[pid]?.wins || 0}W–${k.stats[pid]?.losses || 0}L</span>
            </div>
          `;
        }).join("")}
        ${availableLate.length ? `
          <div class="row mt-2" style="gap:6px;">
            <select class="select" id="koth-late-sel">
              ${availableLate.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}
            </select>
            <button class="btn btn-xs" onclick="addLateKothPlayer(document.getElementById('koth-late-sel').value)">+ Join</button>
          </div>
        ` : ""}
      </div>

      ${nightStandings.length ? `
        <div class="card tab-span-2">
          <div class="card-title"><span>Tonight's Standings</span><span class="pill num">${k.history.length} matches</span></div>
          <div class="table-wrap">
            <table class="tbl num">
              <thead><tr><th>Player</th><th class="r">Wins</th><th class="r">Losses</th><th class="r">Best Streak</th></tr></thead>
              <tbody>
                ${nightStandings.map(s => {
                  const p = getPlayer(s.pid);
                  return `<tr><td><span class="dot" style="background:${p.color};margin-right:6px;"></span><strong>${esc(p.name)}</strong></td><td class="r">${s.wins}</td><td class="r">${s.losses}</td><td class="r" style="color:var(--amber-text);">${s.bestStreak}</td></tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>
      ` : ""}
    </div>
  `;
}
