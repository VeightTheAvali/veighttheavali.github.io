"use strict";

/* 14. Live Match Stats Sheet */
function openLiveStatsSheet(focusPid = null) {
  const m = getActiveMatch();
  if (!m) return;
  if (focusPid) ui.liveStatsPlayerId = focusPid;
  if (!ui.liveStatsPlayerId || !m.players.some(p => p.id === ui.liveStatsPlayerId)) {
    ui.liveStatsPlayerId = m.players[m.currentTurnIndex].id;
  }
  const stats = computeMatchStats(m);
  const pid = ui.liveStatsPlayerId;
  const st = stats[pid];
  const pInfo = getPlayer(pid);
  const tab = ui.liveStatsTab;

  let content = "";
  const heatS = window.innerWidth >= 680 ? 340 : Math.min(260, Math.max(200, window.innerWidth - 76));
  if (tab === "overview") {
    content = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-lbl">Match 3-Dart Avg</div><div class="kpi-val num" style="color:${pInfo.color};">${st.avg3.toFixed(1)}</div><div class="kpi-sub num">1-Dart: ${st.avg1.toFixed(1)}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Current Leg Avg</div><div class="kpi-val num">${st.legAvg.toFixed(1)}</div><div class="kpi-sub num">${st.legPts} pts · ${st.legDarts}d</div></div>
        ${m.config.setsTarget > 1 ? `<div class="kpi-card"><div class="kpi-lbl">Current Set Avg</div><div class="kpi-val num">${st.setAvg.toFixed(1)}</div><div class="kpi-sub num">${st.setPts} pts · ${st.setDarts}d</div></div>` : ""}
        <div class="kpi-card"><div class="kpi-lbl">First 9-Dart Avg</div><div class="kpi-val num">${st.first9Avg.toFixed(1)}</div><div class="kpi-sub">Opening 9 darts/leg</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Last Leg Avg</div><div class="kpi-val num">${st.lastLegAvg ? st.lastLegAvg.toFixed(1) : "—"}</div><div class="kpi-sub">Best Leg: ${st.bestLegAvg ? st.bestLegAvg.toFixed(1) : "—"}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Scoring Avg</div><div class="kpi-val num">${st.powerAvg.toFixed(1)}</div><div class="kpi-sub">Excl. checkouts</div></div>
      </div>
    `;
  } else if (tab === "scoring") {
    content = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-lbl">Highest Visit</div><div class="kpi-val num" style="color:var(--amber-text);">${st.highVisit}</div><div class="kpi-sub num">Total: ${st.pts} pts / ${st.dts}d</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Busts</div><div class="kpi-val num" style="color:var(--crimson-text);">${st.busts}</div><div class="kpi-sub num">Misses (logged): ${st.misses}</div></div>
      </div>
      <div class="card" style="padding:10px;">
        <div class="card-title"><span>Scoring Bands</span></div>
        <div class="grid-3 num" style="text-align:center;">
          <div class="kpi-card"><div class="kpi-lbl">180s</div><div class="fw-black" style="font-size:18px;color:var(--amber-text);">${st.c180}</div></div>
          <div class="kpi-card"><div class="kpi-lbl">171+</div><div class="fw-black" style="font-size:18px;">${st.c171}</div></div>
          <div class="kpi-card"><div class="kpi-lbl">140+</div><div class="fw-black" style="font-size:18px;color:var(--emerald-text);">${st.c140}</div></div>
          <div class="kpi-card"><div class="kpi-lbl">100+</div><div class="fw-black" style="font-size:18px;color:var(--sky);">${st.c100}</div></div>
          <div class="kpi-card"><div class="kpi-lbl">80–99</div><div class="fw-black" style="font-size:18px;">${st.c80}</div></div>
          <div class="kpi-card"><div class="kpi-lbl">60–79</div><div class="fw-black" style="font-size:18px;">${st.c60}</div></div>
        </div>
      </div>
      <div class="card" style="padding:10px;">
        <div class="card-title"><span>Individual Darts (Dart / Board)</span></div>
        <div class="grid-4 num" style="text-align:center;">
          <div><div class="text-xs muted">Trebles</div><div class="fw-black">${st.trebles}</div></div>
          <div><div class="text-xs muted">T20s</div><div class="fw-black" style="color:var(--amber-text);">${st.t20s}</div></div>
          <div><div class="text-xs muted">Doubles</div><div class="fw-black" style="color:var(--emerald-text);">${st.doubles}</div></div>
          <div><div class="text-xs muted">Bulls</div><div class="fw-black">${st.bulls}</div></div>
        </div>
      </div>
      <div class="card" style="padding:10px;">
        <div class="card-title"><span>Recent Visits</span></div>
        <div class="chip-wrap num">
          ${st.recentVisits.length ? st.recentVisits.map(v => `<span class="pill ${v.isCheckout ? "pill-em" : v.isBust ? "pill-cr" : v.points >= 100 ? "pill-am" : ""}">${v.isBust ? "BUST" : v.points}${v.isCheckout ? " ✓" : ""}</span>`).join("") : `<span class="muted text-xs">No visits yet</span>`}
        </div>
      </div>
    `;
  } else if (tab === "co") {
    content = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-lbl">Checkout %</div><div class="kpi-val num" style="color:var(--amber-text);">${st.coPct.toFixed(1)}%</div><div class="kpi-sub num">${st.coHits} / ${st.coAtt} attempts</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Highest Checkout</div><div class="kpi-val num" style="color:var(--emerald-text);">${st.highCo || "—"}</div><div class="kpi-sub num">${st.highCoRoute || "Ton+ COs: " + st.tonPlusCo}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Best / Worst Leg</div><div class="kpi-val num">${st.bestLegDarts || "—"} / ${st.worstLegDarts || "—"}d</div><div class="kpi-sub num">Avg: ${st.avgLegDarts ? st.avgLegDarts.toFixed(1) + "d" : "—"}</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Holds / Breaks</div><div class="kpi-val num">${st.holds}H / ${st.breaks}B</div><div class="kpi-sub num">Missed Doubles: ${st.missedDoubles}</div></div>
      </div>
    `;
  } else if (tab === "legs") {
    content = m.legHistory.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Leg</th><th>Winner</th><th>Started</th><th class="r">CO</th><th class="r">Darts</th></tr></thead>
          <tbody>
            ${m.legHistory.map(lh => {
              const w = getPlayer(lh.winnerId);
              const s = getPlayer(lh.starterId);
              return `<tr>
                <td class="num">${m.config.setsTarget > 1 ? `S${lh.setNumber} ` : ""}L${lh.legNumber}</td>
                <td><span class="dot" style="background:${w.color};margin-right:4px;"></span><strong>${esc(w.name)}</strong> ${lh.isBreak ? `<span class="brk-tag">BRK</span>` : ""}</td>
                <td class="muted">${esc(s.name)}</td>
                <td class="r num">${lh.checkoutScore}</td>
                <td class="r num">${lh.darts}d</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    ` : `<div class="muted text-sm" style="text-align:center;padding:24px;">No completed legs yet.</div>`;
  } else {
    content = `
      <div style="display:flex;justify-content:center;padding:6px 0;">
        <canvas id="live-heat-cv" style="width:${heatS}px;height:${heatS}px;"></canvas>
      </div>
      <div class="text-xs muted" style="text-align:center;">${st.heatPoints.length} dartboard throws logged in this match for ${esc(pInfo.name)}.</div>
    `;
  }

  openSheet(`
    <div class="sheet-title"><span>Live Match Stats</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="chip-wrap mb-2">
      ${m.players.map(pl => {
        const info = getPlayer(pl.id);
        return `<button class="player-chip ${pl.id === pid ? "selected" : ""}" style="--p-accent:${info.color};" onclick="ui.liveStatsPlayerId='${pl.id}'; openLiveStatsSheet('${pl.id}');"><span class="dot" style="background:${info.color};"></span>${esc(info.name)}</button>`;
      }).join("")}
    </div>
    <div class="seg mb-2">
      ${[["overview", "Overview"], ["scoring", "Scoring"], ["co", "CO/Legs"], ["legs", "Log"], ["heat", "Heat"]].map(([k, lbl]) =>
        `<button class="seg-btn ${tab === k ? "active-em" : ""}" onclick="ui.liveStatsTab='${k}'; openLiveStatsSheet('${pid}');">${lbl}</button>`
      ).join("")}
    </div>
    ${content}
  `);

  if (tab === "heat") {
    requestAnimationFrame(() => {
      const cv = document.getElementById("live-heat-cv");
      if (!cv) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = heatS * dpr; cv.height = heatS * dpr;
      const ctx = cv.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawDartboardVector(ctx, heatS / 2, heatS / 2, heatS / 2, { heatPoints: st.heatPoints });
    });
  }
}

