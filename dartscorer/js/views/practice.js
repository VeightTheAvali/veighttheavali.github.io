"use strict";

/* 15. Practice Tab */
function renderPracticeTab() {
  const p = ui.practice;
  const body = document.getElementById("shell-body");
  const modeBtns = [
    ["atc", "Clock"],
    ["bobs27", "Bob's 27"],
    ["c121", "121 CO"],
    ["jdc", "JDC"],
    ["target99", "99 Darts"]
  ];

  let modeOptionsHTML = "";
  if (p.mode === "atc") {
    modeOptionsHTML = `
      <label class="field-label">Target Beds</label>
      <div class="seg mb-2">
        <button class="seg-btn ${p.atcTargetMode === "single" ? "active-sl" : ""}" onclick="ui.practice.atcTargetMode='single'; render();">Singles</button>
        <button class="seg-btn ${p.atcTargetMode === "double" ? "active-em" : ""}" onclick="ui.practice.atcTargetMode='double'; render();">Doubles</button>
        <button class="seg-btn ${p.atcTargetMode === "treble" ? "active-am" : ""}" onclick="ui.practice.atcTargetMode='treble'; render();">Trebles</button>
      </div>
      <div class="toggle-row">
        <div><div class="fw-bold text-sm">Include Bull at End</div></div>
        <div class="switch ${p.atcIncludeBull ? "on" : ""}" onclick="ui.practice.atcIncludeBull=!ui.practice.atcIncludeBull; render();"></div>
      </div>
      <div class="toggle-row">
        <div><div class="fw-bold text-sm">Skip +2 / +3 on Double/Treble</div><div class="text-xs muted">Applies in Singles mode</div></div>
        <div class="switch ${p.atcSkip ? "on" : ""}" onclick="ui.practice.atcSkip=!ui.practice.atcSkip; render();"></div>
      </div>
    `;
  } else if (p.mode === "bobs27") {
    modeOptionsHTML = `
      <div class="toggle-row">
        <div><div class="fw-bold text-sm">Include Bull (Final Round)</div></div>
        <div class="switch ${p.bobsIncludeBull ? "on" : ""}" onclick="ui.practice.bobsIncludeBull=!ui.practice.bobsIncludeBull; render();"></div>
      </div>
      <div class="toggle-row">
        <div><div class="fw-bold text-sm">Classic Bust Rule</div><div class="text-xs muted">Off = continue into negative scores</div></div>
        <div class="switch ${p.bobsClassicBust ? "on" : ""}" onclick="ui.practice.bobsClassicBust=!ui.practice.bobsClassicBust; render();"></div>
      </div>
    `;
  } else if (p.mode === "c121") {
    modeOptionsHTML = `
      <div class="muted text-xs mb-2">Check out the target within your dart limit to move up +1; fail and drop -1 down to your safety floor.</div>
      <div class="grid-3 mb-2">
        <div>
          <label class="field-label">Start</label>
          <select class="select" onchange="ui.practice.c121Start=parseInt(this.value,10);">
            ${[101, 121, 130, 140, 150, 170].map(n => `<option value="${n}" ${p.c121Start === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="field-label">Darts</label>
          <select class="select" onchange="ui.practice.c121Darts=parseInt(this.value,10);">
            ${[6, 9, 12].map(n => `<option value="${n}" ${p.c121Darts === n ? "selected" : ""}>${n} Darts</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="field-label">Safety Floor</label>
          <select class="select" onchange="ui.practice.c121Floor=parseInt(this.value,10);">
            <option value="121" ${p.c121Floor === 121 ? "selected" : ""}>121</option>
            <option value="100" ${p.c121Floor === 100 ? "selected" : ""}>100</option>
            <option value="40" ${p.c121Floor === 40 ? "selected" : ""}>None (40)</option>
          </select>
        </div>
      </div>
      <label class="field-label">Out Rule</label>
      <div class="seg">
        <button class="seg-btn ${p.c121OutMode === "double" ? "active-em" : ""}" onclick="ui.practice.c121OutMode='double'; render();">Double Out</button>
        <button class="seg-btn ${p.c121OutMode === "straight" ? "active-em" : ""}" onclick="ui.practice.c121OutMode='straight'; render();">Straight Out</button>
        <button class="seg-btn ${p.c121OutMode === "master" ? "active-em" : ""}" onclick="ui.practice.c121OutMode='master'; render();">Master Out</button>
      </div>
    `;
  } else if (p.mode === "jdc") {
    modeOptionsHTML = `
      <div class="muted text-xs">
        <strong>18-Round Classic JDC Routine:</strong><br>
        • Rounds 1–5: <strong>10–14</strong> (face × mult, +100 Shanghai bonus)<br>
        • Rounds 6–12: <strong>D1–D6 + Bull</strong> (50 pts / 100 pts per hit)<br>
        • Rounds 13–18: <strong>15–20</strong> (face × mult, +100 Shanghai bonus)<br>
        Earn JDC shirt tiers from White (&lt;150) up to Gold (550+).
      </div>
    `;
  } else {
    const targets = ["T20", "T19", "T18", "D20", "D16", "D12", "D8", "BULL", "25", "S20"];
    modeOptionsHTML = `
      <div class="grid-2 mb-2">
        <div>
          <label class="field-label">Target Bed</label>
          <select class="select" onchange="ui.practice.t99Target=this.value;">
            ${targets.map(t => `<option value="${t}" ${p.t99Target === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="field-label">Total Darts</label>
          <select class="select" onchange="ui.practice.t99TotalDarts=parseInt(this.value,10);">
            ${[50, 99, 100].map(n => `<option value="${n}" ${p.t99TotalDarts === n ? "selected" : ""}>${n} Darts</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="text-xs muted">Tracks hit %, streaks, and plots a dedicated scatter heatmap when using Dartboard input.</div>
    `;
  }

  const labelMap = { atc: "Around the Clock", bobs27: "Bob's 27", c121: "121 Checkout", jdc: "JDC Challenge", target99: "Target Darts" };
  const metricMeta = {
    atc: { label: "Darts to Finish", unit: "d", lowerBetter: true, val: h => h.darts || 0 },
    bobs27: { label: "Final Score", unit: " pts", lowerBetter: false, val: h => h.score || 0 },
    c121: { label: "Peak Target", unit: "", lowerBetter: false, val: h => h.score || 0 },
    jdc: { label: "JDC Score", unit: " pts", lowerBetter: false, val: h => h.score || 0 },
    target99: { label: "Hit Rate", unit: "%", lowerBetter: false, val: h => h.darts ? Math.round((h.hits / h.darts) * 100) : 0 }
  }[p.mode];

  const drillSessions = state.practiceHistory
    .filter(h => h.type === p.mode && (!p.playerId || h.playerId === p.playerId))
    .slice(0, 20)
    .reverse();
  const metricVals = drillSessions.map(metricMeta.val);
  const hitPctVals = drillSessions.map(h => h.darts ? Math.round((h.hits / h.darts) * 100) : 0);
  const bestVal = metricVals.length
    ? (metricMeta.lowerBetter ? Math.min(...metricVals) : Math.max(...metricVals))
    : null;
  const avgVal = metricVals.length
    ? (metricVals.reduce((a, b) => a + b, 0) / metricVals.length).toFixed(1)
    : null;

  body.innerHTML = `
    <div class="${state.practiceHistory.length ? "tab-grid" : ""}">
      <div class="tab-col">
        <div class="card">
          <div class="card-title"><span>Practice Drill</span></div>
          <div class="seg mb-2" style="overflow-x:auto;">
            ${modeBtns.map(([k, lbl]) => `<button class="seg-btn ${p.mode === k ? "active-em" : ""}" style="font-size:11px;padding:6px 4px;" onclick="ui.practice.mode='${k}'; render();">${lbl}</button>`).join("")}
          </div>
          <label class="field-label">Player</label>
          <select class="select mb-2" onchange="ui.practice.playerId=this.value; render();">
            ${state.players.map(pl => `<option value="${pl.id}" ${p.playerId === pl.id ? "selected" : ""}>${esc(pl.name)}</option>`).join("")}
          </select>
          <label class="field-label">Input Method</label>
          <div class="seg mb-2">
            <button class="seg-btn ${p.inputMode === "buttons" ? "active-em" : ""}" onclick="ui.practice.inputMode='buttons'; render();">Quick Buttons</button>
            <button class="seg-btn ${p.inputMode === "board" ? "active-em" : ""}" onclick="ui.practice.inputMode='board'; render();">Dartboard</button>
          </div>
          ${modeOptionsHTML}
          <button class="btn btn-primary btn-block mt-2" style="height:46px;" onclick="startPractice()">Start Practice</button>
        </div>
      </div>

      ${state.practiceHistory.length ? `
        <div class="tab-col">
          <div class="card">
            <div class="card-title">
              <span>${labelMap[p.mode]} Progress</span>
              <span class="pill num">${drillSessions.length} session${drillSessions.length === 1 ? "" : "s"}</span>
            </div>
            ${drillSessions.length ? `
              <div class="row-between text-xs mb-2 num">
                <span>Best: <strong style="color:var(--emerald-text);">${bestVal}${metricMeta.unit}</strong></span>
                <span>Avg: <strong>${avgVal}${metricMeta.unit}</strong></span>
                <span class="muted">${p.mode === "target99" ? "● Hit %" : `<span style="color:#71e3ed;">● ${metricMeta.label}</span>`}</span>
              </div>
              <canvas id="practice-progress-cv" class="chart-canvas"></canvas>
            ` : `
              <div class="text-xs muted" style="text-align:center; padding:18px 8px;">Complete a ${labelMap[p.mode]} session with ${esc(getPlayer(p.playerId).name)} to chart progress.</div>
            `}
          </div>

          <div class="card">
            <div class="card-title"><span>Recent Sessions</span></div>
            ${state.practiceHistory.slice(0, 10).map(h => {
              const valLbl = h.type === "atc"
                ? h.darts + "d"
                : h.type === "c121"
                  ? "Peak " + h.score
                  : h.type === "target99"
                    ? `${h.hits}/${h.darts} ${h.targetLabel || ""}`
                    : h.score + " pts";
              return `
                <div class="order-item">
                  <div>
                    <div class="fw-bold text-sm">${labelMap[h.type] || h.type} · ${esc(getPlayer(h.playerId).name)}</div>
                    <div class="text-xs muted num">${h.hits}/${h.darts} hits (${h.darts ? ((h.hits / h.darts) * 100).toFixed(0) : 0}%)</div>
                  </div>
                  <span class="pill ${h.bustedOut ? "pill-cr" : "pill-em"} num">${valLbl}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}
    </div>
  `;

  if (drillSessions.length && typeof drawLineChartCanvas === "function") {
    requestAnimationFrame(() => {
      const opts = p.mode === "target99" ? { minY: 0, maxY: 100, suffix: "%" } : { suffix: metricMeta.unit === "%" ? "%" : "" };
      const series = p.mode === "target99"
        ? [{ label: "Hit %", color: "#71e3ed", values: hitPctVals }]
        : [{ label: metricMeta.label, color: "#71e3ed", values: metricVals }];
      drawLineChartCanvas("practice-progress-cv", series, opts);
    });
  }
}

function renderActivePractice() {
  const s = ui.practice.active;
  const pInfo = getPlayer(s.playerId);
  const body = document.getElementById("shell-body");
  const hdrTitle = { atc: "Around the Clock", bobs27: "Bob's 27", c121: "121 Checkout", jdc: "JDC Challenge", target99: `${s.totalLimit} Darts · ${s.targetLabel}` }[s.type] || "Practice";

  document.getElementById("shell-header").innerHTML = `
    <div class="hdr-row">
      <button class="btn btn-xs btn-ghost" onclick="openConfirm({title:'End Practice?',message:'${s.type === "c121" ? "Finish and save this 121 session?" : "Exit this practice session without saving?"}',confirmText:'${s.type === "c121" ? "Finish & Save" : "Exit"}',danger:${s.type !== "c121"},onConfirm:()=>finishPracticeSession(${s.type === "c121"})})">← ${s.type === "c121" ? "Finish" : "Exit"}</button>
      <span class="pill pill-em">${hdrTitle}</span>
      <button class="icon-btn" onclick="undoPracticeDart()" title="Undo">${uiIcon("undo", 15)}</button>
    </div>
  `;

  if (s.type === "atc") {
    const tgt = s.targets[s.index];
    const lbl = tgt === 25 ? "BULL" : (s.targetMode === "double" ? "D" : s.targetMode === "treble" ? "T" : "S") + tgt;
    const hl = { val: tgt, mult: tgt === 25 ? 2 : (s.targetMode === "double" ? 2 : s.targetMode === "treble" ? 3 : 1) };

    body.innerHTML = `
      <div class="match-layout">
        <div class="practice-info-col">
          <div class="card" style="text-align:center; padding:12px; margin:0;">
            <div class="text-xs muted fw-bold">${esc(pInfo.name)} · Progress ${s.index + 1}/${s.targets.length}</div>
            <div style="font-size:48px;font-weight:900;color:var(--emerald);line-height:1.05;" class="num">${lbl}</div>
            <div class="row num" style="justify-content:center;gap:14px;margin-top:4px;">
              <span class="text-xs muted">Darts: <strong>${s.darts}</strong></span>
              <span class="text-xs muted">Hit %: <strong>${s.darts ? ((s.hits / s.darts) * 100).toFixed(0) : 0}%</strong></span>
            </div>
          </div>
        </div>
        <div class="match-input-col">
          ${ui.practice.inputMode === "board" ? `
            <div class="board-wrap" id="pr-board-box"></div>
            <div class="dbd-actions" style="grid-template-columns:1fr 1fr;">
              <button style="color:var(--crimson-text);" onclick="recordATCDart(0)">MISS</button>
              <button onclick="undoPracticeDart()">${uiIcon("undo", 13)} Undo</button>
            </div>
          ` : `
            <div class="thumb-zone" style="justify-content:center;gap:8px;">
              <button class="btn btn-primary" style="height:64px;font-size:18px;" onclick="recordATCDart(1)">HIT ${lbl}</button>
              ${s.skip && s.targetMode === "single" && tgt !== 25 ? `
                <div class="grid-2">
                  <button class="btn btn-amber" style="height:52px;" onclick="recordATCDart(2)">DOUBLE (+2)</button>
                  <button class="btn btn-amber" style="height:52px;" onclick="recordATCDart(3)">TREBLE (+3)</button>
                </div>
              ` : ""}
              <button class="btn btn-danger" style="height:56px;font-size:16px;" onclick="recordATCDart(0)">MISS</button>
            </div>
          `}
        </div>
      </div>
    `;

    if (ui.practice.inputMode === "board") {
      requestAnimationFrame(() => {
        mountInteractiveBoard(document.getElementById("pr-board-box"), {
          id: "pr-atc-cv",
          highlightTarget: hl,
          onThrow: (hit) => {
            const match = tgt === 25 ? (hit.base === 25) : (hit.base === tgt && (s.targetMode === "single" || (s.targetMode === "double" && hit.mult === 2) || (s.targetMode === "treble" && hit.mult === 3)));
            recordATCDart(match ? hit.mult : 0, { x: hit.x, y: hit.y });
          }
        });
      });
    }
  } else if (s.type === "bobs27") {
    const r = s.rounds[s.roundIdx];
    const hl = { val: r.target, mult: 2 };
    body.innerHTML = `
      <div class="match-layout">
        <div class="practice-info-col">
          <div class="card" style="text-align:center; padding:10px; margin:0;">
            <div class="row-between text-xs muted fw-bold">
              <span>${esc(pInfo.name)}</span>
              <span class="num">Round ${s.roundIdx + 1}/${s.rounds.length}</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-around;margin-top:4px;">
              <div><div class="text-xs muted">TARGET</div><div style="font-size:36px;font-weight:900;color:var(--amber);line-height:1;" class="num">${r.label}</div></div>
              <div><div class="text-xs muted">SCORE</div><div style="font-size:36px;font-weight:900;color:${s.score <= 0 ? "var(--crimson)" : "var(--emerald)"};line-height:1;" class="num">${s.score}</div></div>
            </div>
            <div class="text-xs muted mt-1 num">Value: ±${r.pts} pts · Peak: ${s.highScore}</div>
          </div>
        </div>
        <div class="match-input-col">
          ${ui.practice.inputMode === "board" ? `
            <div class="visit-strip num">
              ${[0, 1, 2].map(i => {
                const d = s.boardDarts[i];
                return `<div class="v-slot ${d ? (d.isHit ? "filled" : "") : ""}">${d ? esc(d.label) : "D" + (i + 1)}</div>`;
              }).join("")}
              <div class="v-total">${s.boardDarts.filter(d => d.isHit).length}H</div>
            </div>
            <div class="board-wrap" id="pr-bobs-box"></div>
            <div class="dbd-actions" style="grid-template-columns:1fr 1fr;">
              <button style="color:var(--crimson-text);" onclick="recordBobsBoardDart({label:'MISS',base:0,mult:0,x:0,y:0})">MISS</button>
              <button onclick="undoPracticeDart()">${uiIcon("undo", 13)} Undo</button>
            </div>
          ` : `
            <div class="thumb-zone" style="justify-content:center;gap:8px;">
              <div class="text-xs muted" style="text-align:center;">How many darts hit <strong>${r.label}</strong>?</div>
              <div class="grid-2">
                <button class="btn btn-danger" style="height:68px;font-size:18px;" onclick="recordBobsRound(0)">0 Hits<br><span class="text-xs num">-${r.pts}</span></button>
                <button class="btn btn-primary" style="height:68px;font-size:18px;" onclick="recordBobsRound(1)">1 Hit<br><span class="text-xs num">+${r.pts}</span></button>
                <button class="btn btn-primary" style="height:68px;font-size:18px;" onclick="recordBobsRound(2)">2 Hits<br><span class="text-xs num">+${r.pts * 2}</span></button>
                <button class="btn btn-amber" style="height:68px;font-size:18px;" onclick="recordBobsRound(3)">3 Hits<br><span class="text-xs num">+${r.pts * 3}</span></button>
              </div>
            </div>
          `}
        </div>
      </div>
    `;

    if (ui.practice.inputMode === "board") {
      requestAnimationFrame(() => {
        mountInteractiveBoard(document.getElementById("pr-bobs-box"), {
          id: "pr-bobs-cv",
          highlightTarget: hl,
          pins: s.boardDarts.filter(d => d.x !== 0 || d.y !== 0),
          onThrow: (hit) => recordBobsBoardDart(hit)
        });
      });
    }
  } else if (s.type === "c121") {
    const dartsThisVisit = Math.min(3 - s.visitDarts.length, s.dartsLeft);
    const co = getCheckout(s.remaining, Math.max(1, dartsThisVisit), s.outMode, pInfo);
    const hl = co ? parseTargetHighlight(co) : null;

    body.innerHTML = `
      <div class="match-layout">
        <div class="practice-info-col">
          <div class="card" style="text-align:center; padding:10px; margin:0;">
            <div class="row-between text-xs muted fw-bold num">
              <span>Target ${s.target} (Peak ${s.peakTarget})</span>
              <span>CO: ${s.checkouts}/${s.attempts} · Streak ${s.streak}</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-around;margin-top:4px;">
              <div><div class="text-xs muted">REMAINING</div><div style="font-size:44px;font-weight:900;color:#fff;line-height:1;" class="num">${s.remaining}</div></div>
              <div><div class="text-xs muted">DARTS LEFT</div><div style="font-size:44px;font-weight:900;color:${s.dartsLeft <= 3 ? "var(--amber)" : "var(--emerald)"};line-height:1;" class="num">${s.dartsLeft}</div></div>
            </div>
            <div class="co-slot mt-1">${co ? `<span class="co-pill num">${co.split(" ").join(" · ")}</span>` : `<span class="last-pill">Set up your finish</span>`}</div>
          </div>
        </div>
        <div class="match-input-col">
          ${ui.practice.inputMode === "board" ? `
            <div class="visit-strip num">
              ${[0, 1, 2].map(i => `<div class="v-slot ${s.visitDarts[i] ? "filled" : ""}">${s.visitDarts[i] ? esc(s.visitDarts[i].label) : "D" + (i + 1)}</div>`).join("")}
              <div class="v-total">${s.visitDarts.reduce((sum, d) => sum + d.points, 0)}</div>
            </div>
            <div class="board-wrap" id="pr-121-box"></div>
            <div class="dbd-actions" style="grid-template-columns:1fr 1fr;">
              <button style="color:var(--crimson-text);" onclick="recordC121Dart({label:'MISS',base:0,mult:0,points:0})">MISS</button>
              <button onclick="undoPracticeDart()">${uiIcon("undo", 13)} Undo</button>
            </div>
          ` : `
            <div class="thumb-zone" style="gap:6px;">
              <div class="grid-2">
                <button class="btn btn-primary" style="height:46px;" onclick="recordC121QuickResult(true)">✓ Checked Out (+1)</button>
                <button class="btn btn-danger" style="height:46px;" onclick="recordC121QuickResult(false)">✕ Failed (-1)</button>
              </div>
              <div class="kp-readout num">
                <span class="text-xs muted fw-bold">Visit Score (3 darts)</span>
                <span class="kp-val">${ui.practice.c121Keypad || "0"}</span>
              </div>
              <div class="kp-grid num">
                ${["1","2","3","4","5","6","7","8","9"].map(k => `<button class="kp-btn" onclick="if(ui.practice.c121Keypad.length<3){ui.practice.c121Keypad+= '${k}'; render();}">${k}</button>`).join("")}
                <button class="kp-btn kp-clr" onclick="ui.practice.c121Keypad=''; render();">CLR</button>
                <button class="kp-btn" onclick="if(ui.practice.c121Keypad.length<3){ui.practice.c121Keypad+='0'; render();}">0</button>
                <button class="kp-btn kp-ok" onclick="submitC121VisitScore(ui.practice.c121Keypad || '0')">OK</button>
              </div>
            </div>
          `}
        </div>
      </div>
    `;

    if (ui.practice.inputMode === "board") {
      requestAnimationFrame(() => {
        mountInteractiveBoard(document.getElementById("pr-121-box"), {
          id: "pr-121-cv",
          highlightTarget: hl,
          pins: s.visitDarts.filter(d => typeof d.x === "number"),
          onThrow: (hit) => recordC121Dart(hit, { x: hit.x, y: hit.y })
        });
      });
    }
  } else if (s.type === "jdc") {
    const r = s.rounds[s.roundIdx];
    const tier = getJDCShirtTier(s.score);
    const hl = { val: r.target, mult: r.isDouble ? 2 : 3 };

    body.innerHTML = `
      <div class="match-layout">
        <div class="practice-info-col">
          <div class="card" style="text-align:center; padding:10px; margin:0;">
            <div class="row-between text-xs muted fw-bold num">
              <span>${r.phase} · Round ${s.roundIdx + 1}/${s.rounds.length}</span>
              <span style="color:${tier.color};">${tier.name}</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-around;margin-top:4px;">
              <div><div class="text-xs muted">TARGET</div><div style="font-size:40px;font-weight:900;color:var(--amber);line-height:1;" class="num">${r.label}</div></div>
              <div><div class="text-xs muted">SCORE</div><div style="font-size:40px;font-weight:900;color:var(--emerald);line-height:1;" class="num">${s.score}</div></div>
            </div>
            <div class="text-xs muted mt-1">${r.isDouble ? (r.target === 25 ? "Bull = 100 pts each" : "Double = 50 pts each") : "Face × Mult · S+D+T = +100 Shanghai"}</div>
          </div>
        </div>
        <div class="match-input-col">
          <div class="visit-strip num">
            ${[0, 1, 2].map(i => `<div class="v-slot ${s.roundDarts[i] ? (s.roundDarts[i].pts > 0 ? "filled" : "") : ""}">${s.roundDarts[i] ? esc(s.roundDarts[i].label) : "D" + (i + 1)}</div>`).join("")}
            <div class="v-total">${s.roundDarts.reduce((sum, d) => sum + d.pts, 0)}</div>
          </div>
          ${ui.practice.inputMode === "board" ? `
            <div class="board-wrap" id="pr-jdc-box"></div>
            <div class="dbd-actions" style="grid-template-columns:1fr 1fr;">
              <button style="color:var(--crimson-text);" onclick="recordJDCDart(0)">MISS</button>
              <button onclick="undoPracticeDart()">${uiIcon("undo", 13)} Undo</button>
            </div>
          ` : `
            <div class="thumb-zone" style="justify-content:center;gap:8px;">
              ${r.isDouble ? `
                <button class="btn btn-primary" style="height:68px;font-size:18px;" onclick="recordJDCDart(2)">HIT ${r.label} (+${r.target === 25 ? 100 : 50})</button>
                <button class="btn btn-danger" style="height:58px;font-size:16px;" onclick="recordJDCDart(0)">MISS (0)</button>
              ` : `
                <div class="grid-3">
                  <button class="btn" style="height:66px;font-size:16px;" onclick="recordJDCDart(1)">Single<br><span class="text-xs num">+${r.target}</span></button>
                  <button class="btn btn-primary" style="height:66px;font-size:16px;" onclick="recordJDCDart(2)">Double<br><span class="text-xs num">+${r.target * 2}</span></button>
                  <button class="btn btn-amber" style="height:66px;font-size:16px;" onclick="recordJDCDart(3)">Treble<br><span class="text-xs num">+${r.target * 3}</span></button>
                </div>
                <button class="btn btn-danger" style="height:56px;font-size:16px;" onclick="recordJDCDart(0)">MISS (0)</button>
              `}
            </div>
          `}
        </div>
      </div>
    `;

    if (ui.practice.inputMode === "board") {
      requestAnimationFrame(() => {
        mountInteractiveBoard(document.getElementById("pr-jdc-box"), {
          id: "pr-jdc-cv",
          highlightTarget: hl,
          pins: s.roundDarts.filter(d => typeof d.x === "number"),
          onThrow: (hit) => {
            if (r.isDouble) {
              const ok = r.target === 25 ? hit.label === "BULL" : (hit.mult === 2 && hit.base === r.target);
              recordJDCDart(ok ? 2 : 0, { x: hit.x, y: hit.y });
            } else {
              recordJDCDart(hit.base === r.target ? hit.mult : 0, { x: hit.x, y: hit.y });
            }
          }
        });
      });
    }
  } else if (s.type === "target99") {
    const pct = s.darts ? ((s.hits / s.darts) * 100).toFixed(1) : "0.0";
    body.innerHTML = `
      <div class="match-layout">
        <div class="practice-info-col">
          <div class="card" style="text-align:center; padding:10px; margin:0;">
            <div class="row-between text-xs muted fw-bold num">
              <span>Target: ${esc(s.targetLabel)}</span>
              <span>Darts: ${s.darts} / ${s.totalLimit}</span>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-around;margin-top:4px;">
              <div><div class="text-xs muted">HITS</div><div style="font-size:40px;font-weight:900;color:var(--emerald);line-height:1;" class="num">${s.hits}</div></div>
              <div><div class="text-xs muted">HIT RATE</div><div style="font-size:40px;font-weight:900;color:var(--amber);line-height:1;" class="num">${pct}%</div></div>
            </div>
            <div class="text-xs muted mt-1 num">Streak: ${s.streak} · Best: ${s.bestStreak}</div>
          </div>
        </div>
        <div class="match-input-col">
          ${ui.practice.inputMode === "board" ? `
            <div class="board-wrap" id="pr-t99-box"></div>
            <div class="dbd-actions" style="grid-template-columns:1fr 1fr;">
              <button style="color:var(--crimson-text);" onclick="recordTarget99Dart(false)">MISS</button>
              <button onclick="undoPracticeDart()">${uiIcon("undo", 13)} Undo</button>
            </div>
          ` : `
            <div class="thumb-zone" style="justify-content:center;gap:8px;">
              <div class="grid-2">
                <button class="btn btn-primary" style="height:68px;font-size:18px;" onclick="recordTarget99Dart(true)">HIT ${esc(s.targetLabel)}</button>
                <button class="btn btn-danger" style="height:68px;font-size:18px;" onclick="recordTarget99Dart(false)">MISS</button>
              </div>
              <div class="text-xs muted" style="text-align:center;">Quick 3-Dart Visit Entry:</div>
              <div class="grid-4">
                <button class="btn btn-sm" onclick="recordTarget99Dart(false,null,3,0)">0 / 3</button>
                <button class="btn btn-sm" onclick="recordTarget99Dart(true,null,3,1)">1 / 3</button>
                <button class="btn btn-sm btn-primary" onclick="recordTarget99Dart(true,null,3,2)">2 / 3</button>
                <button class="btn btn-sm btn-amber" onclick="recordTarget99Dart(true,null,3,3)">3 / 3</button>
              </div>
            </div>
          `}
        </div>
      </div>
    `;

    if (ui.practice.inputMode === "board") {
      requestAnimationFrame(() => {
        mountInteractiveBoard(document.getElementById("pr-t99-box"), {
          id: "pr-t99-cv",
          highlightTarget: s.targetSpec,
          pins: s.coords.slice(-6),
          onThrow: (hit) => {
            const sp = s.targetSpec;
            const ok = sp.val === 25
              ? (sp.mult === 2 ? hit.label === "BULL" : hit.label === "25")
              : (hit.base === sp.val && hit.mult === sp.mult);
            recordTarget99Dart(ok, { x: hit.x, y: hit.y });
          }
        });
      });
    }
  }
}

