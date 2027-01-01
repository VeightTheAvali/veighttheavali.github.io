"use strict";

/* ============================================================================
   MULTI-BOARD TV WALL (2–4 LIVE BOARDS SIDE-BY-SIDE ON tv.html)
   URL params:
     ?wall=1
     ?rooms=CODE1,CODE2,CODE3,CODE4
     ?venue=SLUG (optional venue branding + QR code)
   ============================================================================ */

const tvWallState = {
  active: false,
  boards: [], // [{ code, status, payload, unsub }]
  venueSlug: "",
  venueMeta: null,
  venueUnsub: null
};

function startTVWallMode(initialCodes = [], venueSlug = "") {
  tvWallState.active = true;
  tvWallState.venueSlug = cleanVenueSlugWall(venueSlug);
  stopTVWallListeners();
  tvWallState.boards = [];

  const unique = [];
  initialCodes.forEach(c => {
    const clean = cleanRoomCode(c);
    if (clean.length >= 4 && clean.length <= 8 && !unique.includes(clean) && unique.length < 4) {
      unique.push(clean);
    }
  });

  if (tvWallState.venueSlug) {
    subscribeTVWallVenue(tvWallState.venueSlug);
  }

  unique.forEach(code => addTVWallBoard(code, true));
  renderTVWallView();
}

function cleanVenueSlugWall(raw) {
  return String(raw || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
}

function stopTVWallListeners() {
  tvWallState.boards.forEach(b => {
    if (b.unsub) { try { b.unsub(); } catch (_) {} }
  });
  if (tvWallState.venueUnsub) {
    try { tvWallState.venueUnsub(); } catch (_) {}
    tvWallState.venueUnsub = null;
  }
}

function syncTVWallUrl() {
  try {
    const u = new URL(window.location.href);
    u.searchParams.set("wall", "1");
    u.searchParams.delete("room");
    const codes = tvWallState.boards.map(b => b.code).filter(Boolean);
    if (codes.length) u.searchParams.set("rooms", codes.join(","));
    else u.searchParams.delete("rooms");
    if (tvWallState.venueSlug) u.searchParams.set("venue", tvWallState.venueSlug);
    history.replaceState(null, "", u.toString());
  } catch (_) {}
}

function subscribeTVWallVenue(slug) {
  if (tvWallState.venueUnsub) {
    try { tvWallState.venueUnsub(); } catch (_) {}
    tvWallState.venueUnsub = null;
  }
  if (!slug) {
    tvWallState.venueMeta = null;
    return;
  }
  initCloud().then(({ db }) => {
    if (!tvWallState.active || tvWallState.venueSlug !== slug) return;
    const metaRef = db.ref(`venues/${slug}/meta`);
    const boardsRef = db.ref(`venues/${slug}/boards`);
    const metaFn = metaRef.on("value", snap => {
      if (!tvWallState.active || tvWallState.venueSlug !== slug) return;
      tvWallState.venueMeta = snap.val() || null;
      renderTVWallView();
    });
    const boardsFn = boardsRef.on("value", snap => {
      if (!tvWallState.active || tvWallState.venueSlug !== slug) return;
      const bMap = snap.val() || {};
      const entries = Object.values(bMap)
        .filter(b => b && b.roomCode)
        .sort((a, b) => (a.boardNum || 0) - (b.boardNum || 0));
      entries.forEach(entry => {
        const code = cleanRoomCode(entry.roomCode);
        if (code.length >= 4 && !tvWallState.boards.some(b => b.code === code) && tvWallState.boards.length < 4) {
          addTVWallBoard(code, true);
        }
        const bObj = tvWallState.boards.find(b => b.code === code);
        if (bObj) bObj.tourneyLabel = entry.tourneyName ? `${entry.tourneyName} · ${entry.label || "Board " + entry.boardNum}` : "";
      });
      renderTVWallView();
    });
    tvWallState.venueUnsub = () => {
      metaRef.off("value", metaFn);
      boardsRef.off("value", boardsFn);
    };
  }).catch(() => {});
}

function addTVWallBoard(rawCode, skipUrlSync = false) {
  const code = cleanRoomCode(rawCode);
  if (code.length < 4 || code.length > 8) {
    toast("Enter a valid 4–8 character Room Code", "am");
    return;
  }
  if (tvWallState.boards.length >= 4) {
    toast("TV Wall supports up to 4 boards", "am");
    return;
  }
  if (tvWallState.boards.some(b => b.code === code)) {
    toast(`Board ${code} is already on the wall`, "am");
    return;
  }

  const board = { code, status: "connecting", payload: null, unsub: null };
  tvWallState.boards.push(board);
  if (!skipUrlSync) syncTVWallUrl();
  renderTVWallView();

  initCloud().then(({ db }) => {
    if (!tvWallState.active || !tvWallState.boards.includes(board)) return;
    const ref = db.ref(`rooms/${code}/state`);
    const fn = ref.on("value", snap => {
      if (!tvWallState.active || !tvWallState.boards.includes(board)) return;
      const text = snap.val();
      if (!text) {
        board.status = "waiting";
        board.payload = null;
      } else {
        board.status = "live";
        try { board.payload = JSON.parse(text); } catch (_) { board.payload = null; }
      }
      renderTVWallView();
    }, () => {
      board.status = "error";
      if (tvWallState.active) renderTVWallView();
    });
    board.unsub = () => ref.off("value", fn);
  }).catch(() => {
    board.status = "error";
    if (tvWallState.active) renderTVWallView();
  });
}

function removeTVWallBoard(code) {
  const idx = tvWallState.boards.findIndex(b => b.code === code);
  if (idx < 0) return;
  const [removed] = tvWallState.boards.splice(idx, 1);
  if (removed.unsub) { try { removed.unsub(); } catch (_) {} }
  syncTVWallUrl();
  renderTVWallView();
}

function openTVWallAddSheet() {
  openSheet(`
    <div class="sheet-title">
      <span>📺 Multi-Board TV Wall</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="card">
      <div class="card-title"><span>Add Live Board (${tvWallState.boards.length}/4)</span></div>
      <div class="text-xs muted mb-2">Enter the Room Code shown on each phone's TV sheet to display up to 4 dartboards side-by-side.</div>
      <form class="row" style="gap:6px;" onsubmit="event.preventDefault(); const inp=document.getElementById('wall-add-code'); addTVWallBoard(inp.value); inp.value='';">
        <input class="input num" id="wall-add-code" placeholder="ROOM CODE (e.g. AB12C)" maxlength="8" style="text-transform:uppercase; letter-spacing:0.12em;">
        <button type="submit" class="btn btn-sm btn-primary" ${tvWallState.boards.length >= 4 ? "disabled" : ""}>Add</button>
      </form>
    </div>
    <div class="card">
      <div class="card-title"><span>Venue Branding (Optional)</span></div>
      <form class="row" style="gap:6px;" onsubmit="event.preventDefault(); const sl=cleanVenueSlugWall(document.getElementById('wall-venue-slug').value); tvWallState.venueSlug=sl; subscribeTVWallVenue(sl); syncTVWallUrl(); renderTVWallView(); closeSheet();">
        <input class="input" id="wall-venue-slug" value="${esc(tvWallState.venueSlug || "")}" placeholder="e.g. bulls-eye-riviera">
        <button type="submit" class="btn btn-sm">Apply</button>
      </form>
    </div>
  `);
}

function renderTVWallTile(board, idx) {
  const p = board.payload;
  const statusColor = board.status === "live" ? "var(--emerald)" : board.status === "error" ? "var(--crimson)" : "var(--amber)";
  const statusText = board.status === "live" ? "LIVE" : board.status === "connecting" ? "CONNECTING" : board.status === "error" ? "ERROR" : "WAITING";

  let bodyHTML = `
    <div class="tv-wall-empty">
      <div class="fw-black" style="font-size:20px;">Room ${esc(board.code)}</div>
      <div class="text-xs muted mt-1">${board.status === "connecting" ? "Connecting to Firebase…" : "Waiting for match to start on phone…"}</div>
    </div>
  `;

  const m = p && p.match ? p.match : null;
  const formatLabel = m && m.config
    ? `${m.config.startScore || 501} ${m.config.outMode === "straight" ? "SO" : m.config.outMode === "master" ? "MO" : "DO"} · ${m.config.formatType === "bestOf" ? "BO" : "FT"}${m.config.legsTarget || 1}`
    : (p?.formatLabel || "");

  if (p && (p.status === "active" || p.mode === "x01") && m && Array.isArray(m.players)) {
    const setsTarget = m.config?.setsTarget || 1;
    bodyHTML = `
      <div class="tv-wall-players">
        ${m.players.slice(0, 4).map((pl, pIdx) => {
          const isAct = pIdx === m.currentTurnIndex;
          const isStart = pIdx === m.legStarterIndex;
          const st = m.stats && m.stats[pl.id] ? m.stats[pl.id] : {};
          const avg3 = typeof st.avg3 === "number" ? st.avg3 : (typeof pl.avg3 === "number" ? pl.avg3 : 0);
          const scoreVal = pl.liveScore !== undefined ? pl.liveScore : pl.score;
          const col = safeHexColor(pl.color, "#71e3ed");
          return `
            <div class="tv-wall-prow ${isAct ? "active" : ""}" style="--p-accent:${col};">
              <div class="tv-wall-pinfo">
                <div class="tv-wall-pname">
                  <span class="dot" style="background:${col}; width:10px; height:10px;"></span>
                  <span>${esc(pl.name)}</span>
                  ${isStart ? `<span class="starter-mark"></span>` : ""}
                </div>
                <div class="tv-wall-pmeta num">
                  <span>3DA ${Number(avg3 || 0).toFixed(1)}</span>
                  ${pl.checkout ? `<span class="pill pill-em" style="padding:1px 6px; font-size:11px;">${esc(pl.checkout)}</span>` : pl.lastVisit !== null && pl.lastVisit !== undefined ? `<span>Last: ${pl.lastVisit}</span>` : ""}
                </div>
              </div>
              <div class="tv-wall-pscore-col num">
                <div class="tv-wall-legs">
                  ${setsTarget > 1 ? `<span class="leg-badge" style="--p-accent:${col};"><span class="lbl">S</span>${pl.setsWon || 0}</span>` : ""}
                  <span class="leg-badge" style="--p-accent:${col};"><span class="lbl">L</span>${pl.legsWon || 0}</span>
                </div>
                <div class="tv-wall-score">${scoreVal}</div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  } else if (p && p.status === "cricket" && p.cricket && Array.isArray(p.cricket.players)) {
    const cr = p.cricket;
    bodyHTML = `
      <div class="tv-wall-players">
        ${cr.players.slice(0, 4).map((pl, pIdx) => {
          const isAct = pIdx === cr.currentTurnIndex;
          const col = safeHexColor(pl.color, "#71e3ed");
          const closed = [20, 19, 18, 17, 16, 15, 25].filter(t => (pl.marks?.[t] || 0) >= 3);
          return `
            <div class="tv-wall-prow ${isAct ? "active" : ""}" style="--p-accent:${col};">
              <div class="tv-wall-pinfo">
                <div class="tv-wall-pname"><span class="dot" style="background:${col};width:10px;height:10px;"></span><span>${esc(pl.name)}</span></div>
                <div class="tv-wall-pmeta num"><span>MPR ${pl.mpr || "0.0"}</span><span>Closed ${closed.length}/7</span></div>
              </div>
              <div class="tv-wall-pscore-col num">
                <div class="tv-wall-score">${pl.points || 0}</div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  } else if (p && (p.status === "finished" || p.mode === "finished") && m && Array.isArray(m.players)) {
    const winId = p.winner?.id || p.winnerId || m.winnerId;
    const w = m.players.find(x => x.id === winId) || p.winner || m.players[0];
    const wCol = safeHexColor(w?.color, "#71e3ed");
    bodyHTML = `
      <div class="tv-wall-empty">
        <span class="pill pill-em mb-1">MATCH COMPLETE</span>
        <div class="fw-black" style="font-size:26px; color:${wCol};">🏆 ${esc(w?.name || "Winner")}</div>
        <div class="text-sm muted num mt-1">${m.players.map(x => `${esc(x.name)} ${x.legsWon || 0}L`).join(" · ")}</div>
      </div>
    `;
  } else if (p && (p.status === "idle" || p.mode === "idle")) {
    bodyHTML = `
      <div class="tv-wall-empty">
        <span class="pill">READY</span>
        <div class="fw-bold mt-1" style="font-size:17px;">Board ${idx + 1} · Standby</div>
        <div class="text-xs muted mt-1">Start a match on Room ${esc(board.code)}</div>
      </div>
    `;
  }

  return `
    <div class="tv-wall-tile">
      <div class="tv-wall-tile-head">
        <div class="row" style="gap:8px;">
          <span class="dot" style="background:${statusColor}; width:8px; height:8px;"></span>
          <span class="fw-black" style="font-size:13px; letter-spacing:0.04em;">BOARD ${idx + 1}</span>
          <span class="pill num" style="font-size:11px;">${esc(board.code)}</span>
          ${formatLabel ? `<span class="text-xs muted num">${esc(formatLabel)}</span>` : ""}
        </div>
        <div class="row" style="gap:6px;">
          <span class="text-xs muted num">${statusText}</span>
          ${!ui.tv.cleanObs ? `<button class="icon-btn" style="width:24px;height:24px;" onclick="removeTVWallBoard('${board.code}')" title="Remove board">${uiIcon("close", 12)}</button>` : ""}
        </div>
      </div>
      <div class="tv-wall-tile-body">${bodyHTML}</div>
    </div>
  `;
}

function renderTVWallView() {
  const root = document.getElementById("tv-root");
  if (!root) return;
  const count = tvWallState.boards.length;
  const gridClass = count <= 1 ? "cols-1" : count === 2 ? "cols-2" : "cols-2x2";
  const vm = tvWallState.venueMeta;
  const accent = vm?.accent || "var(--accent)";
  const venueUrl = tvWallState.venueSlug ? (() => {
    try {
      const u = new URL("index.html", window.location.href);
      u.search = "";
      u.searchParams.set("venue", tvWallState.venueSlug);
      return u.toString();
    } catch (_) { return ""; }
  })() : "";

  root.innerHTML = `
    <div class="tv-topbar" style="${vm?.accent ? `border-bottom-color:${esc(vm.accent)}55;` : ""}">
      <div class="tv-brand">
        <span class="tv-live-dot" style="background:${accent};"></span>
        <span>${vm?.name ? esc(vm.name) : `Veight<span style="color:var(--accent);">.</span> TV Wall`}</span>
        ${vm?.tagline ? `<span class="pill" style="font-size:11px;">${esc(vm.tagline)}</span>` : `<span class="pill num" style="font-size:11px;">${count} / 4 Boards</span>`}
      </div>
      <div class="tv-controls">
        ${venueUrl ? `<button class="btn btn-xs btn-amber" onclick="openTVWallVenueQR()">Venue QR</button>` : ""}
        ${!ui.tv.cleanObs ? `
          <button class="btn btn-xs btn-primary" onclick="openTVWallAddSheet()">+ Boards</button>
          <button class="btn btn-xs btn-ghost" onclick="toggleTVFullscreen()">Fullscreen</button>
        ` : ""}
      </div>
    </div>
    <div class="tv-wall-grid ${gridClass}">
      ${count ? tvWallState.boards.map((b, i) => renderTVWallTile(b, i)).join("") : `
        <div class="tv-wall-tile" style="justify-content:center; align-items:center; text-align:center; padding:30px;">
          <div class="fw-black" style="font-size:26px; font-family:var(--font-display);">Multi-Board TV Wall</div>
          <div class="muted mt-1 mb-2" style="max-width:440px;">Display up to 4 live dartboards side-by-side on one screen. Enter Room Codes from each phone to start.</div>
          <button class="btn btn-primary" onclick="openTVWallAddSheet()">+ Add Room Code</button>
        </div>
      `}
    </div>
  `;
}

function openTVWallVenueQR() {
  if (!tvWallState.venueSlug) return;
  let url = "";
  try {
    const u = new URL("index.html", window.location.href);
    u.search = "";
    u.searchParams.set("venue", tvWallState.venueSlug);
    url = u.toString();
  } catch (_) { return; }
  const qrHtml = typeof buildQrSvg === "function" ? buildQrSvg(url, 6) : "";
  openSheet(`
    <div class="sheet-title"><span>🍺 ${esc(tvWallState.venueMeta?.name || tvWallState.venueSlug)}</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div style="text-align:center; padding:10px 0;">
      <div style="display:inline-block; background:#fff; padding:12px; border-radius:12px;">${qrHtml}</div>
      <div class="text-sm fw-bold mt-2">Scan to join venue leaderboard</div>
      <div class="text-xs muted mt-1">${esc(url)}</div>
    </div>
  `);
}
