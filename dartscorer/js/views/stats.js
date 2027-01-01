"use strict";

/* 17. Stats, Trends, H2H & Match Cards */
function drawLineChartCanvas(canvasId, series, opts = {}) {
  const cv = document.getElementById(canvasId);
  if (!cv) return;
  const rect = cv.getBoundingClientRect();
  const W = Math.max(260, Math.floor(rect.width || 320));
  const H = 170;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const allVals = series.flatMap(s => s.values);
  if (!allVals.length) {
    ctx.fillStyle = "#687181";
    ctx.font = "500 12px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Play a match to see trends", W / 2, H / 2);
    return;
  }

  const padL = 34, padR = 14, padT = 16, padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const minV = opts.minY !== undefined ? opts.minY : Math.max(0, Math.floor(Math.min(...allVals) * 0.85));
  const maxV = opts.maxY !== undefined ? opts.maxY : Math.max(minV + 10, Math.ceil(Math.max(...allVals) * 1.12));

  // Grid lines
  ctx.strokeStyle = "rgba(37, 43, 55, 0.85)";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#687181";
  ctx.font = "500 10px 'DM Mono', monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const y = padT + plotH * (1 - frac);
    const val = minV + (maxV - minV) * frac;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillText(Math.round(val) + (opts.suffix || ""), padL - 6, y);
  }

  // Draw each series
  series.forEach(s => {
    const vals = s.values;
    if (!vals.length) return;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    vals.forEach((v, idx) => {
      const x = vals.length === 1 ? padL + plotW / 2 : padL + (idx / (vals.length - 1)) * plotW;
      const y = padT + plotH * (1 - (v - minV) / (maxV - minV));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points
    vals.forEach((v, idx) => {
      const x = vals.length === 1 ? padL + plotW / 2 : padL + (idx / (vals.length - 1)) * plotW;
      const y = padT + plotH * (1 - (v - minV) / (maxV - minV));
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.strokeStyle = "#0b0e14";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
  });

  // X labels
  const nPts = series[0].values.length;
  ctx.fillStyle = "#687181";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  if (nPts > 0) {
    ctx.fillText("M1", padL, H - 15);
    if (nPts > 1) ctx.fillText("M" + nPts, W - padR, H - 15);
  }
}

function loadCardAvatarImage(dataUrl) {
  return new Promise((resolve) => {
    const safe = typeof safeAvatarDataUrl === "function" ? safeAvatarDataUrl(dataUrl) : "";
    if (!safe) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = safe;
  });
}

function drawCardAvatarCircle(ctx, cx, cy, r, info, img, av) {
  const col = typeof safeHexColor === "function" ? safeHexColor(info?.color, "#71e3ed") : (info?.color || "#71e3ed");
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#111620";
  ctx.fill();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  } else if (av && av.emoji) {
    ctx.fillStyle = "#e8edf5";
    ctx.font = `700 ${Math.round(r * 1.05)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(av.emoji, cx, cy + 2);
  } else {
    const mono = String(info?.name || "P").trim().slice(0, 2).toUpperCase();
    ctx.fillStyle = col;
    ctx.font = `800 ${Math.round(r * 0.78)}px Manrope, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(mono, cx, cy + 2);
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = col;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function drawMiniLegWormOnCard(ctx, m, x, y, w, h) {
  if (typeof extractMatchLegs !== "function") return;
  const legs = extractMatchLegs(m);
  if (!legs.length) return;
  const leg = legs[legs.length - 1];
  const startScore = m.config?.startScore || 501;

  const series = m.players.slice(0, 2).map(pl => {
    const info = getPlayer(pl.id);
    const pVisits = leg.visits.filter(v => v.playerId === pl.id);
    const pts = [{ visit: 0, score: startScore, pts: 0, isBust: false, isCheckout: false }];
    pVisits.forEach((v, i) => {
      pts.push({
        visit: i + 1,
        score: typeof v.scoreAfter === "number" ? v.scoreAfter : Math.max(0, pts[pts.length - 1].score - (v.isBust ? 0 : (v.points || 0))),
        pts: v.points || 0,
        isBust: !!v.isBust,
        isCheckout: !!v.isCheckout
      });
    });
    return { color: info.color || "#71e3ed", points: pts };
  });

  // Panel background
  ctx.save();
  ctx.fillStyle = "#101520";
  ctx.strokeStyle = "#252b37";
  ctx.lineWidth = 2;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  // Title strip
  const legW = leg.winnerId ? getPlayer(leg.winnerId) : null;
  ctx.fillStyle = "#929baa";
  ctx.font = "600 16px 'DM Mono', monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`DECIDING LEG WORM · LEG ${legs.length}${leg.isBreak ? " · BREAK" : ""}`, x + 22, y + 32);
  if (legW) {
    ctx.fillStyle = legW.color || "#71e3ed";
    ctx.textAlign = "right";
    ctx.fillText(`${legW.name.toUpperCase()}${leg.checkoutScore ? " · CO " + leg.checkoutScore : ""}`, x + w - 22, y + 32);
  }

  const padL = 62, padR = 26, padT = 52, padB = 26;
  const cw = w - padL - padR;
  const ch = h - padT - padB;
  const maxX = Math.max(1, ...series.map(s => s.points.length - 1));
  const xOf = (v) => x + padL + (v / maxX) * cw;
  const yOf = (sc) => y + padT + (1 - Math.max(0, Math.min(startScore, sc)) / startScore) * ch;

  // Grid + 170 finish zone
  ctx.font = "500 14px 'DM Mono', monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  [startScore, 170, 0].forEach(val => {
    if (val > startScore) return;
    const yy = yOf(val);
    ctx.save();
    if (val === 170) {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(224,185,77,0.45)";
      ctx.fillStyle = "#e0b94d";
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.fillStyle = "#687181";
    }
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + padL, yy);
    ctx.lineTo(x + w - padR, yy);
    ctx.stroke();
    ctx.fillText(String(val), x + padL - 10, yy);
    ctx.restore();
  });

  // Lines & markers
  series.forEach(s => {
    if (s.points.length < 2) return;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    s.points.forEach((pt, idx) => {
      const px = xOf(pt.visit), py = yOf(pt.score);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    s.points.forEach((pt, idx) => {
      if (idx === 0) return;
      const px = xOf(pt.visit), py = yOf(pt.score);
      if (pt.isCheckout) {
        ctx.fillStyle = "#48d597";
        ctx.beginPath();
        ctx.moveTo(px, py - 8); ctx.lineTo(px + 8, py); ctx.lineTo(px, py + 8); ctx.lineTo(px - 8, py);
        ctx.closePath(); ctx.fill();
      } else if (pt.pts === 180) {
        ctx.fillStyle = "#e0b94d";
        ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill();
      } else if (pt.pts >= 100) {
        ctx.fillStyle = "#0b0e14"; ctx.strokeStyle = s.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    });
  });
  ctx.restore();
}

async function generateMatchCardCanvas(m) {
  const hasWorm = m.players.length === 2 && typeof extractMatchLegs === "function" && extractMatchLegs(m).length > 0;
  const W = 1080, H = hasWorm ? 1480 : 1280;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");

  // Midnight slate scorecard background
  ctx.fillStyle = "#0b0e14";
  ctx.fillRect(0, 0, W, H);

  // Top cyan accent rule (or venue accent)
  const activeVenue = typeof getActiveVenue === "function" ? getActiveVenue() : null;
  ctx.fillStyle = activeVenue?.accent ? safeHexColor(activeVenue.accent, "#71e3ed") : "#71e3ed";
  ctx.fillRect(0, 0, W, 10);

  // Outer hairline frame
  ctx.strokeStyle = "#252b37";
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 40, W - 72, H - 80);

  // Header
  ctx.fillStyle = "#e8edf5";
  ctx.font = "800 34px Manrope, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(activeVenue?.name ? activeVenue.name.slice(0, 24) : "Veight.", 72, 104);

  const dateStr = new Date(m.completedAt || m.createdAt).toLocaleDateString();
  const outLbl = m.config.outMode === "straight" ? "STRAIGHT OUT" : m.config.outMode === "master" ? "MASTER OUT" : "DOUBLE OUT";
  ctx.fillStyle = "#929baa";
  ctx.font = "500 20px 'DM Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${m.config.startScore} · ${outLbl} · ${dateStr}`, W - 72, 104);

  // Divider
  ctx.fillStyle = "#252b37";
  ctx.fillRect(72, 128, W - 144, 1);

  const stats = computeMatchStats(m);
  const wInfo = getPlayer(m.winnerId);
  const hasSets = m.config.setsTarget > 1;
  const eloDelta = typeof getMatchEloDelta === "function" ? getMatchEloDelta(m.id) : null;

  // Result tag
  ctx.textAlign = "center";
  ctx.fillStyle = "#9c85ff";
  ctx.font = "500 20px 'DM Mono', monospace";
  ctx.fillText(m.globalEloDelta ? "OFFICIAL GLOBAL RATED MATCH" : "FINAL RESULT", W / 2, 178);

  const pA = m.players[0], pB = m.players[1] || null;
  const iA = getPlayer(pA.id), iB = pB ? getPlayer(pB.id) : null;

  if (m.players.length === 2 && pB) {
    const scoreA = hasSets ? pA.setsWon : pA.legsWon;
    const scoreB = hasSets ? pB.setsWon : pB.legsWon;

    // Load custom avatars
    const avA = typeof getResolvedAvatar === "function" ? getResolvedAvatar(iA) : { dataUrl: "", emoji: "" };
    const avB = typeof getResolvedAvatar === "function" ? getResolvedAvatar(iB) : { dataUrl: "", emoji: "" };
    const [imgA, imgB] = await Promise.all([loadCardAvatarImage(avA.dataUrl), loadCardAvatarImage(avB.dataUrl)]);

    drawCardAvatarCircle(ctx, 114, 256, 42, iA, imgA, avA);
    drawCardAvatarCircle(ctx, W - 114, 256, 42, iB, imgB, avB);

    ctx.fillStyle = iA.color;
    ctx.font = "800 36px Manrope, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(((iA.flag ? iA.flag + " " : "") + iA.name.slice(0, 12)).toUpperCase(), 172, 254);

    ctx.fillStyle = iB.color;
    ctx.textAlign = "right";
    ctx.fillText((iB.name.slice(0, 12) + (iB.flag ? " " + iB.flag : "")).toUpperCase(), W - 172, 254);

    // Elo sub-line under each name
    const drawEloSub = (pid, align, xPos) => {
      const ed = eloDelta?.[pid];
      if (!ed) return;
      const cur = typeof getPlayerElo === "function" ? getPlayerElo(pid) : null;
      const hideUnranked = cur?.provisional && !(typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo());
      ctx.font = "600 18px 'DM Mono', monospace";
      ctx.textAlign = align;
      if (hideUnranked) {
        ctx.fillStyle = "#929baa";
        ctx.fillText("UNRANKED PLACEMENT", xPos, 286);
      } else {
        const sign = ed.delta > 0 ? "+" : "";
        ctx.fillStyle = ed.delta >= 0 ? "#48d597" : "#f46873";
        ctx.fillText(`ELO ${ed.after} (${sign}${ed.delta})`, xPos, 286);
      }
    };
    drawEloSub(pA.id, "left", 172);
    drawEloSub(pB.id, "right", W - 172);

    ctx.fillStyle = "#e8edf5";
    ctx.font = "800 124px Manrope, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${scoreA} – ${scoreB}`, W / 2, 412);

    ctx.fillStyle = "#929baa";
    ctx.font = "500 18px 'DM Mono', monospace";
    ctx.fillText(hasSets ? "SETS" : "LEGS", W / 2, 448);

    const sA = stats[pA.id], sB = stats[pB.id];
    const rows = [
      ["3-DART AVG", sA.avg3.toFixed(1), sB.avg3.toFixed(1), sA.avg3, sB.avg3],
      ["FIRST 9", sA.first9Avg.toFixed(1), sB.first9Avg.toFixed(1), sA.first9Avg, sB.first9Avg],
      ["CHECKOUT %", `${sA.coPct.toFixed(0)}% (${sA.coHits}/${sA.coAtt})`, `${sB.coPct.toFixed(0)}% (${sB.coHits}/${sB.coAtt})`, sA.coPct, sB.coPct],
      ["HIGH FINISH", String(sA.highCo || "-"), String(sB.highCo || "-"), sA.highCo, sB.highCo],
      ["180 / 140+ / 100+", `${sA.c180} / ${sA.c140} / ${sA.c100}`, `${sB.c180} / ${sB.c140} / ${sB.c100}`, sA.c100, sB.c100],
      ["BEST LEG", sA.bestLegDarts ? sA.bestLegDarts + "d" : "-", sB.bestLegDarts ? sB.bestLegDarts + "d" : "-", sA.bestLegDarts ? 1000 / sA.bestLegDarts : 0, sB.bestLegDarts ? 1000 / sB.bestLegDarts : 0],
      ["HOLDS / BREAKS", `${sA.holds}H / ${sA.breaks}B`, `${sB.holds}H / ${sB.breaks}B`, sA.holds + sA.breaks, sB.holds + sB.breaks]
    ];

    let y = 516;
    rows.forEach(([lbl, d1, d2, v1, v2]) => {
      ctx.fillStyle = "#252b37";
      ctx.fillRect(72, y + 34, W - 144, 1);

      ctx.font = "800 30px Manrope, sans-serif";
      ctx.fillStyle = iA.color;
      ctx.textAlign = "left";
      ctx.fillText(d1, 88, y + 6);
      ctx.fillStyle = iB.color;
      ctx.textAlign = "right";
      ctx.fillText(d2, W - 88, y + 6);
      ctx.fillStyle = "#929baa";
      ctx.font = "500 17px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(lbl, W / 2, y + 4);

      const mx = Math.max(0.01, v1, v2);
      const bw = (W - 220) / 2;
      ctx.fillStyle = "#161c28";
      ctx.fillRect(88, y + 19, bw - 8, 5);
      ctx.fillRect(W / 2 + 8, y + 19, bw - 8, 5);
      ctx.fillStyle = iA.color;
      const w1 = (v1 / mx) * (bw - 8);
      ctx.fillRect(88 + (bw - 8 - w1), y + 19, w1, 5);
      ctx.fillStyle = iB.color;
      ctx.fillRect(W / 2 + 8, y + 19, (v2 / mx) * (bw - 8), 5);

      y += 78;
    });

    if (hasWorm) {
      drawMiniLegWormOnCard(ctx, m, 72, y + 12, W - 144, 270);
    }
  } else {
    ctx.fillStyle = wInfo.color;
    ctx.font = "800 62px Manrope, sans-serif";
    ctx.fillText(wInfo.name.toUpperCase(), W / 2, 290);
    let y = 410;
    m.players.forEach(pl => {
      const info = getPlayer(pl.id), st = stats[pl.id];
      ctx.fillStyle = "#111620";
      ctx.fillRect(72, y - 36, W - 144, 80);
      ctx.textAlign = "left";
      ctx.fillStyle = info.color;
      ctx.font = "800 32px Manrope, sans-serif";
      ctx.fillText(info.name.toUpperCase(), 96, y + 12);
      ctx.textAlign = "right";
      ctx.fillStyle = "#e8edf5";
      ctx.font = "600 24px 'DM Sans', sans-serif";
      ctx.fillText(`3DA ${st.avg3.toFixed(1)} · CO ${st.coPct.toFixed(0)}% · ${pl.legsWon}L`, W - 96, y + 12);
      y += 96;
    });
  }

  // Footer
  ctx.fillStyle = "#687181";
  ctx.font = "500 18px 'DM Mono', monospace";
  ctx.textAlign = "center";
  ctx.fillText(activeVenue?.name ? `${activeVenue.name.toUpperCase()} · POWERED BY VEIGHT DARTS` : "VEIGHT · DARTS", W / 2, H - 64);

  return cv;
}

async function openMatchCardSheet(matchId) {
  const m = state.completedMatches.find(x => x.id === matchId);
  if (!m) { toast("Match not found", "am"); return; }
  const cv = await generateMatchCardCanvas(m);
  const dataUrl = cv.toDataURL("image/png");
  window.__lastCardUrl = dataUrl;
  window.__lastCardName = `ochepro-match-${new Date(m.completedAt || m.createdAt).toISOString().slice(0, 10)}.png`;

  openSheet(`
    <div class="sheet-title"><span>Match Card</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div style="border-radius:8px;overflow:hidden;border:1px solid var(--border);margin-bottom:10px;background:var(--bg);display:flex;justify-content:center;">
      <img src="${dataUrl}" alt="Match Summary Card" style="max-height:58dvh;width:auto;max-width:100%;height:auto;display:block;object-fit:contain;">
    </div>
    <div class="grid-2">
      <button class="btn btn-primary" onclick="downloadMatchCardPNG()">${uiIcon("download", 14)} Download</button>
      <button class="btn btn-amber" onclick="shareMatchCardNative()">${uiIcon("share", 14)} Share</button>
    </div>
  `);
}

function downloadMatchCardPNG() {
  if (!window.__lastCardUrl) return;
  const a = document.createElement("a");
  a.href = window.__lastCardUrl;
  a.download = window.__lastCardName || "ochepro-match.png";
  a.click();
  toast("Match card downloaded", "em");
}

async function shareMatchCardNative() {
  if (!window.__lastCardUrl) return;
  try {
    if (navigator.share && navigator.canShare) {
      const res = await fetch(window.__lastCardUrl);
      const blob = await res.blob();
      const file = new File([blob], window.__lastCardName || "ochepro-match.png", { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "OchePro Match Result", files: [file] });
        return;
      }
    }
  } catch (_) {}
  downloadMatchCardPNG();
}

// "All Players" leaves DartBot & Ghost out of the numbers
function humanIds(m) {
  return m.players.map(p => p.id).filter(id => !String(id).startsWith("bot_") && !String(id).startsWith("ghost::"));
}

function renderStatsTab() {
  const f = ui.stats;
  const now = Date.now();
  const cutoff = f.timeframe === "7d" ? now - 7 * 86400000 : f.timeframe === "30d" ? now - 30 * 86400000 : f.timeframe === "90d" ? now - 90 * 86400000 : 0;

  const matches = state.completedMatches.filter(m => {
    if (f.matchType !== "all" && m.matchType !== f.matchType) return false;
    if (f.startScore !== "all" && String(m.config.startScore) !== f.startScore) return false;
    if (f.outMode !== "all" && m.config.outMode !== f.outMode) return false;
    if (cutoff && (m.completedAt || m.createdAt) < cutoff) return false;
    if (f.playerId !== "all") {
      const inMatch = m.players.some(p => p.id === f.playerId || (Array.isArray(p.memberIds) && p.memberIds.includes(f.playerId)));
      if (!inMatch) return false;
    }
    return true;
  });

  const playedTeams = (state.archivedPlayers || []).filter(p =>
    p.isTeam && state.completedMatches.some(m => m.players.some(x => x.id === p.id))
  );

  const body = document.getElementById("shell-body");
  const subTabsHTML = `
    <div class="seg mb-2">
      <button class="seg-btn ${f.subTab === "overview" ? "active-em" : ""}" onclick="ui.stats.subTab='overview'; render();">Overview</button>
      <button class="seg-btn ${f.subTab === "coach" ? "active-em" : ""}" onclick="ui.stats.subTab='coach'; render();">Coach</button>
      <button class="seg-btn ${f.subTab === "trends" ? "active-em" : ""}" onclick="ui.stats.subTab='trends'; render();">Trends</button>
      <button class="seg-btn ${f.subTab === "h2h" ? "active-em" : ""}" onclick="ui.stats.subTab='h2h'; render();">H2H</button>
      <button class="seg-btn ${f.subTab === "heatmap" ? "active-em" : ""}" onclick="ui.stats.subTab='heatmap'; render();">Heat</button>
      <button class="seg-btn ${f.subTab === "cricket" ? "active-am" : ""}" onclick="ui.stats.subTab='cricket'; render();">Cricket</button>
    </div>
  `;

  if (f.subTab === "cricket") {
    const crkAll = (state.completedCricketMatches || []).filter(cm => {
      if (cutoff && (cm.completedAt || cm.createdAt) < cutoff) return false;
      if (f.playerId !== "all" && !cm.players.some(p => p.id === f.playerId)) return false;
      return true;
    });
    let cPlayed = 0, cWon = 0, cMarks = 0, cDarts = 0, cHighPts = 0;
    crkAll.forEach(cm => {
      const targetPids = f.playerId === "all" ? cm.players.map(p => p.id) : [f.playerId];
      targetPids.forEach(pid => {
        const pr = cm.players.find(p => p.id === pid);
        if (!pr) return;
        cPlayed++;
        if (cm.winnerId === pid) cWon++;
        cMarks += pr.totalMarks || 0;
        cDarts += pr.totalDarts || 0;
        if ((pr.points || 0) > cHighPts) cHighPts = pr.points;
      });
    });
    const avgMpr = cDarts ? ((cMarks / cDarts) * 3).toFixed(2) : "0.00";
    body.innerHTML = `
      ${subTabsHTML}
      <div class="card" style="padding:10px;">
        <select class="select" onchange="ui.stats.playerId=this.value; render();">
          <option value="all" ${f.playerId === "all" ? "selected" : ""}>All Players</option>
          ${state.players.map(p => `<option value="${p.id}" ${f.playerId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-lbl">Avg MPR</div><div class="kpi-val num" style="color:var(--amber-text);">${avgMpr}</div><div class="kpi-sub num">${cMarks} marks</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Win Rate</div><div class="kpi-val num">${cPlayed ? Math.round((cWon / cPlayed) * 100) : 0}%</div><div class="kpi-sub num">${cWon}/${cPlayed} matches</div></div>
        <div class="kpi-card"><div class="kpi-lbl">High Points</div><div class="kpi-val num">${cHighPts}</div><div class="kpi-sub">Single match</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Darts Logged</div><div class="kpi-val num">${cDarts}</div><div class="kpi-sub">Cricket total</div></div>
      </div>
      <div class="card">
        <div class="card-title"><span>Recent Cricket Matches</span><span class="pill num">${crkAll.length}</span></div>
        ${crkAll.length ? crkAll.slice(0, 15).map(cm => {
          const w = getPlayer(cm.winnerId);
          const names = cm.players.map(p => esc(getPlayer(p.id).name)).join(" vs ");
          const vLbl = cm.config?.variant === "cutthroat" ? "Cut-Throat" : "Standard";
          const scoreLine = cm.players.map(p => `${p.points}p`).join(" – ");
          return `
            <div class="order-item">
              <div style="min-width:0; flex:1;">
                <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${names}</div>
                <div class="text-xs muted num">${esc(w.name)} · ${scoreLine} · ${vLbl}</div>
              </div>
              <button class="btn btn-xs btn-ghost" onclick="startCricketRematch('${cm.id}')" title="Rematch">${uiIcon("repeat", 13)}</button>
            </div>
          `;
        }).join("") : `<div class="text-xs muted">No completed Cricket matches yet.</div>`}
      </div>
    `;
    return;
  }

  if (f.subTab === "coach") {
    if (typeof analyzeCheckoutWeaknesses !== "function") {
      body.innerHTML = `
        ${subTabsHTML}
        <div class="card" style="text-align:center; padding:22px 14px;">
          <div class="fw-bold mb-1">Updating Coach module…</div>
          <div class="text-xs muted mb-2">Your browser loaded a cached page without the new Coach script. Reload once to finish updating.</div>
          <button class="btn btn-sm btn-primary" onclick="location.reload()">Reload Now</button>
        </div>
      `;
      return;
    }
    const pid = f.playerId === "all" ? (state.players[0]?.id || "all") : f.playerId;
    const weak = analyzeCheckoutWeaknesses(pid);
    const clutch = computeClutchAnalytics(pid);
    const disp = typeof analyze2DDispersion === "function" ? analyze2DDispersion(pid) : { enough: false, sampleCount: 0 };
    const badges = computePlayerBadges(pid);
    const streak = computeActivityStreakDays(pid);
    const unlockedCount = badges.filter(b => b.unlocked).length;
    const trainTarget = weak.weakestDouble ? weak.weakestDouble.label : "D16";

    body.innerHTML = `
      ${subTabsHTML}
      <div class="card" style="padding:10px;">
        <select class="select" onchange="ui.stats.playerId=this.value; render();">
          ${state.players.map(p => `<option value="${p.id}" ${pid === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select>
      </div>
      <div class="tab-grid">
        <div class="card">
          <div class="card-title"><span>Checkout Weakness Coach</span><span class="pill pill-am">AI Drill</span></div>
          ${weak.weakestDouble ? `
            <div class="text-sm mb-2">
              Weakest double: <strong style="color:var(--crimson-text);">${esc(weak.weakestDouble.label)} (${weak.weakestDouble.pct.toFixed(0)}%, ${weak.weakestDouble.hits}/${weak.weakestDouble.att})</strong>
              ${weak.strongestDouble ? `<br>Strongest: <strong style="color:var(--accent);">${esc(weak.strongestDouble.label)} (${weak.strongestDouble.pct.toFixed(0)}%)</strong>` : ""}
            </div>
          ` : `<div class="text-xs muted mb-2">Play matches using Dart-by-Dart or Board mode to track exact double hit rates.</div>`}
          ${weak.bogeyBand ? `<div class="text-xs muted mb-2">Bogey finish zone: <strong style="color:var(--amber-text);">${weak.bogeyBand.key} (${weak.bogeyBand.pct.toFixed(0)}% CO)</strong></div>` : ""}
          <div class="grid-3 mb-2">
            ${weak.bands.filter(b => b.att > 0).slice(0, 3).map(b => `
              <div class="kpi-card" style="text-align:center;">
                <div class="kpi-lbl">${b.key}</div>
                <div class="fw-black num" style="font-size:17px;color:${b.pct < 25 ? "var(--crimson-text)" : "var(--accent)"};">${b.pct.toFixed(0)}%</div>
                <div class="text-xs muted num">${b.hits}/${b.att}</div>
              </div>
            `).join("")}
          </div>
          <div class="grid-2">
            <button class="btn btn-sm btn-primary" onclick="launchWeaknessDrill('${pid}','${esc(trainTarget)}')">Train ${esc(trainTarget)}</button>
            <button class="btn btn-sm" onclick="launchWeaknessDrill('${pid}','c121')">121 Checkouts</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>Clutch &amp; Pressure Analytics</span><span class="pill pill-sky">Pro</span></div>
          <div class="kpi-grid" style="margin-bottom:0;">
            <div class="kpi-card">
              <div class="kpi-lbl">Deciding Legs</div>
              <div class="kpi-val num" style="color:var(--accent);">${clutch.deciderPct !== null ? clutch.deciderPct.toFixed(0) + "%" : "—"}</div>
              <div class="kpi-sub num">${clutch.decidersWon}/${clutch.decidersPlayed} won</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-lbl">Last-Dart CO%</div>
              <div class="kpi-val num" style="color:var(--amber-text);">${clutch.lastDartPct !== null ? clutch.lastDartPct.toFixed(0) + "%" : "—"}</div>
              <div class="kpi-sub num">${clutch.lastDartHits}/${clutch.lastDartAtt} on dart 3</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-lbl">F9 → Rest Drop</div>
              <div class="kpi-val num" style="color:${clutch.dropoff !== null && clutch.dropoff >= 0 ? "var(--accent)" : "var(--crimson-text)"};">${clutch.dropoff !== null ? (clutch.dropoff >= 0 ? "+" : "") + clutch.dropoff.toFixed(1) : "—"}</div>
              <div class="kpi-sub num">${clutch.f9Avg.toFixed(1)} → ${clutch.restAvg.toFixed(1)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-lbl">Under Pressure</div>
              <div class="kpi-val num" style="color:${clutch.pressureDiff !== null && clutch.pressureDiff >= 0 ? "var(--accent)" : "var(--amber-text)"};">${clutch.pressAvg ? clutch.pressAvg.toFixed(1) : "—"}</div>
              <div class="kpi-sub num">vs ${clutch.calmAvg.toFixed(1)} calm</div>
            </div>
          </div>
          ${clutch.clutchLegsDiff !== null ? `
            <div class="text-xs muted mt-2 num">Expected Legs: <strong>${clutch.expectedLegs.toFixed(1)}</strong> · Actual: <strong>${clutch.actualLegsWon}</strong> (<strong style="color:${clutch.clutchLegsDiff >= 0 ? "var(--accent)" : "var(--crimson-text)"};">${clutch.clutchLegsDiff >= 0 ? "+" : ""}${clutch.clutchLegsDiff.toFixed(1)} clutch</strong>)</div>
          ` : ""}
        </div>

        <div class="card tab-span-2">
          <div class="card-title"><span>2D Dispersion &amp; Smart Aiming Bias</span><span class="pill pill-sky">${disp.enough ? esc(disp.corridor) : "Board Mode"}</span></div>
          ${disp.enough ? `
            <div class="row" style="gap:14px; align-items:center; flex-wrap:wrap;">
              <div style="position:relative; width:74px; height:74px; border-radius:50%; background:var(--surface-inset); border:1.5px solid var(--border-strong); flex-shrink:0;">
                <div style="position:absolute; left:50%; top:0; bottom:0; width:1px; background:rgba(255,255,255,0.12);"></div>
                <div style="position:absolute; top:50%; left:0; right:0; height:1px; background:rgba(255,255,255,0.12);"></div>
                <div style="position:absolute; left:${Math.max(12, Math.min(88, 50 + disp.dx * 160))}%; top:${Math.max(12, Math.min(88, 50 + disp.dy * 160))}%; width:12px; height:12px; border-radius:50%; background:var(--accent); transform:translate(-50%,-50%); box-shadow:0 0 0 ${Math.min(18, Math.round(disp.avgRadius * 48))}px rgba(113,227,237,0.18);"></div>
              </div>
              <div style="flex:1; min-width:200px;">
                <div class="row" style="gap:6px; margin-bottom:4px;">
                  <strong class="text-sm">${esc(disp.pullLabel)}</strong>
                  <span class="pill ${disp.tightness >= 65 ? "pill-em" : disp.tightness >= 40 ? "pill-am" : "pill-cr"} num">Grouping ${disp.tightness}/100</span>
                  <span class="text-xs muted num">(${disp.sampleCount} darts)</span>
                </div>
                <div class="text-xs muted" style="line-height:1.45;">${esc(disp.advice)}</div>
              </div>
            </div>
          ` : `<div class="text-xs muted">Log at least 6 throws using the interactive Canvas Dartboard to analyze your 2D grouping radius and aiming drift (${disp.sampleCount}/6 logged).</div>`}
        </div>

        <div class="card tab-span-2">
          <div class="card-title">
            <span>Career Badges &amp; Streaks</span>
            <span class="pill pill-em num">${unlockedCount}/${badges.length} · 🔥 ${streak.current}d streak (best ${streak.best}d)</span>
          </div>
          <div class="card-grid-2">
            ${badges.map(b => `
              <div class="order-item" style="opacity:${b.unlocked ? "1" : "0.42"}; border-left:3px solid ${b.unlocked ? "var(--accent)" : "var(--border)"};">
                <div class="row">
                  <span style="font-size:20px;">${b.icon}</span>
                  <div>
                    <div class="fw-bold text-sm">${esc(b.name)}</div>
                    <div class="text-xs muted">${esc(b.desc)}</div>
                  </div>
                </div>
                <span class="pill ${b.unlocked ? "pill-em" : ""}">${b.unlocked ? "Unlocked" : "Locked"}</span>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (f.subTab === "h2h") {
    if (!f.h2hP1 && state.players[0]) f.h2hP1 = state.players[0].id;
    if (!f.h2hP2 && state.players[1]) f.h2hP2 = state.players[1].id;
    const p1 = getPlayer(f.h2hP1), p2 = getPlayer(f.h2hP2);
    const e1 = getPlayerElo(f.h2hP1), e2 = getPlayerElo(f.h2hP2);
    const h2h = computeH2H(f.h2hP1, f.h2hP2);
    const barRow = (lbl, v1, v2, d1, d2) => {
      const mx = Math.max(0.01, v1, v2);
      return `
        <div class="h2h-row">
          <div class="h2h-top num"><span style="color:${p1.color};">${d1}</span><span class="h2h-lbl">${lbl}</span><span style="color:${p2.color};">${d2}</span></div>
          <div class="h2h-bars">
            <div class="h2h-track-l"><div class="h2h-fill" style="width:${(v1 / mx) * 100}%;background:${p1.color};"></div></div>
            <div class="h2h-track-r"><div class="h2h-fill" style="width:${(v2 / mx) * 100}%;background:${p2.color};"></div></div>
          </div>
        </div>
      `;
    };

    body.innerHTML = `
      ${subTabsHTML}
      <div class="${h2h.recent.length ? "tab-grid" : ""}">
        <div class="card">
          <div class="card-title"><span>Head-to-Head Matchup</span><span class="pill num">${h2h.total} meetings</span></div>
          <div class="grid-2 mb-2">
            <select class="select" onchange="ui.stats.h2hP1=this.value; render();">
              ${state.players.map(pl => `<option value="${pl.id}" ${f.h2hP1 === pl.id ? "selected" : ""}>${esc(pl.name)}</option>`).join("")}
            </select>
            <select class="select" onchange="ui.stats.h2hP2=this.value; render();">
              ${state.players.map(pl => `<option value="${pl.id}" ${f.h2hP2 === pl.id ? "selected" : ""}>${esc(pl.name)}</option>`).join("")}
            </select>
          </div>
          <div class="row-between" style="padding:10px 14px;background:var(--surface-inset);border-radius:6px;border:1px solid var(--border);margin-bottom:10px;">
            <div style="text-align:center;flex:1;">
              <div class="fw-black num" style="font-size:32px;color:${p1.color};line-height:1;">${h2h.p1Wins}</div>
              <div class="text-xs fw-bold mt-1">${esc(p1.name)}</div>
            </div>
            <span class="pill pill-am">WINS</span>
            <div style="text-align:center;flex:1;">
              <div class="fw-black num" style="font-size:32px;color:${p2.color};line-height:1;">${h2h.p2Wins}</div>
              <div class="text-xs fw-bold mt-1">${esc(p2.name)}</div>
            </div>
          </div>
          ${barRow("Elo Rating", e1.provisional ? 0 : e1.rating, e2.provisional ? 0 : e2.rating, formatEloShort(e1), formatEloShort(e2))}
          ${barRow("Legs Won", h2h.p1.legs, h2h.p2.legs, h2h.p1.legs, h2h.p2.legs)}
          ${barRow("H2H 3-Dart Avg", h2h.p1.avg3, h2h.p2.avg3, h2h.p1.avg3.toFixed(1), h2h.p2.avg3.toFixed(1))}
          ${barRow("First 9 Avg", h2h.p1.first9, h2h.p2.first9, h2h.p1.first9.toFixed(1), h2h.p2.first9.toFixed(1))}
          ${barRow("Checkout %", h2h.p1.coPct, h2h.p2.coPct, h2h.p1.coPct.toFixed(0) + "%", h2h.p2.coPct.toFixed(0) + "%")}
          ${barRow("Highest Finish", h2h.p1.highCo, h2h.p2.highCo, h2h.p1.highCo || "—", h2h.p2.highCo || "—")}
          ${barRow("180 / 140+ / 100+", h2h.p1.c100, h2h.p2.c100, `${h2h.p1.c180}/${h2h.p1.c140}/${h2h.p1.c100}`, `${h2h.p2.c180}/${h2h.p2.c140}/${h2h.p2.c100}`)}
          ${barRow("Breaks of Throw", h2h.p1.breaks, h2h.p2.breaks, h2h.p1.breaks, h2h.p2.breaks)}
        </div>
        ${h2h.recent.length ? `
          <div class="card">
            <div class="card-title"><span>Recent H2H Matches</span></div>
            ${h2h.recent.map(m => {
              const w = getPlayer(m.winnerId);
              const r1 = m.players.find(x => x.id === f.h2hP1), r2 = m.players.find(x => x.id === f.h2hP2);
              const s1 = m.config.setsTarget > 1 ? r1.setsWon : r1.legsWon;
              const s2 = m.config.setsTarget > 1 ? r2.setsWon : r2.legsWon;
              return `
                <div class="order-item">
                  <div>
                    <div class="fw-bold text-sm"><span style="color:${w.color};">${esc(w.name)}</span> · <span class="num">${s1}–${s2}</span></div>
                    <div class="text-xs muted">${m.config.startScore} · ${new Date(m.completedAt || m.createdAt).toLocaleDateString()}</div>
                  </div>
                  <button class="btn btn-xs btn-amber" onclick="openMatchCardSheet('${m.id}')">${uiIcon("image", 12)} Card</button>
                </div>
              `;
            }).join("")}
          </div>
        ` : ""}
      </div>
    `;
    return;
  }

  // Filter Card shared across Overview, Trends, Heatmap
  const filterHTML = `
    <div class="card">
      <div class="card-title"><span>Filters</span><span class="pill num">${matches.length} matches</span></div>
      <div class="filter-grid">
        <div class="grid-2 mb-1">
          <select class="select" onchange="ui.stats.playerId=this.value; render();">
            <option value="all" ${f.playerId === "all" ? "selected" : ""}>All Players</option>
            ${state.players.map(pl => `<option value="${pl.id}" ${f.playerId === pl.id ? "selected" : ""}>${esc(pl.name)}</option>`).join("")}
            ${playedTeams.length ? `<optgroup label="Teams">${playedTeams.map(tm => `<option value="${tm.id}" ${f.playerId === tm.id ? "selected" : ""}>${esc(tm.name)}</option>`).join("")}</optgroup>` : ""}
          </select>
          <select class="select" onchange="ui.stats.matchType=this.value; render();">
            <option value="all" ${f.matchType === "all" ? "selected" : ""}>All Types</option>
            <option value="casual" ${f.matchType === "casual" ? "selected" : ""}>Casual</option>
            <option value="league" ${f.matchType === "league" ? "selected" : ""}>League</option>
            <option value="tournament" ${f.matchType === "tournament" ? "selected" : ""}>Tournament</option>
          </select>
        </div>
        <div class="grid-3">
          <select class="select" onchange="ui.stats.startScore=this.value; render();">
            <option value="all" ${f.startScore === "all" ? "selected" : ""}>Any X01</option>
            <option value="301" ${f.startScore === "301" ? "selected" : ""}>301</option>
            <option value="501" ${f.startScore === "501" ? "selected" : ""}>501</option>
            <option value="701" ${f.startScore === "701" ? "selected" : ""}>701</option>
            <option value="1001" ${f.startScore === "1001" ? "selected" : ""}>1001</option>
          </select>
          <select class="select" onchange="ui.stats.outMode=this.value; render();">
            <option value="all" ${f.outMode === "all" ? "selected" : ""}>Any Out</option>
            <option value="straight" ${f.outMode === "straight" ? "selected" : ""}>Straight</option>
            <option value="double" ${f.outMode === "double" ? "selected" : ""}>Double</option>
            <option value="master" ${f.outMode === "master" ? "selected" : ""}>Master</option>
          </select>
          <select class="select" onchange="ui.stats.timeframe=this.value; render();">
            <option value="all" ${f.timeframe === "all" ? "selected" : ""}>All Time</option>
            <option value="7d" ${f.timeframe === "7d" ? "selected" : ""}>7 Days</option>
            <option value="30d" ${f.timeframe === "30d" ? "selected" : ""}>30 Days</option>
            <option value="90d" ${f.timeframe === "90d" ? "selected" : ""}>90 Days</option>
          </select>
        </div>
      </div>
    </div>
  `;

  if (f.subTab === "trends") {
    const chrono = [...matches].reverse();
    const avgVals = [], f9Vals = [], coVals = [];
    chrono.forEach(m => {
      const stMap = computeMatchStats(m);
      const pids = f.playerId === "all" ? humanIds(m) : [f.playerId];
      const valid = pids.map(id => stMap[id]).filter(Boolean);
      if (!valid.length) return;
      avgVals.push(valid.reduce((s, x) => s + x.avg3, 0) / valid.length);
      f9Vals.push(valid.reduce((s, x) => s + x.first9Avg, 0) / valid.length);
      coVals.push(valid.reduce((s, x) => s + x.coPct, 0) / valid.length);
    });

    const showEloTrend = f.playerId !== "all" && !getPlayer(f.playerId).isTeam;
    const eloHist = showEloTrend ? getPlayerElo(f.playerId).history : [];
    const eloVals = eloHist.map(h => h.rating);

    body.innerHTML = `
      ${subTabsHTML}
      ${filterHTML}
      <div class="tab-grid">
        <div class="card">
          <div class="card-title">
            <span>3-Dart Avg &amp; First-9 Trend</span>
            <span class="text-xs"><span style="color:#71e3ed;">● 3DA</span> · <span style="color:#e0b94d;">● First 9</span></span>
          </div>
          <canvas id="trend-avg-cv" class="chart-canvas"></canvas>
        </div>
        <div class="card">
          <div class="card-title">
            <span>Checkout % Trend</span>
            <span class="text-xs" style="color:#9c85ff;">● CO %</span>
          </div>
          <canvas id="trend-co-cv" class="chart-canvas"></canvas>
        </div>
        ${showEloTrend ? `
          <div class="card tab-span-2">
            <div class="card-title">
              <span>Elo Rating Trend</span>
              <span class="text-xs num" style="color:#e0b94d;">● ${getPlayerElo(f.playerId).provisional ? `${typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo() ? `${getPlayerElo(f.playerId).rating}? · ` : ""}Unranked (${getPlayerElo(f.playerId).matches}/${getProvisionalTarget()})` : `Current ${getPlayerElo(f.playerId).rating} · Peak ${getPlayerElo(f.playerId).peak}`}</span>
            </div>
            <canvas id="trend-elo-cv" class="chart-canvas"></canvas>
          </div>
        ` : ""}
      </div>
    `;
    requestAnimationFrame(() => {
      drawLineChartCanvas("trend-avg-cv", [
        { label: "3DA", color: "#71e3ed", values: avgVals },
        { label: "First 9", color: "#e0b94d", values: f9Vals }
      ]);
      drawLineChartCanvas("trend-co-cv", [
        { label: "CO%", color: "#9c85ff", values: coVals }
      ], { minY: 0, maxY: 100, suffix: "%" });
      if (showEloTrend) {
        drawLineChartCanvas("trend-elo-cv", [
          { label: "Elo", color: "#e0b94d", values: eloVals }
        ]);
      }
    });
    return;
  }

  let mPlayed = 0, mWon = 0, pts = 0, dts = 0, f9Pts = 0, f9Dts = 0;
  let coHits = 0, coAtt = 0, highCo = 0, highVisit = 0;
  let holds = 0, breaks = 0, legsWon = 0, legsPlayed = 0;
  const legDartsList = [];
  const bands = { "180": 0, "171-179": 0, "140-170": 0, "120-139": 0, "100-119": 0, "80-99": 0, "60-79": 0, "40-59": 0, "<40": 0, "Bust": 0 };
  const heatPoints = [];
  const segCounts = {};
  const segMeta = {};

  matches.forEach(m => {
    const targetPids = f.playerId === "all" ? humanIds(m) : [f.playerId];
    targetPids.forEach(pid => {
      const pRec = m.players.find(p => p.id === pid) || m.players.find(p => Array.isArray(p.memberIds) && p.memberIds.includes(pid));
      if (!pRec) return;
      const isTeamMemberFilter = pRec.id !== pid;
      mPlayed++;
      if (m.winnerId === pRec.id) mWon++;
      if (!isTeamMemberFilter) {
        holds += pRec.holds || 0;
        breaks += pRec.breaks || 0;
      }

      const pv = isTeamMemberFilter
        ? m.visits.filter(v => v.throwerId === pid)
        : m.visits.filter(v => v.playerId === pid);
      pv.forEach(v => {
        pts += v.points;
        dts += v.dartsUsed;
        if (v.isCheckout) { coHits++; highCo = Math.max(highCo, v.checkoutScore || v.points); }
        coAtt += v.coAttempts || (v.isCheckout ? 1 : 0);
        highVisit = Math.max(highVisit, v.points);

        if (v.isBust) bands["Bust"]++;
        else if (v.points === 180) bands["180"]++;
        else if (v.points >= 171) bands["171-179"]++;
        else if (v.points >= 140) bands["140-170"]++;
        else if (v.points >= 120) bands["120-139"]++;
        else if (v.points >= 100) bands["100-119"]++;
        else if (v.points >= 80) bands["80-99"]++;
        else if (v.points >= 60) bands["60-79"]++;
        else if (v.points >= 40) bands["40-59"]++;
        else bands["<40"]++;

        (v.darts || []).forEach((d, dIdx) => {
          if (typeof d.x === "number" && typeof d.y === "number") heatPoints.push({ x: d.x, y: d.y });
          if (d.label && d.label !== "MISS") {
            segCounts[d.label] = (segCounts[d.label] || 0) + 1;
            if (!segMeta[d.label]) segMeta[d.label] = { hits: 0, points: 0, checkouts: 0 };
            segMeta[d.label].hits += 1;
            segMeta[d.label].points += (d.points || 0);
            if (v.isCheckout && dIdx === (v.darts.length - 1)) segMeta[d.label].checkouts += 1;
          }
        });
      });

      const legGroups = new Map();
      pv.forEach(v => {
        const k = `${v.setNumber}-${v.legNumber}`;
        if (!legGroups.has(k)) legGroups.set(k, []);
        legGroups.get(k).push(v);
      });
      legGroups.forEach(vs => {
        let used = 0;
        for (const v of vs) {
          if (used < 9) { f9Pts += v.points; f9Dts += v.dartsUsed; }
          used += v.dartsUsed;
        }
      });

      (m.legHistory || []).forEach(lh => {
        legsPlayed++;
        if (lh.winnerId === pid) { legsWon++; legDartsList.push(lh.darts); }
      });
    });
  });

  if (f.subTab === "heatmap") {
    const shellW = (document.getElementById("shell-body") && document.getElementById("shell-body").clientWidth) || window.innerWidth;
    const heatSize = Math.min(480, Math.max(200, Math.floor(shellW - 56)));
    const segTotal = Object.values(segCounts).reduce((s, n) => s + n, 0);
    const segUnique = Object.keys(segCounts).length;
    const heatCaption = f.heatMode === "segment"
      ? `${segTotal} dart throw${segTotal === 1 ? "" : "s"} logged across ${segUnique} segment${segUnique === 1 ? "" : "s"}.`
      : `${heatPoints.length} board (x,y) throw${heatPoints.length === 1 ? "" : "s"} logged.${!heatPoints.length && segTotal > 0 ? ` (${segTotal} Dart-by-Dart throws available in Segments mode)` : ""}`;
    body.innerHTML = `
      ${subTabsHTML}
      ${filterHTML}
      <div class="card">
        <div class="card-title">
          <span>Dartboard Heatmap</span>
          <div class="seg" style="padding:2px;">
            <button class="seg-btn ${f.heatMode === "thermal" ? "active-em" : ""}" style="padding:4px 8px;font-size:11px;" onclick="ui.stats.heatMode='thermal'; render();">Thermal (x,y)</button>
            <button class="seg-btn ${f.heatMode === "segment" ? "active-em" : ""}" style="padding:4px 8px;font-size:11px;" onclick="ui.stats.heatMode='segment'; render();">Segments</button>
          </div>
        </div>
        <div style="display:flex;justify-content:center;padding:4px 0;">
          <canvas id="stats-heat-cv" style="width:${heatSize}px;height:${heatSize}px;${f.heatMode === "segment" ? "cursor:crosshair;" : ""}"></canvas>
        </div>
        ${f.heatMode === "segment" ? `<div id="stats-heat-inspect" class="order-item num" style="margin:6px 0; padding:8px 10px; justify-content:center;"><span class="text-xs muted">Hover or tap any segment on the board to inspect stats.</span></div>` : ""}
        <div class="text-xs muted" style="text-align:center;">${heatCaption}</div>
      </div>
    `;
    requestAnimationFrame(() => {
      const cv = document.getElementById("stats-heat-cv");
      if (!cv) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = heatSize * dpr; cv.height = heatSize * dpr;
      const ctx = cv.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const drawHeat = (hl = null) => {
        ctx.clearRect(0, 0, heatSize, heatSize);
        drawDartboardVector(ctx, heatSize / 2, heatSize / 2, heatSize / 2, {
          heatPoints: f.heatMode === "thermal" ? heatPoints : null,
          segmentCounts: f.heatMode === "segment" ? segCounts : null,
          highlightTarget: hl
        });
      };
      drawHeat(null);

      if (f.heatMode === "segment" && typeof hitTestBoard === "function") {
        const rankMap = {};
        Object.entries(segCounts)
          .sort((a, b) => b[1] - a[1])
          .forEach(([lbl], i) => { rankMap[lbl] = i + 1; });

        let lastLbl = "";
        const inspectEl = document.getElementById("stats-heat-inspect");
        const updateHover = (e) => {
          const rect = cv.getBoundingClientRect();
          const nx = ((e.clientX - rect.left) - rect.width / 2) / (rect.width / 2);
          const ny = ((e.clientY - rect.top) - rect.height / 2) / (rect.height / 2);
          const hit = hitTestBoard(nx, ny);
          const lbl = hit && hit.label !== "MISS" ? hit.label : "";
          if (lbl === lastLbl) return;
          lastLbl = lbl;
          drawHeat(lbl ? parseTargetHighlight(lbl) : null);
          if (!inspectEl) return;
          if (!lbl) {
            inspectEl.innerHTML = `<span class="text-xs muted">Hover or tap any segment on the board to inspect stats.</span>`;
            return;
          }
          const sm = segMeta[lbl] || { hits: 0, points: 0, checkouts: 0 };
          const pct = segTotal ? ((sm.hits / segTotal) * 100).toFixed(1) : "0.0";
          const rk = rankMap[lbl];
          const coBit = sm.checkouts > 0 ? ` · <span style="color:var(--emerald-text);">${sm.checkouts} CO</span>` : "";
          inspectEl.innerHTML = `
            <div class="row-between" style="width:100%; gap:8px; flex-wrap:wrap;">
              <div class="row" style="gap:6px;">
                <span class="pill pill-em fw-bold">${esc(lbl)}</span>
                <span class="text-xs muted">${hit.points} pts</span>
                ${rk ? `<span class="pill" style="font-size:10px;">#${rk}</span>` : ""}
              </div>
              <div class="text-xs">
                <strong>${sm.hits}</strong> hit${sm.hits === 1 ? "" : "s"} (${pct}%) · <strong>${sm.points.toLocaleString()}</strong> pts${coBit}
              </div>
            </div>
          `;
        };
        cv.addEventListener("pointermove", updateHover);
        cv.addEventListener("pointerdown", updateHover);
        cv.addEventListener("pointerleave", () => {
          if (!lastLbl) return;
          lastLbl = "";
          drawHeat(null);
          if (inspectEl) inspectEl.innerHTML = `<span class="text-xs muted">Hover or tap any segment on the board to inspect stats.</span>`;
        });
      }
    });
    return;
  }

  const avg3 = dts ? (pts / dts) * 3 : 0;
  const first9 = f9Dts ? (f9Pts / f9Dts) * 3 : 0;
  const coPct = coAtt ? (coHits / coAtt) * 100 : 0;
  const bestLeg = legDartsList.length ? Math.min(...legDartsList) : 0;
  const avgLegDarts = legDartsList.length ? legDartsList.reduce((s, x) => s + x, 0) / legDartsList.length : 0;
  const maxBand = Math.max(1, ...Object.values(bands));

  const selectedPlayerElo = (f.playerId !== "all" && !getPlayer(f.playerId).isTeam) ? getPlayerElo(f.playerId) : null;
  const eloBoard = f.playerId === "all" ? getEloLeaderboard() : [];

  const eloSummaryHTML = selectedPlayerElo ? `
    <div class="card" style="padding:11px 14px;">
      <div class="row-between num">
        <div>
          <div class="kpi-lbl">Elo Rating (1v1 X01 · ${selectedPlayerElo.isGlobal ? "Global" : "Local"})</div>
          <div class="row" style="gap:8px; margin-top:2px;">
            ${selectedPlayerElo.provisional ? `
              ${typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo() ? `<span class="fw-black" style="font-size:26px; font-family:var(--font-display); color:${getEloTier(selectedPlayerElo.rating, false).color}; line-height:1;">${selectedPlayerElo.rating}?</span>` : `<span class="fw-black" style="font-size:24px; font-family:var(--font-display); color:var(--text-2); line-height:1;">Unranked</span>`}
              <span class="pill">${typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo() ? "Unranked · " : ""}${selectedPlayerElo.matches}/${getProvisionalTarget()} placements</span>
            ` : `
              <span class="fw-black" style="font-size:28px; font-family:var(--font-display); color:${selectedPlayerElo.tier.color}; line-height:1;">${selectedPlayerElo.rating}</span>
              <span class="pill" style="border-color:${selectedPlayerElo.tier.color}; color:${selectedPlayerElo.tier.color};">${selectedPlayerElo.tier.name}</span>
              ${formatEloDeltaBadge(selectedPlayerElo.lastDelta)}
            `}
          </div>
        </div>
        <div style="text-align:right;" class="text-xs muted">
          ${selectedPlayerElo.provisional
            ? `<div>Finish ${Math.max(0, getProvisionalTarget() - selectedPlayerElo.matches)} more rated match${Math.max(0, getProvisionalTarget() - selectedPlayerElo.matches) === 1 ? "" : "es"}</div>`
            : `<div>Rank <strong>#${selectedPlayerElo.rank || "—"}</strong> · Peak <strong>${selectedPlayerElo.peak}</strong></div>`}
          <div>${selectedPlayerElo.matches} rated match${selectedPlayerElo.matches === 1 ? "" : "es"}</div>
        </div>
      </div>
    </div>
  ` : (eloBoard.length ? `
    <div class="card">
      <div class="card-title"><span>Elo Leaderboard (1v1 X01)</span><span class="text-xs muted">0–2500</span></div>
      <div class="card-grid-2">
        ${eloBoard.slice(0, 6).map(rec => {
          const pl = getPlayer(rec.id);
          return `
            <div class="order-item" style="cursor:pointer;" onclick="ui.stats.playerId='${rec.id}'; render();">
              <div class="row" style="min-width:0;">
                <span class="pill num">${rec.rank ? "#" + rec.rank : "—"}</span>
                <span class="dot" style="background:${pl.color};"></span>
                <span class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pl.name)}</span>
              </div>
              <div class="row num" style="gap:5px; flex-shrink:0;">
                ${rec.provisional
                  ? `${typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo() ? `<span class="fw-black" style="font-family:var(--font-display); font-size:16px; color:${getEloTier(rec.rating, false).color};">${rec.rating}?</span>` : ""}<span class="pill">Unranked</span>`
                  : `${formatEloDeltaBadge(rec.lastDelta)}<span class="fw-black" style="font-family:var(--font-display); font-size:17px; color:${rec.tier.color};">${rec.rating}</span>`}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  ` : "");

  body.innerHTML = `
    ${subTabsHTML}
    ${filterHTML}
    ${eloSummaryHTML}
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-lbl">3-Dart Avg</div><div class="kpi-val num" style="color:var(--emerald);">${avg3.toFixed(1)}</div><div class="kpi-sub num">First 9: ${first9.toFixed(1)}</div></div>
      <div class="kpi-card"><div class="kpi-lbl">Checkout %</div><div class="kpi-val num" style="color:var(--amber);">${coPct.toFixed(1)}%</div><div class="kpi-sub num">${coHits}/${coAtt} · High CO ${highCo || "—"}</div></div>
      <div class="kpi-card"><div class="kpi-lbl">Darts / Leg</div><div class="kpi-val num">${avgLegDarts ? avgLegDarts.toFixed(1) : "—"}</div><div class="kpi-sub num">Best Leg: ${bestLeg ? bestLeg + "d" : "—"}</div></div>
      <div class="kpi-card"><div class="kpi-lbl">Win Rate</div><div class="kpi-val num">${mPlayed ? ((mWon / mPlayed) * 100).toFixed(0) : 0}%</div><div class="kpi-sub num">${mWon}/${mPlayed} · ${holds}H / ${breaks}B</div></div>
    </div>

    <div class="${matches.length ? "tab-grid" : ""}">
      <div class="card">
        <div class="card-title"><span>Visit Bands</span><span class="pill num">High: ${highVisit}</span></div>
        ${Object.entries(bands).map(([k, v]) => `
          <div class="band-row num">
            <span class="muted fw-bold">${k}</span>
            <div class="band-track"><div class="band-fill" style="width:${(v / maxBand) * 100}%; background:${k === "Bust" ? "var(--crimson)" : k === "180" ? "var(--amber)" : "var(--emerald)"};"></div></div>
            <span style="text-align:right;font-weight:800;">${v}</span>
          </div>
        `).join("")}
      </div>

      ${matches.length ? `
        <div class="card">
          <div class="card-title"><span>Recent Matches</span></div>
          ${matches.slice(0, 8).map(m => {
            const w = getPlayer(m.winnerId);
            const names = m.players.map(p => esc(getPlayer(p.id).name)).join(" vs ");
            const scores = m.players.map(p => m.config.setsTarget > 1 ? p.setsWon + "S" : p.legsWon + "L").join(" - ");
            const mEloMap = getMatchEloDelta(m.id);
            const mElo = f.playerId !== "all" ? mEloMap?.[f.playerId] : (mEloMap && m.winnerId ? mEloMap[m.winnerId] : null);
            const showAdminEloBtn = typeof isAdminAccount === "function" && isAdminAccount() && mEloMap;
            return `
              <div class="order-item">
                <div style="min-width:0;flex:1;">
                  <div class="fw-bold text-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${names}</div>
                  <div class="text-xs muted num">${esc(w.name)} (${scores}) · ${m.config.startScore}</div>
                </div>
                <div class="row" style="gap:4px;flex-shrink:0;">
                  ${mElo ? formatEloDeltaBadge(mElo.delta) : ""}
                  ${showAdminEloBtn ? `<button class="btn btn-xs btn-amber" onclick="openAdminEloBreakdownSheet('${m.id}')" title="Admin Elo Breakdown">🛡️</button>` : ""}
                  <button class="btn btn-xs btn-ghost" onclick="openMatchReplaySheet('${m.id}')" title="Leg Worm &amp; Replay">📈</button>
                  <button class="btn btn-xs btn-amber" onclick="openMatchCardSheet('${m.id}')" title="Match Card">${uiIcon("image", 13)}</button>
                  <button class="btn btn-xs btn-ghost" onclick="startRematch('${m.id}')" title="Rematch">${uiIcon("repeat", 13)}</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}
    </div>
  `;
}
