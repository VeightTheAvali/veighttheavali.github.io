"use strict";

/* ============================================================================
   PDC-STYLE LEG WORM & MATCH REPLAY GRAPH
   ============================================================================ */

function extractMatchLegs(m) {
  if (!m || !Array.isArray(m.visits)) return [];
  const legs = [];
  const map = new Map();

  for (const v of m.visits) {
    const key = `${v.setNumber || 1}-${v.legNumber || 1}`;
    let leg = map.get(key);
    if (!leg) {
      leg = {
        key,
        setNumber: v.setNumber || 1,
        legNumber: v.legNumber || 1,
        visits: [],
        winnerId: null,
        checkoutScore: 0,
        starterId: v.playerId
      };
      map.set(key, leg);
      legs.push(leg);
    }
    leg.visits.push(v);
    if (v.isCheckout) {
      leg.winnerId = v.playerId;
      leg.checkoutScore = v.points || 0;
    }
  }

  // Enrich with legHistory metadata (breaks, darts) if available
  const hist = Array.isArray(m.legHistory) ? m.legHistory : [];
  legs.forEach((leg, idx) => {
    const h = hist[idx];
    if (h) {
      leg.isBreak = !!h.isBreak;
      if (!leg.winnerId && h.winnerId) leg.winnerId = h.winnerId;
      if (!leg.checkoutScore && h.checkoutScore) leg.checkoutScore = h.checkoutScore;
    }
  });
  return legs;
}

function openMatchReplaySheet(matchId, legIdx = 0) {
  const m = (state.completedMatches || []).find(x => x.id === matchId)
    || (state.savedMatches || []).find(x => x.id === matchId);
  if (!m) { toast("Match not found", "am"); return; }

  const legs = extractMatchLegs(m);
  if (!legs.length) { toast("No visits recorded for this match", "am"); return; }
  const safeIdx = Math.max(0, Math.min(legIdx, legs.length - 1));
  const leg = legs[safeIdx];
  const startScore = m.config?.startScore || 501;

  // Build per-player visit rounds for this leg
  const series = m.players.map(pl => {
    const info = getPlayer(pl.id);
    const pVisits = leg.visits.filter(v => v.playerId === pl.id);
    const pts = [{ visit: 0, score: startScore, pts: 0, isBust: false, isCheckout: false }];
    pVisits.forEach((v, i) => {
      pts.push({
        visit: i + 1,
        score: typeof v.scoreAfter === "number" ? v.scoreAfter : Math.max(0, pts[pts.length - 1].score - (v.isBust ? 0 : (v.points || 0))),
        pts: v.points || 0,
        isBust: !!v.isBust,
        isCheckout: !!v.isCheckout,
        darts: v.darts || []
      });
    });
    return { id: pl.id, name: info.name, color: info.color || "#71e3ed", points: pts };
  });

  const maxRounds = Math.max(1, ...series.map(s => s.points.length - 1));
  const legWinner = leg.winnerId ? getPlayer(leg.winnerId) : null;

  openSheet(`
    <div class="sheet-title">
      <span>📈 Leg Worm &amp; Replay</span>
      <div class="row" style="gap:5px;">
        ${typeof isAdminAccount === "function" && isAdminAccount() && typeof isRatedEloMatch === "function" && isRatedEloMatch(m) ? `<button class="btn btn-xs btn-amber" onclick="openAdminEloBreakdownSheet('${m.id}')">🛡️ Elo</button>` : ""}
        <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
      </div>
    </div>

    <div class="chip-wrap mb-2">
      ${legs.map((lg, i) => {
        const w = lg.winnerId ? getPlayer(lg.winnerId) : null;
        const label = m.config?.setsTarget > 1 ? `S${lg.setNumber}·L${lg.legNumber}` : `Leg ${i + 1}`;
        return `<button class="player-chip ${i === safeIdx ? "selected" : ""}" style="--p-accent:${w ? w.color : "var(--accent)"}; padding:4px 9px; font-size:11px;" onclick="openMatchReplaySheet('${m.id}', ${i})">
          ${w ? `<span class="dot" style="background:${w.color};"></span>` : ""}${label}${lg.isBreak ? ` <span style="color:var(--amber-text);font-weight:800;">B</span>` : ""}
        </button>`;
      }).join("")}
    </div>

    <div class="card">
      <div class="row-between mb-2">
        <div>
          <div class="fw-bold text-sm">
            ${m.config?.setsTarget > 1 ? `Set ${leg.setNumber}, Leg ${leg.legNumber}` : `Leg ${safeIdx + 1}`}
            ${leg.isBreak ? `<span class="pill pill-am" style="margin-left:5px;">BREAK</span>` : ""}
          </div>
          <div class="text-xs muted num">
            ${legWinner ? `Won by <strong style="color:${legWinner.color};">${esc(legWinner.name)}</strong>${leg.checkoutScore ? ` · CO ${leg.checkoutScore}` : ""}` : "In progress"}
          </div>
        </div>
        <div class="row" style="gap:8px;">
          ${series.map(s => `<span class="text-xs fw-bold" style="color:${s.color};">● ${esc(s.name)}</span>`).join("")}
        </div>
      </div>

      <div class="leg-worm-wrap">
        <canvas id="leg-worm-cv" class="leg-worm-canvas"></canvas>
      </div>
      <div class="row-between text-xs muted mt-1">
        <span>★ 180 · ○ 100+ · ◆ Checkout · × Bust</span>
        <span>Dashed line: 170 finish zone</span>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><span>Visit-by-Visit Breakdown</span><span class="pill num">${maxRounds} visits</span></div>
      <div class="table-wrap">
        <table class="tbl num">
          <thead>
            <tr>
              <th>#</th>
              ${series.map(s => `<th style="color:${s.color};">${esc(s.name)}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${Array.from({ length: maxRounds }, (_, idx) => {
              const r = idx + 1;
              return `<tr>
                <td class="muted">${r}</td>
                ${series.map(s => {
                  const pt = s.points[r];
                  if (!pt) return `<td class="muted">—</td>`;
                  const badge = pt.isCheckout
                    ? `<span class="pill pill-em" style="padding:0 5px;font-size:10px;">CO</span>`
                    : pt.isBust
                      ? `<span class="pill pill-cr" style="padding:0 5px;font-size:10px;">BUST</span>`
                      : pt.pts === 180
                        ? `<span class="pill pill-am" style="padding:0 5px;font-size:10px;">180</span>`
                        : pt.pts >= 100
                          ? `<span class="pill" style="padding:0 5px;font-size:10px;">${pt.pts >= 140 ? "140+" : "TON"}</span>`
                          : "";
                  return `<td><strong>${pt.isBust ? "0" : pt.pts}</strong> <span class="muted">→ ${pt.score}</span> ${badge}</td>`;
                }).join("")}
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `);

  requestAnimationFrame(() => drawLegWormCanvas("leg-worm-cv", series, startScore));
}

function drawLegWormCanvas(canvasId, series, startScore = 501) {
  const cv = document.getElementById(canvasId);
  if (!cv) return;
  const rect = cv.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(260, rect.width || 320);
  const H = Math.max(170, rect.height || 195);
  cv.width = W * dpr;
  cv.height = H * dpr;
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);

  const padL = 36, padR = 14, padT = 14, padB = 24;
  const cw = W - padL - padR;
  const ch = H - padT - padB;
  const maxX = Math.max(1, ...series.map(s => s.points.length - 1));

  const xOf = (v) => padL + (v / maxX) * cw;
  const yOf = (score) => padT + (1 - Math.max(0, Math.min(startScore, score)) / startScore) * ch;

  // Horizontal grid lines
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = 1;
  ctx.font = "500 10px 'DM Mono', monospace";
  ctx.fillStyle = "#8a94a6";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  const yTicks = startScore >= 501 ? [startScore, Math.round(startScore * 0.66), 170, 0] : [startScore, 170, 0];
  yTicks.forEach(val => {
    if (val > startScore) return;
    const y = yOf(val);
    ctx.save();
    if (val === 170) {
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(224,185,77,0.35)";
      ctx.fillStyle = "#e0b94d";
    }
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillText(String(val), padL - 6, y);
    ctx.restore();
  });

  // X-axis visit labels
  ctx.fillStyle = "#8a94a6";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const stepX = maxX > 10 ? Math.ceil(maxX / 6) : 1;
  for (let v = 0; v <= maxX; v += stepX) {
    ctx.fillText(v === 0 ? "0" : `V${v}`, xOf(v), H - padB + 6);
  }
  if (maxX % stepX !== 0) {
    ctx.fillText(`V${maxX}`, xOf(maxX), H - padB + 6);
  }

  // Draw each player's worm line
  series.forEach(s => {
    if (s.points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    s.points.forEach((pt, idx) => {
      const x = xOf(pt.visit);
      const y = yOf(pt.score);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Event markers
    s.points.forEach((pt, idx) => {
      if (idx === 0) return;
      const x = xOf(pt.visit);
      const y = yOf(pt.score);
      if (pt.isCheckout) {
        ctx.fillStyle = "#48d597";
        ctx.beginPath();
        ctx.moveTo(x, y - 5.5);
        ctx.lineTo(x + 5.5, y);
        ctx.lineTo(x, y + 5.5);
        ctx.lineTo(x - 5.5, y);
        ctx.closePath();
        ctx.fill();
      } else if (pt.isBust) {
        ctx.strokeStyle = "#f46873";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 3.5, y - 3.5);
        ctx.lineTo(x + 3.5, y + 3.5);
        ctx.moveTo(x + 3.5, y - 3.5);
        ctx.lineTo(x - 3.5, y + 3.5);
        ctx.stroke();
      } else if (pt.pts === 180) {
        ctx.fillStyle = "#e0b94d";
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.pts >= 100) {
        ctx.fillStyle = "#0b0e14";
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    });
    ctx.restore();
  });
}
