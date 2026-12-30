"use strict";

/* ============================================================================
   7. THROW FOR BULL & MANUAL ORDER
   ============================================================================ */
function startBullUp(config, playerIds, matchType = "casual", meta = null) {
  ui.bullUp = {
    config,
    matchType,
    meta,
    players: [...playerIds],
    pool: [...playerIds],
    throws: [],
    ordered: null,
    inputMode: "board" // board | quick
  };
  broadcastTVState();
  render();
}

function recordBullThrow(r, label, x = null, y = null) {
  const b = ui.bullUp;
  if (!b || b.ordered) return;
  const pid = b.pool[b.throws.length];
  b.throws.push({ playerId: pid, r, label, x, y });

  if (b.throws.length >= b.pool.length) {
    // Check if there's an exact tie for closest (e.g. both hit inner bull or exact same distance within 0.012)
    const sorted = [...b.throws].sort((a, c) => a.r - c.r);
    if (sorted.length >= 2 && Math.abs(sorted[0].r - sorted[1].r) < 0.012) {
      const topR = sorted[0].r;
      const tied = sorted.filter(t => Math.abs(t.r - topR) < 0.012).map(t => t.playerId);
      toast("Tie. Re-throw for tied players", "am");
      b.pool = tied;
      b.throws = [];
      broadcastTVState();
      render();
      return;
    }
    const winnerId = sorted[0].playerId;
    const rest = b.players.filter(id => id !== winnerId);
    b.ordered = [winnerId, ...rest];
  }
  broadcastTVState();
  render();
}

function renderBullUp() {
  const b = ui.bullUp;
  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <button class="btn btn-xs btn-ghost" onclick="ui.bullUp=null; broadcastTVState(); render();">← Cancel</button>
      <span class="pill pill-am">Throw for Bull</span>
      <button class="btn btn-xs btn-ghost" onclick="ui.bullUp.inputMode=ui.bullUp.inputMode==='board'?'quick':'board'; render();">${b.inputMode === "board" ? "Quick Pick" : "Board"}</button>
    </div>
  `;

  const body = document.getElementById("shell-body");
  if (b.ordered) {
    const winner = getPlayer(b.ordered[0]);
    body.innerHTML = `
      <div class="card" style="text-align:center; border-color:${winner.color};">
        <div class="text-xs muted fw-bold">BULL WINNER · THROWS FIRST</div>
        <div style="font-size:26px;font-weight:900;color:${winner.color};margin:6px 0;">${esc(winner.name)}</div>
        <div class="chip-wrap" style="justify-content:center; margin:10px 0;">
          ${b.ordered.map((pid, idx) => `<span class="pill">${idx + 1}. <span class="dot" style="background:${getPlayer(pid).color};"></span>${esc(getPlayer(pid).name)}</span>`).join("")}
        </div>
        <button class="btn btn-primary btn-block mt-2" onclick="launchFromBullUp()">Start Match</button>
      </div>
    `;
    return;
  }

  const nextPid = b.pool[b.throws.length];
  const nextP = getPlayer(nextPid);
  body.innerHTML = `
    <div class="match-layout">
      <div class="practice-info-col">
        <div class="card" style="padding:10px; text-align:center; margin:0;">
          <div class="text-xs muted fw-bold">UP NEXT · CLOSEST TO BULL STARTS</div>
          <div style="font-size:20px;font-weight:900;color:${nextP.color};margin-top:2px;">${esc(nextP.name)}</div>
          ${b.throws.length ? `
            <div class="chip-wrap mt-1" style="justify-content:center;">
              ${b.throws.map(t => `<span class="pill num"><span class="dot" style="background:${getPlayer(t.playerId).color};"></span>${esc(getPlayer(t.playerId).name)}: ${t.label === "BULL" ? "BULL" : Math.round(t.r * 225) + "mm"}</span>`).join("")}
            </div>
          ` : ""}
        </div>
      </div>
      <div class="match-input-col">
        ${b.inputMode === "board"
          ? `<div class="board-wrap" id="bull-board-box"></div><div class="text-xs muted" style="text-align:center;">Tap &amp; hold to aim with the 2.6× magnifier.</div>`
          : `
            <div class="card" style="margin:0;">
              <div class="card-title"><span>Quick Distance Pick</span></div>
              <div class="grid-2">
                <button class="btn btn-primary" onclick="recordBullThrow(0.01, 'BULL')">Inner Bull (Red)</button>
                <button class="btn btn-amber" onclick="recordBullThrow(0.08, '25')">Outer Bull (Green)</button>
                <button class="btn" onclick="recordBullThrow(0.22, 'NEAR')">Close Single</button>
                <button class="btn" onclick="recordBullThrow(0.55, 'MID')">Mid Board</button>
              </div>
              <button class="btn btn-sm btn-block mt-2" onclick="recordBullThrow(0.95, 'OUT')">Far / Outside</button>
            </div>
          `}
      </div>
    </div>
  `;

  if (b.inputMode === "board") {
    const pins = b.throws.filter(t => typeof t.x === "number").map(t => ({
      x: t.x, y: t.y, color: getPlayer(t.playerId).color
    }));
    requestAnimationFrame(() => {
      mountInteractiveBoard(document.getElementById("bull-board-box"), {
        id: "bull-cv",
        pins,
        highlightTarget: { val: 25, mult: 2 },
        onThrow: (hit) => recordBullThrow(hit.r, hit.label === "BULL" ? "BULL" : hit.label, hit.x, hit.y)
      });
    });
  }
}

function launchFromBullUp() {
  const b = ui.bullUp;
  if (!b || !b.ordered) return;
  const { config, ordered, matchType, meta } = b;
  ui.bullUp = null;
  startX01Match(config, ordered, matchType, meta);
}

