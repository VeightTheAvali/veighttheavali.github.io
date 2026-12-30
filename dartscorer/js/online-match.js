"use strict";

/* ============================================================================
   REMOTE LIVE ONLINE 1v1 X01 MATCHES OVER FIREBASE RTDB
   onlineMatches/{code} = {
     code, status ("waiting"|"playing"|"finished"),
     createdAt, updatedAt,
     host: { uid, handle, name, color, flag },
     guest: { uid, handle, name, color, flag },
     config: { startScore, inMode, outMode, formatType, legsTarget, setsTarget, alternateThrow, twoClearLegs },
     stateJson: "<JSON string of live match>"
   }
   ============================================================================ */

let onlineMatchUnsub = null;
let activeOnlineCode = null;
let activeOnlineRole = null; // "host" | "guest"
let lastOnlineSyncTs = 0;

function stopOnlineMatchListener() {
  if (onlineMatchUnsub) {
    try { onlineMatchUnsub(); } catch (_) {}
    onlineMatchUnsub = null;
  }
  activeOnlineCode = null;
  activeOnlineRole = null;
}

function isOnlineOpponentTurn(m) {
  if (!m || !m.meta || !m.meta.onlineRoom) return false;
  if (!isSignedInAccount()) return true;
  const curId = m.players[m.currentTurnIndex]?.id;
  const info = getPlayer(curId);
  return !!(info && info.linkedUid && info.linkedUid !== ui.account.user.uid);
}

function ensureOnlinePlayerProfile(profileObj) {
  if (!profileObj || !profileObj.uid) return null;
  const myUid = isSignedInAccount() ? ui.account.user.uid : "";
  if (profileObj.uid === myUid) {
    const sp = getSelfPlayer();
    if (sp) return sp.id;
  }
  const existing = state.players.find(p => p.linkedUid === profileObj.uid);
  if (existing) return existing.id;

  const id = "online_" + profileObj.uid;
  if (!Array.isArray(state.archivedPlayers)) state.archivedPlayers = [];
  state.archivedPlayers = state.archivedPlayers.filter(x => x.id !== id);
  state.archivedPlayers.push({
    id,
    name: profileObj.name || "Opponent",
    color: profileObj.color || "#9c85ff",
    flag: profileObj.flag || "",
    seed: "",
    linkedUid: profileObj.uid,
    linkedHandle: profileObj.handle || ""
  });
  return id;
}

function getMyOnlineIdentity() {
  const p = ui.account.profile || {};
  const sp = getSelfPlayer();
  return {
    uid: ui.account.user.uid,
    handle: p.handle || "",
    name: sp?.name || p.name || ui.account.user.displayName || "Player",
    color: sp?.color || p.color || "#71e3ed",
    flag: sp?.flag || p.flag || ""
  };
}

function buildOnlineShareUrl(code) {
  try {
    const u = new URL("index.html", window.location.href);
    u.search = "";
    u.hash = "";
    u.searchParams.set("online", cleanRoomCode(code));
    return u.toString();
  } catch (_) {
    return `https://www.veight.dev/dartscorer/?online=${encodeURIComponent(cleanRoomCode(code))}`;
  }
}

async function hostOnlineMatch() {
  if (!isSignedInAccount()) {
    toast("Sign in to your account to play Online Matches", "am");
    openAccountSheet();
    return;
  }
  try {
    const { db } = await ensureFirebaseApp();
    const code = generateRoomCode();
    const host = getMyOnlineIdentity();
    const s = ui.setup;
    const cfg = {
      startScore: s.isCustom ? s.customScore : s.startScore,
      inMode: s.inMode,
      outMode: s.outMode,
      formatType: s.formatType,
      legsTarget: s.legs,
      setsTarget: s.sets,
      alternateThrow: s.alternateThrow,
      twoClearLegs: s.twoClearLegs,
      suddenDeathCap: s.suddenDeathCap,
      coPrompt: s.coPrompt,
      tvLayout: "off"
    };

    await db.ref(`onlineMatches/${code}`).set({
      code,
      status: "waiting",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      host,
      guest: null,
      config: cfg,
      stateJson: ""
    });

    activeOnlineCode = code;
    activeOnlineRole = "host";
    watchOnlineMatchRoom(db, code, "host");
    openOnlineLobbySheet(code, cfg);
    toast(`Online Room ${code} created`, "em");
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

async function joinOnlineMatch(rawCode) {
  if (!isSignedInAccount()) {
    toast("Sign in to your account to join an Online Match", "am");
    openAccountSheet();
    return;
  }
  const code = cleanRoomCode(rawCode);
  if (code.length < 4 || code.length > 8) {
    toast("Enter a valid Room Code", "am");
    return;
  }
  try {
    const { db } = await ensureFirebaseApp();
    const roomRef = db.ref(`onlineMatches/${code}`);
    const snap = await roomRef.once("value");
    if (!snap.exists()) {
      toast(`Online Room ${code} not found`, "cr");
      return;
    }
    const room = snap.val();
    const me = getMyOnlineIdentity();

    if (room.host?.uid === me.uid) {
      activeOnlineCode = code;
      activeOnlineRole = "host";
      watchOnlineMatchRoom(db, code, "host");
      if (room.status === "waiting") openOnlineLobbySheet(code, room.config);
      return;
    }
    if (room.guest && room.guest.uid === me.uid) {
      activeOnlineCode = code;
      activeOnlineRole = "guest";
      watchOnlineMatchRoom(db, code, "guest");
      closeSheet();
      toast(`Rejoined Online Room ${code}`, "em");
      return;
    }
    if (room.guest && room.guest.uid !== me.uid) {
      toast("This room already has 2 players", "am");
      return;
    }

    const hostId = "online_" + room.host.uid;
    const guestId = "online_" + me.uid;
    ensureOnlinePlayerProfile(room.host);
    ensureOnlinePlayerProfile(me);

    const match = createMatchObject(room.config || {}, [hostId, guestId], "casual", {
      onlineRoom: code,
      hostUid: room.host.uid,
      guestUid: me.uid
    });
    match.undoStack = [];

    await roomRef.update({
      guest: me,
      status: "playing",
      updatedAt: Date.now(),
      stateJson: JSON.stringify(match)
    });

    activeOnlineCode = code;
    activeOnlineRole = "guest";
    watchOnlineMatchRoom(db, code, "guest");
    closeSheet();
    toast(`Joined @${room.host.handle || room.host.name}'s match!`, "em");
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}

function applyRemoteOnlineMatchState(room, role) {
  if (!room || !room.stateJson) return;
  let remoteMatch;
  try { remoteMatch = JSON.parse(room.stateJson); } catch (_) { return; }
  if (!remoteMatch || !remoteMatch.id) return;

  // Ensure both player profiles exist in local state so names/colors/linkedUid resolve
  const hostLocalId = ensureOnlinePlayerProfile(room.host);
  const guestLocalId = ensureOnlinePlayerProfile(room.guest);
  const hostWireId = "online_" + room.host.uid;
  const guestWireId = "online_" + room.guest.uid;

  // Map wire IDs to our local IDs (so "Me" maps to our own selfPlayer.id!)
  const localCopy = JSON.parse(JSON.stringify(remoteMatch));
  if (hostLocalId && hostLocalId !== hostWireId) remapPlayerIdInX01Match(localCopy, hostWireId, hostLocalId);
  if (guestLocalId && guestLocalId !== guestWireId) remapPlayerIdInX01Match(localCopy, guestWireId, guestLocalId);
  localCopy.meta = {
    ...(localCopy.meta || {}),
    onlineRoom: room.code,
    hostUid: room.host.uid,
    guestUid: room.guest.uid
  };

  if (room.status === "finished" && localCopy.winnerId) {
    stopOnlineMatchListener();
    state.savedMatches = state.savedMatches.filter(x => x.id !== localCopy.id);
    if (!state.completedMatches.some(x => x.id === localCopy.id)) {
      localCopy.undoStack = [];
      state.completedMatches.unshift(localCopy);
      saveState();
      if (role === "host") queueGlobalEloForMatch(localCopy);
    }
    if (ui.activeMatchId === localCopy.id) {
      ui.activeMatchId = null;
      ui.visitDarts = [];
      ui.keypadBuf = "";
      toast(`Online match complete — ${getPlayer(localCopy.winnerId).name} wins!`, "em");
      render();
    }
    return;
  }

  // Merge into savedMatches and activate
  const existingIdx = state.savedMatches.findIndex(x => x.id === localCopy.id);
  const existing = existingIdx >= 0 ? state.savedMatches[existingIdx] : null;
  if (existing && (existing.updatedAt || 0) >= (localCopy.updatedAt || 0) && existing.visits.length === localCopy.visits.length) {
    return;
  }
  // Clear stale local undoStack on remote updates so opponent undo can never pop 2-visits-old state
  localCopy.undoStack = [];
  if (existingIdx >= 0) state.savedMatches[existingIdx] = localCopy;
  else state.savedMatches.unshift(localCopy);

  if (ui.activeMatchId !== localCopy.id) {
    closeSheet();
    ui.activeMatchId = localCopy.id;
  }
  ui.visitDarts = [];
  ui.keypadBuf = "";
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  broadcastTVState();
  render();
}

function watchOnlineMatchRoom(db, code, role) {
  stopOnlineMatchListener();
  activeOnlineCode = code;
  activeOnlineRole = role;
  const ref = db.ref(`onlineMatches/${code}`);
  const fn = (snap) => {
    const room = snap.val();
    if (!room) {
      stopOnlineMatchListener();
      toast("Online room closed", "am");
      return;
    }
    if (room.status === "playing" || room.status === "finished") {
      applyRemoteOnlineMatchState(room, role);
    }
  };
  ref.on("value", fn);
  onlineMatchUnsub = () => ref.off("value", fn);
}

async function reattachOnlineMatchIfNeeded(m) {
  if (!m || !m.meta || !m.meta.onlineRoom || !isSignedInAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    const myUid = ui.account.user.uid;
    const role = m.meta.hostUid === myUid ? "host" : "guest";
    watchOnlineMatchRoom(db, m.meta.onlineRoom, role);
  } catch (_) {}
}

function toWireOnlineMatch(m) {
  const wire = JSON.parse(JSON.stringify(m));
  wire.undoStack = [];
  const hostUid = m.meta?.hostUid;
  const guestUid = m.meta?.guestUid;
  wire.players.forEach(p => {
    const info = getPlayer(p.id);
    if (info?.linkedUid === hostUid && p.id !== "online_" + hostUid) {
      remapPlayerIdInX01Match(wire, p.id, "online_" + hostUid);
    } else if (info?.linkedUid === guestUid && p.id !== "online_" + guestUid) {
      remapPlayerIdInX01Match(wire, p.id, "online_" + guestUid);
    }
  });
  return wire;
}

async function pushOnlineMatchState(m) {
  if (!m || !m.meta || !m.meta.onlineRoom || !isSignedInAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    const wire = toWireOnlineMatch(m);
    lastOnlineSyncTs = Date.now();
    await db.ref(`onlineMatches/${m.meta.onlineRoom}`).update({
      updatedAt: lastOnlineSyncTs,
      stateJson: JSON.stringify(wire)
    });
  } catch (err) {
    console.error("Failed to push online match state:", err);
  }
}

async function pushOnlineMatchFinished(completedMatch) {
  if (!completedMatch || !completedMatch.meta || !completedMatch.meta.onlineRoom || !isSignedInAccount()) return;
  try {
    const { db } = await ensureFirebaseApp();
    const wire = toWireOnlineMatch(completedMatch);
    await db.ref(`onlineMatches/${completedMatch.meta.onlineRoom}`).update({
      status: "finished",
      updatedAt: Date.now(),
      stateJson: JSON.stringify(wire)
    });
    stopOnlineMatchListener();
  } catch (err) {
    console.error("Failed to finalize online match:", err);
  }
}

function openOnlineLobbySheet(code, cfg) {
  const url = buildOnlineShareUrl(code);
  let qrSvg = "";
  try {
    if (typeof qrcode === "function") {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      qrSvg = qr.createSvgTag({ cellSize: 4, margin: 2 });
    }
  } catch (_) {}

  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("radio", 16)} Online Match Lobby</span>
      <button class="icon-btn" onclick="cancelOnlineLobby('${code}')">${uiIcon("close", 15)}</button>
    </div>
    <div class="card" style="text-align:center;">
      <div class="text-xs muted mb-1">Share this room code or link with your opponent. The match starts automatically when they join!</div>
      <div class="num" style="font-family:var(--font-display);font-size:36px;font-weight:800;letter-spacing:0.16em;color:var(--accent);margin:6px 0;">${esc(code)}</div>
      <div class="pill pill-em num mb-2">${cfg?.startScore || 501} · ${cfg?.formatType === "bestOf" ? "BO" : "FT"}${cfg?.legsTarget || 3}L · Global Elo Rated</div>
      ${qrSvg ? `<div class="tv-qr-box">${qrSvg}</div>` : ""}
      <div class="tv-url-row mt-2">
        <input class="input" id="online-share-url" value="${esc(url)}" readonly>
        <button class="btn btn-xs btn-primary" onclick="navigator.clipboard?.writeText(document.getElementById('online-share-url').value).then(()=>toast('Invite link copied','em')).catch(()=>toast('Copy failed','am'))">${uiIcon("copy", 12)} Copy</button>
      </div>
    </div>
    <button class="btn btn-sm btn-danger btn-block" onclick="cancelOnlineLobby('${code}')">Cancel Room</button>
  `);
}

async function cancelOnlineLobby(code) {
  stopOnlineMatchListener();
  try {
    const { db } = await ensureFirebaseApp();
    await db.ref(`onlineMatches/${code}`).remove().catch(() => {});
  } catch (_) {}
  closeSheet();
  toast("Online lobby closed", "am");
}

function openOnlineMatchSheet(prefillCode = "") {
  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("radio", 16)} Live Online 1v1 Match</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="card">
      <div class="card-title"><span>Host a Room</span><span class="pill pill-em">Global Elo</span></div>
      <div class="text-xs muted mb-2">Uses your current X01 format (${ui.setup.isCustom ? ui.setup.customScore : ui.setup.startScore}, ${ui.setup.formatType === "bestOf" ? "BO" : "FT"}${ui.setup.legs}L). Both players score on their own phone with live turn locking.</div>
      <button class="btn btn-primary btn-block" onclick="hostOnlineMatch()">Create Online Room</button>
    </div>
    <form class="card" onsubmit="event.preventDefault(); joinOnlineMatch(document.getElementById('online-join-code').value);">
      <div class="card-title"><span>Join Friend's Room</span></div>
      <div class="row" style="gap:6px;">
        <input class="input num" id="online-join-code" placeholder="ROOM CODE" value="${esc(cleanRoomCode(prefillCode))}" maxlength="8" style="text-transform:uppercase;letter-spacing:0.12em;">
        <button type="submit" class="btn btn-amber">Join</button>
      </div>
    </form>
  `);
}
