"use strict";

/* ============================================================================
   TV EXTRAS: CRICKET TV, TOURNAMENT BOARD, IDLE LEADERBOARD, WIN PROB,
   BRANDING, LEG RECAP, HUD POS/SCALE, QR OVERLAY & KEYBOARD SHORTCUTS
   ============================================================================ */

/* --- 1. WIN PROBABILITY / MOMENTUM (2-Player X01) --- */
function computeWinProbability(m) {
  if (!m || !Array.isArray(m.players) || m.players.length !== 2) return null;
  const [pA, pB] = m.players;
  const eloA = pA.elo || (typeof getPlayerElo === "function" ? getPlayerElo(pA.id).rating : 1000);
  const eloB = pB.elo || (typeof getPlayerElo === "function" ? getPlayerElo(pB.id).rating : 1000);

  // Base Elo log-odds
  let logit = ((eloA - eloB) / 400) * Math.LN10 * 0.55;

  // Sets & legs advantage
  const setsTarget = setsNeededToWin(m.config);
  const legsTarget = legsNeededToWin(m.config);
  if (m.config.setsTarget > 1) {
    logit += ((pA.setsWon - pB.setsWon) / Math.max(1, setsTarget)) * 2.1;
  }
  logit += ((pA.legsWon - pB.legsWon) / Math.max(1, legsTarget)) * 1.45;

  // Current leg live score advantage
  const start = Math.max(101, m.config.startScore || 501);
  const scA = pA.liveScore ?? pA.score ?? start;
  const scB = pB.liveScore ?? pB.score ?? start;
  logit += ((scB - scA) / start) * (m.config.setsTarget > 1 ? 0.65 : 1.05);

  // Slight edge to whoever is throwing right now
  if (m.currentTurnIndex === 0) logit += 0.12;
  else if (m.currentTurnIndex === 1) logit -= 0.12;

  const probA = Math.max(0.05, Math.min(0.95, 1 / (1 + Math.exp(-logit))));
  const pctA = Math.round(probA * 100);
  return { pctA, pctB: 100 - pctA };
}

function renderWinProbBarHTML(m, compact = false) {
  const wp = computeWinProbability(m);
  if (!wp) return "";
  const [pA, pB] = m.players;
  return `
    <div class="tv-wp-wrap ${compact ? "compact" : ""}">
      <div class="tv-wp-head num">
        <span style="color:${pA.color};">${esc(pA.name)} <strong>${wp.pctA}%</strong></span>
        <span class="muted" style="font-size:10px;letter-spacing:0.08em;text-transform:uppercase;">Win Prob</span>
        <span style="color:${pB.color};"><strong>${wp.pctB}%</strong> ${esc(pB.name)}</span>
      </div>
      <div class="tv-wp-track">
        <div class="tv-wp-fill" style="width:${wp.pctA}%; background:${pA.color};"></div>
        <div class="tv-wp-fill" style="width:${wp.pctB}%; background:${pB.color};"></div>
      </div>
    </div>
  `;
}

/* --- 2. PAYLOAD SNAPSHOTS (IDLE, TOURNAMENT BOARD, CRICKET) --- */
function buildTVIdleSnapshot() {
  const board = typeof getEloLeaderboard === "function"
    ? getEloLeaderboard().slice(0, 6).map(r => {
        const info = getPlayer(r.id);
        return { id: r.id, name: info.name, color: info.color, flag: info.flag || "", rating: r.rating, provisional: r.provisional, tier: r.tier, lastDelta: r.lastDelta, matches: r.matches };
      })
    : [];
  const recent = (state.completedMatches || []).slice(0, 4).map(m => {
    const w = getPlayer(m.winnerId);
    const score = m.players.map(p => m.config.setsTarget > 1 ? p.setsWon + "S" : p.legsWon + "L").join(" – ");
    return {
      names: m.players.map(p => getPlayer(p.id).name).join(" vs "),
      winner: w.name,
      winnerColor: w.color,
      score,
      startScore: m.config.startScore
    };
  });
  return { leaderboard: board, recent };
}

function buildTVTourneySnapshot() {
  const list = state.tournaments || [];
  if (!list.length) return null;
  let t = ui.tv.tourneyBoardId ? list.find(x => x.id === ui.tv.tourneyBoardId) : null;
  if (!t) t = list[0];
  if (!t) return null;

  const champ = typeof getTournamentChampion === "function" ? getTournamentChampion(t) : null;
  const champInfo = champ ? getPlayer(champ.winnerId) : null;

  const mapFx = (fx) => {
    const p1 = fx.p1 && fx.p1 !== "BYE" ? getPlayer(fx.p1) : null;
    const p2 = fx.p2 && fx.p2 !== "BYE" ? getPlayer(fx.p2) : null;
    return {
      id: fx.id,
      status: fx.status,
      label: fx.label || "",
      p1Name: p1 ? p1.name : (fx.p1 === "BYE" ? "BYE" : "TBD"),
      p1Color: p1 ? p1.color : "#6c7076",
      p1Legs: fx.p1Legs || 0,
      p2Name: p2 ? p2.name : (fx.p2 === "BYE" ? "BYE" : "TBD"),
      p2Color: p2 ? p2.color : "#6c7076",
      p2Legs: fx.p2Legs || 0,
      p1Win: !!(fx.winnerId && fx.winnerId === fx.p1),
      p2Win: !!(fx.winnerId && fx.winnerId === fx.p2)
    };
  };

  let standings = null;
  let upNext = [];
  let rounds = null;

  if (t.type === "roundRobin") {
    standings = computeRoundRobinStandings(t).map((r, i) => {
      const pl = getPlayer(r.id);
      return {
        rank: i + 1, name: pl.name, color: pl.color,
        p: r.p, w: r.w, diff: r.lf - r.la,
        avg: r.darts ? ((r.scoredPts / r.darts) * 3).toFixed(1) : "0.0",
        pts: r.pts
      };
    });
    upNext = t.fixtures.filter(f => f.status === "pending").slice(0, 4).map(mapFx);
  } else if (t.bracket) {
    const allFx = [...t.bracket.wb.flat(), ...t.bracket.lb.flat(), ...t.bracket.gf.flat()];
    upNext = allFx.filter(f => f.status === "pending" && f.p1 && f.p2 && f.p1 !== "BYE" && f.p2 !== "BYE").slice(0, 4).map(mapFx);
    rounds = {
      wb: t.bracket.wb.map(r => r.map(mapFx)),
      lb: t.bracket.lb.map(r => r.map(mapFx)),
      gf: t.bracket.gf.filter(r => r[0]?.status !== "standby").map(r => r.map(mapFx))
    };
  }

  return {
    id: t.id,
    name: t.name,
    type: t.type,
    startScore: t.config.startScore,
    champion: champ && champInfo ? { name: champInfo.name, color: champInfo.color, label: champ.label, summary: champ.summary } : null,
    standings,
    rounds,
    upNext
  };
}

function buildTVCricketSnapshot(crk) {
  if (!crk) return null;
  return {
    id: crk.id,
    config: crk.config,
    legNumber: crk.legNumber,
    currentTurnIndex: crk.currentTurnIndex,
    visitDarts: crk.visitDarts || [],
    winnerId: crk.winnerId || null,
    players: crk.players.map(pl => {
      const info = getPlayer(pl.id);
      const thrower = pl.memberIds && pl.memberIds.length
        ? getPlayer(pl.memberIds[(pl.memberCursor || 0) % pl.memberIds.length]).name
        : "";
      const mpr = pl.totalDarts ? ((pl.totalMarks / pl.totalDarts) * 3).toFixed(2) : "0.00";
      return {
        id: pl.id,
        name: info.name,
        color: info.color,
        throwerName: thrower,
        marks: pl.marks,
        points: pl.points,
        legsWon: pl.legsWon,
        mpr
      };
    })
  };
}

/* --- 3. RENDERERS: CRICKET TV, TOURNAMENT BOARD, IDLE LOBBY --- */
function tvCricketMarkHTML(count) {
  if (count >= 3) return `<span class="crk-mark closed">⊗</span>`;
  if (count === 2) return `<span class="crk-mark two">✕</span>`;
  if (count === 1) return `<span class="crk-mark one">／</span>`;
  return `<span class="crk-mark empty">·</span>`;
}

function renderTVCricketStage(crk) {
  const targets = [20, 19, 18, 17, 16, 15, 25];
  const allClosed = (t) => crk.players.every(p => (p.marks[t] || 0) >= 3);
  const actPl = crk.players[crk.currentTurnIndex] || crk.players[0];
  const isTwo = crk.players.length === 2;
  const colsStyle = `grid-template-columns: repeat(${crk.players.length}, minmax(0, 1fr)) 88px;`;

  const matrixHTML = isTwo ? `
    <div class="tv-crk-board">
      <div class="tv-crk-head-2">
        ${crk.players.map((pl, idx) => `
          <div class="tv-crk-phead ${idx === crk.currentTurnIndex ? "active" : ""}" style="--p-accent:${pl.color};">
            <div class="tv-pname"><span class="tv-pdot" style="background:${pl.color};color:${pl.color};"></span><span>${esc(pl.name)}</span>${pl.throwerName ? `<span class="pill pill-am" style="font-size:12px;">${esc(pl.throwerName)}</span>` : ""}</div>
            <div class="row-between mt-1 num">
              <span class="tv-crk-pts">${pl.points}</span>
              <span class="muted" style="font-size:clamp(12px,1.2vw,16px);">${crk.config.legsTarget > 1 ? `L${pl.legsWon} · ` : ""}MPR <strong style="color:#fff;">${pl.mpr}</strong></span>
            </div>
          </div>
        `).join("")}
      </div>
      <div class="tv-crk-rows">
        ${targets.map(t => `
          <div class="tv-crk-row-2 ${allClosed(t) ? "dead" : ""}">
            <div class="tv-crk-cell">${tvCricketMarkHTML(crk.players[0].marks[t] || 0)}</div>
            <div class="tv-crk-tgt num">${t === 25 ? "BULL" : t}</div>
            <div class="tv-crk-cell">${tvCricketMarkHTML(crk.players[1].marks[t] || 0)}</div>
          </div>
        `).join("")}
      </div>
    </div>
  ` : `
    <div class="tv-crk-board">
      <div class="crk-multi-head" style="${colsStyle}">
        ${crk.players.map((pl, idx) => `
          <div class="tv-crk-phead ${idx === crk.currentTurnIndex ? "active" : ""}" style="--p-accent:${pl.color};">
            <div class="tv-pname" style="font-size:clamp(14px,1.4vw,20px);"><span class="dot" style="background:${pl.color};"></span><span>${esc(pl.name)}</span></div>
            ${pl.throwerName ? `<div class="text-xs muted">${esc(pl.throwerName)}</div>` : ""}
            <div class="row-between num"><span class="tv-crk-pts" style="font-size:clamp(1.6rem,3vw,2.6rem);">${pl.points}</span><span class="text-xs muted">${pl.mpr} MPR</span></div>
          </div>
        `).join("")}
        <div class="crk-tgt-hdr" style="font-size:13px;">BED</div>
      </div>
      <div class="tv-crk-rows">
        ${targets.map(t => `
          <div class="tv-crk-row-multi ${allClosed(t) ? "dead" : ""}" style="${colsStyle}">
            ${crk.players.map(pl => `<div class="tv-crk-cell">${tvCricketMarkHTML(pl.marks[t] || 0)}</div>`).join("")}
            <div class="tv-crk-tgt num">${t === 25 ? "BULL" : t}</div>
          </div>
        `).join("")}
      </div>
    </div>
  `;

  const visitSlots = `
    <div class="tv-visit-slots num">
      ${[0, 1, 2].map(i => {
        const d = (crk.visitDarts || [])[i];
        return `<div class="tv-vslot ${d ? (d.marks > 0 ? "filled" : "") : ""}">${d ? esc(d.label) : "D" + (i + 1)}</div>`;
      }).join("")}
      <div class="tv-vtotal">${(crk.visitDarts || []).reduce((s, d) => s + (d.marks || 0), 0)}M</div>
    </div>
  `;

  return `
    <div class="tv-stage">
      ${matrixHTML}
      <div class="tv-bottom-ribbon">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="dot" style="width:14px;height:14px;background:${actPl.color};"></span>
          <div>
            <div class="text-xs muted" style="letter-spacing:0.08em;font-weight:800;">AT THE OCHE · ${crk.config.variant === "cutthroat" ? "CUT-THROAT" : "STANDARD CRICKET"}</div>
            <div style="font-size:clamp(1rem,1.8vw,1.6rem);font-weight:900;color:#fff;">${esc(actPl.name)}${actPl.throwerName ? ` · <span style="color:var(--amber-text);">${esc(actPl.throwerName)}</span>` : ""}</div>
          </div>
        </div>
        ${visitSlots}
      </div>
    </div>
  `;
}

function renderTVTourneyBoardStage(tb) {
  if (!tb) {
    return `
      <div class="tv-idle">
        <div style="font-family:var(--font-display);font-size:clamp(1.8rem,3.4vw,2.8rem);font-weight:800;text-transform:uppercase;">No Active Tournament</div>
        <div class="muted">Create a league or knockout tournament in the Tourneys tab to display it here.</div>
      </div>
    `;
  }

  const champHTML = tb.champion ? `
    <div class="champion-banner" style="border-color:${tb.champion.color}; margin-bottom:10px;">
      <div class="champion-banner-tag">${uiIcon("trophy", 15)} ${esc(tb.champion.label)}</div>
      <div class="champion-banner-name" style="color:${tb.champion.color}; font-size:clamp(1.8rem,3vw,2.8rem);">${esc(tb.champion.name)}</div>
      <div class="champion-banner-sub num">${esc(tb.champion.summary)}</div>
    </div>
  ` : "";

  const upNextHTML = tb.upNext && tb.upNext.length ? `
    <div class="tv-upnext-bar">
      <span class="pill pill-am">UP NEXT</span>
      <div class="tv-upnext-list">
        ${tb.upNext.map(fx => `
          <span class="tv-upnext-item">
            <span style="color:${fx.p1Color};font-weight:800;">${esc(fx.p1Name)}</span>
            <span class="muted">vs</span>
            <span style="color:${fx.p2Color};font-weight:800;">${esc(fx.p2Name)}</span>
          </span>
        `).join("")}
      </div>
    </div>
  ` : "";

  let mainHTML = "";
  if (tb.type === "roundRobin" && tb.standings) {
    mainHTML = `
      <div class="tv-panel" style="flex:1; min-height:0;">
        <div class="tv-panel-title"><span>${esc(tb.name)} · League Standings</span><span class="pill num">${tb.startScore}</span></div>
        <div class="tv-stats-scroll">
          <table class="tbl num" style="font-size:clamp(13px,1.25vw,17px);">
            <thead><tr><th>#</th><th>Player</th><th class="r">P</th><th class="r">W</th><th class="r">+/-</th><th class="r">3DA</th><th class="r">Pts</th></tr></thead>
            <tbody>
              ${tb.standings.map(r => `
                <tr>
                  <td>${r.rank}</td>
                  <td><span class="dot" style="background:${r.color};margin-right:7px;"></span><strong>${esc(r.name)}</strong></td>
                  <td class="r">${r.p}</td>
                  <td class="r">${r.w}</td>
                  <td class="r" style="color:${r.diff > 0 ? "var(--emerald-text)" : r.diff < 0 ? "var(--crimson-text)" : "var(--text-2)"};">${r.diff > 0 ? "+" + r.diff : r.diff}</td>
                  <td class="r">${r.avg}</td>
                  <td class="r fw-black">${r.pts}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (tb.rounds) {
    const drawRounds = (label, rList) => !rList || !rList.length ? "" : `
      <div class="tv-panel" style="flex:1; min-height:0;">
        <div class="tv-panel-title"><span>${esc(tb.name)} · ${label}</span><span class="pill num">${tb.startScore}</span></div>
        <div class="bracket-scroll" style="flex:1; align-items:flex-start;">
          ${rList.map((ms, rIdx) => `
            <div class="bracket-round" style="min-width:220px;">
              <div class="text-xs muted fw-bold" style="text-transform:uppercase;">Round ${rIdx + 1}</div>
              ${ms.map(fx => `
                <div class="bracket-match" style="padding:9px 11px;">
                  <div class="bracket-slot ${fx.p1Win ? "win" : ""}" style="font-size:14px;">
                    <span><span class="dot" style="background:${fx.p1Color};margin-right:6px;"></span>${esc(fx.p1Name)}</span>
                    <span class="num">${fx.status === "done" ? fx.p1Legs : ""}</span>
                  </div>
                  <div class="bracket-slot ${fx.p2Win ? "win" : ""}" style="font-size:14px;">
                    <span><span class="dot" style="background:${fx.p2Color};margin-right:6px;"></span>${esc(fx.p2Name)}</span>
                    <span class="num">${fx.status === "done" ? fx.p2Legs : ""}</span>
                  </div>
                </div>
              `).join("")}
            </div>
          `).join("")}
        </div>
      </div>
    `;
    mainHTML = `
      ${drawRounds(tb.type === "doubleElim" ? "Winners Bracket" : "Bracket", tb.rounds.wb)}
      ${tb.rounds.gf && tb.rounds.gf.length ? drawRounds("Grand Final", tb.rounds.gf) : ""}
    `;
  }

  return `
    <div class="tv-stage">
      ${champHTML}
      ${mainHTML}
      ${upNextHTML}
    </div>
  `;
}

function renderTVIdleStage(p) {
  const w = ui.tv.wireless;
  const isJoining = w.role === "tv" && ["connecting", "reconnecting"].includes(w.status);
  const isPaired = w.role === "tv" && w.status === "connected";
  const idleData = (p && p.idle) || (typeof buildTVIdleSnapshot === "function" ? buildTVIdleSnapshot() : { leaderboard: [], recent: [] });
  const tb = p && p.tourneyBoard ? p.tourneyBoard : null;
  const roomCode = w.roomCode || "";
  const shareUrl = roomCode ? buildTVShareUrl(ui.tv.layout || "clean", null, false, roomCode) : "";

  const connectCard = isPaired ? `
    <div class="card tv-join-box" style="border-color:var(--emerald); width:100%; max-width:none;">
      <div class="text-xs muted fw-bold" style="letter-spacing:0.12em;">CONNECTED · ROOM ${esc(roomCode)}</div>
      ${shareUrl ? renderTVQRCodeHTML(shareUrl) : ""}
      <div class="text-xs" style="color:var(--emerald-text);">Scan to follow live on any phone · Waiting for next match</div>
      <button class="btn btn-xs btn-danger mt-1" onclick="disconnectWirelessTV()">Disconnect</button>
    </div>
  ` : isJoining ? `
    <div class="card tv-join-box" style="border-color:var(--amber); width:100%; max-width:none;">
      <div class="text-xs muted fw-bold" style="letter-spacing:0.12em;">${w.status === "reconnecting" ? "RECONNECTING" : "CONNECTING"}</div>
      <div class="num" style="font-family:var(--font-display);font-size:42px;font-weight:800;letter-spacing:0.2em;color:var(--amber-text);">${esc(w.roomCode)}</div>
      <div class="text-xs muted">${esc(w.errorMsg || "Waiting for host")}</div>
      <button class="btn btn-xs btn-ghost mt-1" onclick="disconnectWirelessTV()">Cancel</button>
    </div>
  ` : `
    <div class="card tv-join-box" style="width:100%; max-width:none;">
      <div class="text-xs muted fw-bold" style="letter-spacing:0.1em;">JOIN LIVE ROOM</div>
      <div class="row" style="gap:8px; width:100%;">
        <input class="input num" id="tv-room-join-input" maxlength="8" placeholder="CODE" value="${esc(w.lastRoomCode || "")}" onkeydown="if(event.key==='Enter') connectTVToRoom(this.value);" style="text-transform:uppercase;letter-spacing:0.2em;font-weight:800;text-align:center;font-size:18px;">
        <button class="btn btn-primary" onclick="connectTVToRoom(document.getElementById('tv-room-join-input').value)">Join</button>
      </div>
      ${w.errorMsg ? `<div class="text-xs" style="color:var(--crimson-text);">${esc(w.errorMsg)}</div>` : ""}
    </div>
  `;

  return `
    <div class="tv-stage">
      <div class="tv-idle-grid">
        <div class="tv-panel">
          <div class="tv-panel-title"><span>Club Elo Leaderboard</span><span class="pill">1v1 X01</span></div>
          <div class="tv-stats-scroll">
            ${idleData.leaderboard && idleData.leaderboard.length ? idleData.leaderboard.map((r, i) => `
              <div class="order-item num" style="padding:9px 12px;">
                <div class="row">
                  <span class="pill">#${i + 1}</span>
                  <span class="dot" style="background:${r.color};"></span>
                  <span class="fw-bold" style="font-size:15px;">${r.flag ? esc(r.flag) + " " : ""}${esc(r.name)}</span>
                </div>
                <div class="row" style="gap:8px;">
                  ${r.provisional
                    ? `<span class="pill">Unranked</span>`
                    : `${r.matches && r.lastDelta ? formatEloDeltaBadge(r.lastDelta) : ""}<span class="pill" style="border-color:${r.tier.color};color:${r.tier.color};">${r.tier.name}</span><span class="fw-black" style="font-family:var(--font-display);font-size:20px;color:${r.tier.color};">${r.rating}</span>`}
                </div>
              </div>
            `).join("") : `<div class="muted text-sm" style="padding:18px;text-align:center;">Play a 1v1 X01 match to build the Elo leaderboard.</div>`}
          </div>
          ${idleData.recent && idleData.recent.length ? `
            <div class="tv-panel-title" style="margin-top:10px;"><span>Recent Results</span></div>
            ${idleData.recent.map(r => `
              <div class="row-between text-xs" style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05);">
                <span class="fw-bold">${esc(r.names)}</span>
                <span class="num"><strong style="color:${r.winnerColor};">${esc(r.winner)}</strong> · ${esc(r.score)} (${r.startScore})</span>
              </div>
            `).join("")}
          ` : ""}
        </div>

        <div class="tv-panel" style="justify-content:center; align-items:center; text-align:center; gap:14px;">
          <div class="brand-badge" style="width:50px;height:50px;border-radius:9px;">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/></svg>
          </div>
          <div style="font-family:var(--font-display);font-size:clamp(2rem,3.6vw,3rem);font-weight:800;text-transform:uppercase;line-height:1;">${esc((p && p.branding && p.branding.eventName) || "OchePro TV")}</div>
          ${connectCard}
          ${tb && tb.upNext && tb.upNext.length ? `
            <div class="tv-upnext-bar" style="width:100%;">
              <span class="pill pill-am">UP NEXT · ${esc(tb.name)}</span>
              <span class="text-xs fw-bold">${esc(tb.upNext[0].p1Name)} vs ${esc(tb.upNext[0].p2Name)}</span>
            </div>
          ` : ""}
        </div>
      </div>
    </div>
  `;
}

/* --- 4. OVERLAYS: LEG RECAP, QR OVERLAY, SYNC DOT, BRANDING --- */
function renderLegRecapOverlay() {
  const rec = ui.tv.legRecap;
  if (!rec) return "";
  return `
    <div class="tv-recap-banner" style="--rec-accent:${esc(rec.color || "var(--emerald)")};">
      <div class="tv-recap-tag">${rec.isBreak ? "BREAK OF THROW · " : ""}LEG ${rec.legNumber} COMPLETE</div>
      <div class="tv-recap-main num">
        <span style="color:${esc(rec.color || "#fff")};">${esc(rec.winnerName)}</span>
        <span class="muted">·</span>
        <span>CO ${rec.checkoutScore}</span>
        <span class="muted">·</span>
        <span>${rec.darts} Darts</span>
      </div>
    </div>
  `;
}

function toggleTVQROverlay(force = null) {
  ui.tv.qrOverlay = force !== null ? !!force : !ui.tv.qrOverlay;
  if (ui.tv.isTVMode) renderTVView();
}

function renderTVQROverlay() {
  if (!ui.tv.qrOverlay) return "";
  const w = ui.tv.wireless;
  const code = w.roomCode || w.lastRoomCode || "";
  const url = code ? buildTVShareUrl(ui.tv.layout || "clean", null, false, code) : window.location.href;
  return `
    <div class="tv-tot-overlay" onclick="if(event.target===this) toggleTVQROverlay(false);">
      <div class="tv-qr-modal">
        <div class="row-between mb-2">
          <span class="fw-black" style="font-size:16px;">Join Live Scoreboard</span>
          <button class="btn btn-xs btn-ghost" onclick="toggleTVQROverlay(false)">${uiIcon("close", 14)}</button>
        </div>
        ${renderTVQRCodeHTML(url)}
        ${code ? `<div class="num" style="font-family:var(--font-display);font-size:38px;font-weight:800;letter-spacing:0.2em;color:var(--emerald-text);margin:6px 0;">${esc(code)}</div>` : ""}
        <div class="text-xs muted" style="word-break:break-all;">${esc(url)}</div>
      </div>
    </div>
  `;
}

function renderTVSyncDot() {
  const w = ui.tv.wireless;
  const ageSec = ui.tv.lastSyncAt ? Math.round((Date.now() - ui.tv.lastSyncAt) / 1000) : null;
  let cls = "ok";
  let title = "Live sync ready";
  if (w.status === "error") { cls = "err"; title = w.errorMsg || "Sync error"; }
  else if (w.status === "reconnecting" || w.status === "connecting") { cls = "warn"; title = "Reconnecting..."; }
  else if (w.role === "tv" && w.status === "connected") {
    title = ageSec !== null ? `Synced ${ageSec}s ago` : "Connected";
  }
  return `<span class="tv-sync-dot ${cls}" title="${esc(title)}"></span>`;
}

function renderTVBrandingCorner(branding) {
  if (!branding || (!branding.logoUrl && !branding.eventName)) return "";
  return `
    <div class="tv-brand-corner">
      ${branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="" class="tv-brand-logo">` : ""}
      ${branding.eventName ? `<span class="tv-brand-event">${esc(branding.eventName)}</span>` : ""}
    </div>
  `;
}

/* --- 5. HUD POSITION & SCALE CONTROLS --- */
function setHudPos(pos) {
  if (!["bl", "br", "tl", "tr"].includes(pos)) return;
  ui.tv.hudPos = pos;
  syncHudUrlParams();
  if (ui.tv.isTVMode) renderTVView();
}

function cycleHudPos() {
  const order = ["br", "bl", "tl", "tr"];
  setHudPos(order[(order.indexOf(ui.tv.hudPos || "br") + 1) % order.length]);
}

function setHudScale(val) {
  const n = Math.max(0.8, Math.min(1.3, Math.round(Number(val) * 10) / 10));
  if (!Number.isFinite(n)) return;
  ui.tv.hudScale = n;
  syncHudUrlParams();
  if (ui.tv.isTVMode) renderTVView();
}

function syncHudUrlParams() {
  if (!ui.tv.isTVMode || ui.tv.inTabPreview || window.location.protocol === "about:") return;
  try {
    const url = new URL(window.location.href);
    if (ui.tv.hudPos && ui.tv.hudPos !== "br") url.searchParams.set("pos", ui.tv.hudPos);
    else url.searchParams.delete("pos");
    if (ui.tv.hudScale && ui.tv.hudScale !== 1) url.searchParams.set("scale", String(ui.tv.hudScale));
    else url.searchParams.delete("scale");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch (_) {}
}

/* --- 6. EVENT BRANDING EDITOR SHEET --- */
function openTVBrandingSheet() {
  const b = ui.tv.branding || { eventName: "", logoUrl: "", accent: "" };
  openSheet(`
    <div class="sheet-title"><span>Event &amp; Sponsor Branding</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <label class="field-label">Event / Pub Name</label>
    <input class="input mb-2" id="tv-br-name" placeholder="e.g. Friday Night Open" value="${esc(b.eventName || "")}" maxlength="40">
    <label class="field-label">Logo URL (or upload below)</label>
    <input class="input mb-2" id="tv-br-logo" placeholder="https://... or upload image" value="${esc(b.logoUrl || "")}">
    <input type="file" accept="image/*" class="input mb-2" onchange="uploadTVBrandLogo(this)">
    <label class="field-label">Custom Accent Color (optional)</label>
    <div class="row mb-2" style="gap:8px;">
      <input type="color" class="color-input-native" id="tv-br-accent" value="${/^#[0-9a-f]{6}$/i.test(b.accent || "") ? b.accent : "#71e3ed"}">
      <button class="btn btn-xs btn-ghost" onclick="ui.tv.branding={eventName:'',logoUrl:'',accent:''}; saveUIPrefs(); broadcastTVState(); openTVBrandingSheet();">Reset Branding</button>
    </div>
    <button class="btn btn-primary btn-block" onclick="saveTVBranding()">Apply to TV</button>
  `);
}

function uploadTVBrandLogo(input) {
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 140;
      const ratio = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.width * ratio));
      cv.height = Math.max(1, Math.round(img.height * ratio));
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      const el = document.getElementById("tv-br-logo");
      if (el) el.value = cv.toDataURL("image/png");
    };
    img.src = String(reader.result);
  };
  reader.readAsDataURL(file);
}

function saveTVBranding() {
  const eventName = (document.getElementById("tv-br-name")?.value || "").trim();
  const logoUrl = (document.getElementById("tv-br-logo")?.value || "").trim();
  const accent = (document.getElementById("tv-br-accent")?.value || "").trim();
  ui.tv.branding = { eventName, logoUrl, accent: eventName || logoUrl ? accent : "" };
  saveUIPrefs();
  broadcastTVState();
  closeSheet();
  toast("TV branding updated", "em");
}

/* --- 7. TV KEYBOARD SHORTCUTS --- */
function initTVKeyboardShortcuts() {
  if (window.__tvKeysBound) return;
  window.__tvKeysBound = true;
  window.addEventListener("keydown", (e) => {
    if (!ui.tv.isTVMode) return;
    const tag = (e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "");
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (typeof tvWallState !== "undefined" && tvWallState.active) {
      if (k === "f") { e.preventDefault(); toggleTVFullscreen(); }
      return;
    }
    if (k === "1") { e.preventDefault(); setTVLayout("clean"); }
    else if (k === "2") { e.preventDefault(); setTVLayout("stats"); }
    else if (k === "3") { e.preventDefault(); setTVLayout("hud"); }
    else if (k === "4") { e.preventDefault(); setTVLayout("tourney"); }
    else if (k === "t") { e.preventDefault(); toggleTaleOfTape(); }
    else if (k === "b") { e.preventDefault(); cycleHudBg(); }
    else if (k === "f") { e.preventDefault(); toggleTVFullscreen(); }
    else if (k === "q") { e.preventDefault(); toggleTVQROverlay(); }
    else if (k === "p" && ui.tv.layout === "hud") { e.preventDefault(); cycleHudPos(); }
    else if (e.code === "Space" && ui.tv.layout === "hud") { e.preventDefault(); stepHudStat(1); }
    else if (k === "escape" && ui.tv.qrOverlay) { e.preventDefault(); toggleTVQROverlay(false); }
  });
}
