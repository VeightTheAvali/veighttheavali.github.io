"use strict";

/* Phone -> TV sync through Firebase Realtime Database.
   rooms/CODE = { owner: phoneUid, state: "<json>", screens: { id: true } } */

let cloudReady = null;
let authHydratedPromise = null;

// Wait for Firebase Auth to finish restoring any persisted IndexedDB session
// before checking currentUser (prevents signInAnonymously from overwriting an official login).
function waitForFirebaseAuthInit(auth) {
  if (!auth) return Promise.resolve(null);
  if (!authHydratedPromise) {
    authHydratedPromise = (typeof auth.authStateReady === "function"
      ? auth.authStateReady()
      : new Promise((resolve) => {
          const unsub = auth.onAuthStateChanged(
            () => { try { unsub(); } catch (_) {} resolve(); },
            () => { try { unsub(); } catch (_) {} resolve(); }
          );
        })
    ).catch(() => { authHydratedPromise = null; });
  }
  return authHydratedPromise.then(() => auth.currentUser || null);
}

// Start Firebase once; always wait for persisted auth hydration before falling back to anonymous.
function initCloud() {
  if (!cloudReady) {
    cloudReady = new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        // SDK scripts use "defer", so they can load after this file
        if (window.firebase && firebase.auth && firebase.database) return resolve();
        if (Date.now() - started > 8000) return reject(new Error("Firebase did not load (check internet)"));
        setTimeout(check, 120);
      };
      check();
    }).then(() => {
      if (Object.values(FIREBASE_CONFIG).includes("PASTE_HERE")) throw new Error("Fill in js/firebase-config.js");
      if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      return true;
    });
    cloudReady.catch(() => { cloudReady = null; }); // allow retry later
  }
  return cloudReady.then(() => {
    const auth = firebase.auth();
    return waitForFirebaseAuthInit(auth).then((user) => {
      if (user) return { db: firebase.database(), uid: user.uid };
      return auth.signInAnonymously().then(cred => ({ db: firebase.database(), uid: cred.user.uid }));
    });
  });
}

function cleanRoomCode(raw) {
  return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function refreshWirelessUI() {
  updateWakeLockState();
  if (ui.tv.isTVMode) renderTVView();
  else refreshTVSheetIfOpen();
}

// Remove all database listeners of the old session
function stopCloudListeners() {
  const w = ui.tv.wireless;
  (w.unsubs || []).forEach(fn => { try { fn(); } catch (_) {} });
  w.unsubs = [];
  w.roomRef = null;
  w.session = (w.session || 0) + 1; // old async work sees this and stops
  return w.session;
}

// Listen to a path and remember how to stop
function watchRef(ref, onValue, onError) {
  const fn = ref.on("value", onValue, onError);
  ui.tv.wireless.unsubs.push(() => ref.off("value", fn));
}

function cloudError(err, silent = false) {
  const w = ui.tv.wireless;
  w.status = "error";
  w.errorMsg = err?.message || "Connection error";
  if (!silent) toast(w.errorMsg, "cr");
  refreshWirelessUI();
}

/* ---------- phone side ---------- */

function pushCloudState(payload) {
  const w = ui.tv.wireless;
  if (w.role !== "phone" || !w.roomRef) return;
  // stored as text: the database would drop null values and empty lists
  w.roomRef.child("state").set(JSON.stringify(payload)).catch(() => {});
}

function startPhoneTVHost(existingCode = null, opts = {}) {
  const silent = !!opts.silent;
  const w = ui.tv.wireless;
  const wanted = cleanRoomCode(existingCode);
  const code = wanted.length >= 4 ? wanted : generateRoomCode();

  const session = stopCloudListeners();
  Object.assign(w, { role: "phone", status: "connecting", errorMsg: "", roomCode: code,
    lastRoomCode: code, viewerCount: 0, manualDisconnect: false });
  try { localStorage.setItem(TV_HOST_ROOM_KEY, code); } catch (_) {}
  refreshWirelessUI();

  initCloud().then(({ db, uid }) => {
    if (w.session !== session) return;
    const room = db.ref("rooms/" + code);
    // Claim the room. Fails if another phone owns this code.
    return room.child("owner").set(uid).then(() => {
      if (w.session !== session) return;
      w.roomRef = room;
      w.status = "hosting";
      pushCloudState(ui.tv.payload || buildTVPayload());
      if (!silent) toast(`TV Room ${code} ready`, "em");
      refreshWirelessUI();

      // Count connected screens
      watchRef(room.child("screens"), snap => {
        const n = snap.numChildren();
        if (n > w.viewerCount) toast(n === 1 ? "TV screen connected" : `${n} screens connected`, "em");
        w.viewerCount = n;
        w.status = n > 0 ? "connected" : "hosting";
        refreshWirelessUI();
      });
    }, err => {
      if (w.session !== session) return;
      if (err?.code === "PERMISSION_DENIED" && !opts.retried) {
        startPhoneTVHost(null, { silent, retried: true });
      } else cloudError(err, silent);
    });
  }).catch(err => { if (w.session === session) cloudError(err, silent); });
}

/* ---------- TV side ---------- */

function connectTVToRoom(rawCode) {
  const code = cleanRoomCode(rawCode);
  if (code.length < 4 || code.length > 8) {
    toast("Enter a valid Room Code", "am");
    return;
  }
  const w = ui.tv.wireless;
  const session = stopCloudListeners();
  Object.assign(w, { role: "tv", status: "connecting", errorMsg: "", roomCode: code,
    lastRoomCode: code, manualDisconnect: false });
  syncViewerRoomParam(code);
  refreshWirelessUI();

  initCloud().then(({ db, uid }) => {
    if (w.session !== session) return;
    const room = db.ref("rooms/" + code);
    const me = room.child("screens/" + uid + "_" + Math.random().toString(36).slice(2, 8));
    let online = false;
    let found = false;

    // Tell the phone this screen is here
    const announce = () => {
      if (!online || !found) return;
      me.onDisconnect().remove().then(() => {
        if (w.session === session) return me.set(true);
      }).catch(() => {});
    };
    w.unsubs.push(() => me.remove().catch(() => {}));

    watchRef(db.ref(".info/connected"), snap => {
      online = snap.val() === true;
      if (online) announce();
      else if (found) { w.status = "reconnecting"; refreshWirelessUI(); }
      if (online && found) { w.status = "connected"; refreshWirelessUI(); }
    });

    // Live score
    watchRef(room.child("state"), snap => {
      const text = snap.val();
      if (!text) {
        found = false;
        w.status = "reconnecting";
        w.errorMsg = `Waiting for Room ${code}...`;
        refreshWirelessUI();
        return;
      }
      if (!found) {
        found = true;
        announce();
        toast(`Connected to room ${code}`, "em");
      }
      w.status = "connected";
      w.errorMsg = "";
      try { handleIncomingTVPayload(JSON.parse(text)); } catch (_) {}
      updateWakeLockState();
    }, err => cloudError(err));
  }).catch(err => { if (w.session === session) cloudError(err); });
}

/* ---------- shared ---------- */

// preserveKey = keep the saved room code
function disconnectWirelessTV(silent = false, preserveKey = false, skipRefresh = false) {
  const w = ui.tv.wireless;
  const wasRole = w.role;
  const room = w.roomRef;
  stopCloudListeners();
  if (wasRole === "phone" && room && !preserveKey) room.remove().catch(() => {});
  Object.assign(w, { manualDisconnect: !preserveKey, viewerCount: 0, roomCode: "",
    status: "off", role: null, errorMsg: "" });
  if (!preserveKey && wasRole === "phone") {
    try { localStorage.removeItem(TV_HOST_ROOM_KEY); } catch (_) {}
  }
  if (!preserveKey && wasRole === "tv") {
    w.lastRoomCode = "";
    syncViewerRoomParam("");
  }
  updateWakeLockState();
  if (!silent) toast("Wireless TV link closed", "am");
  if (!skipRefresh) refreshWirelessUI();
}

// Firebase reconnects by itself. Only retry if setup failed.
function handleTVVisibilityOrNetwork() {
  updateWakeLockState();
  const w = ui.tv.wireless;
  if (w.manualDisconnect || w.status !== "error") return;
  if (w.role === "phone") startPhoneTVHost(w.roomCode, { silent: true });
  else if (w.role === "tv") connectTVToRoom(w.lastRoomCode);
}
