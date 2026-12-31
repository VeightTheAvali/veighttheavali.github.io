"use strict";

/* ============================================================================
   FIREBASE AUTH + CLOUD FIRESTORE SYNC ENGINE
   - Reuses dartscorer-3fcfb Firebase project
   - Enables Firestore offline persistence (IndexedDB cache)
   - Supports Google Sign-In, Email/Password, and Passwordless Email Link
   - Real-time onSnapshot listeners for club members, matches, H2H & LIVE Snooker
   - Atomic runTransaction() for Spark-plan safe Elo & stats updates
   ============================================================================ */

let _fbApp = null;
let _fbAuth = null;
let _fbDb = null;
let _clubUnsubs = [];
let _liveUnsub = null;
let _spectateUnsub = null;

function initCloudFirebase() {
  if (appState.cloud.initialized) return;
  if (typeof firebase === "undefined" || typeof POOL_FIREBASE_CONFIG === "undefined") {
    appState.cloud.syncStatus = "offline";
    return;
  }

  try {
    _fbApp = firebase.apps && firebase.apps.length
      ? firebase.apps[0]
      : firebase.initializeApp(POOL_FIREBASE_CONFIG);
    _fbAuth = firebase.auth();
    _fbDb = firebase.firestore();

    // Enable offline persistence for spotty pub Wi-Fi
    _fbDb.enablePersistence({ synchronizeTabs: true }).catch(err => {
      if (err.code !== "failed-precondition" && err.code !== "unimplemented") {
        console.warn("Firestore persistence warning:", err);
      }
    });

    appState.cloud.initialized = true;
    appState.cloud.firestoreReady = true;

    // Handle passwordless email link sign-in completion if returning from email
    if (_fbAuth.isSignInWithEmailLink && _fbAuth.isSignInWithEmailLink(window.location.href)) {
      let email = localStorage.getItem("veight_pool_email_for_signin");
      if (!email) {
        email = window.prompt("Confirm your email address to finish signing in:");
      }
      if (email) {
        _fbAuth.signInWithEmailLink(email, window.location.href).then(() => {
          localStorage.removeItem("veight_pool_email_for_signin");
          window.history.replaceState({}, document.title, window.location.pathname);
          showToast("Signed in via email link!");
        }).catch(err => {
          showToast("Email link sign-in failed: " + err.message);
        });
      }
    }

    _fbAuth.onAuthStateChanged(async user => {
      appState.cloud.user = user ? {
        uid: user.uid,
        displayName: user.displayName || (user.email ? user.email.split("@")[0] : "Player"),
        email: user.email || "",
        photoURL: user.photoURL || ""
      } : null;

      if (user) {
        appState.cloud.syncStatus = "syncing";
        render();
        await ensureUserDocAndLoadClubs(user);
      } else {
        detachClubListeners();
        appState.cloud.syncStatus = "offline";
        appState.cloud.liveMatches = [];
        render();
      }
    });
  } catch (err) {
    console.warn("Firebase init skipped:", err);
    appState.cloud.syncStatus = "offline";
    appState.cloud.errorMsg = err.message || "";
  }
}

async function ensureUserDocAndLoadClubs(user) {
  if (!_fbDb || !user) return;
  try {
    const userRef = _fbDb.collection("users").doc(user.uid);
    const snap = await userRef.get();
    let clubIds = [];

    if (!snap.exists) {
      const profile = {
        displayName: user.displayName || (user.email ? user.email.split("@")[0] : "Player"),
        avatarUrl: user.photoURL || "",
        clubIds: [],
        createdAt: Date.now()
      };
      await userRef.set(profile);
      appState.cloud.userProfile = profile;
    } else {
      const data = snap.data();
      appState.cloud.userProfile = data;
      clubIds = Array.isArray(data.clubIds) ? data.clubIds : [];
    }

    // Load metadata for each cloud club the user belongs to
    for (const cid of clubIds) {
      try {
        const cSnap = await _fbDb.collection("clubs").doc(cid).get();
        if (cSnap.exists) {
          const cData = cSnap.data();
          if (!appState.clubs[cid]) {
            appState.clubs[cid] = {
              id: cid,
              name: cData.name || "Club",
              inviteCode: cData.inviteCode || "",
              isLocal: false,
              createdBy: cData.createdBy || null,
              activeSeason: cData.activeSeason || getCurrentSeason(),
              defaultRules: cData.defaultRules || { pool: "wpa_8ball", snookerReds: 15 },
              members: {},
              matches: [],
              h2h: {},
              auditLog: [],
              tournaments: []
            };
          } else {
            appState.clubs[cid].name = cData.name || appState.clubs[cid].name;
            appState.clubs[cid].inviteCode = cData.inviteCode || appState.clubs[cid].inviteCode;
            appState.clubs[cid].activeSeason = cData.activeSeason || appState.clubs[cid].activeSeason;
            appState.clubs[cid].isLocal = false;
          }
        }
      } catch (e) {
        console.warn("Failed loading club", cid, e);
      }
    }

    if (clubIds.length > 0 && appState.clubs[clubIds[0]] && appState.activeClubId === "local_default") {
      appState.activeClubId = clubIds[0];
    }

    reconcileSignedInUserInClub(appState.cloud.user, getActiveClub());
    saveLocalState();
    attachActiveClubListeners();
    appState.cloud.syncStatus = "synced";
    render();
  } catch (err) {
    console.warn("Firestore sync error (is Firestore enabled in console?):", err);
    appState.cloud.syncStatus = "error";
    appState.cloud.errorMsg = err.message || "Firestore unavailable";
    render();
  }
}

function detachClubListeners() {
  for (const unsub of _clubUnsubs) {
    try { unsub(); } catch (_) {}
  }
  _clubUnsubs = [];
  if (_liveUnsub) {
    try { _liveUnsub(); } catch (_) {}
    _liveUnsub = null;
  }
}

function attachActiveClubListeners() {
  detachClubListeners();
  const club = getActiveClub();
  if (!_fbDb || !appState.cloud.user || club.isLocal) return;

  const clubId = club.id;

  // 1. Members real-time listener
  const unsubMembers = _fbDb.collection("clubs").doc(clubId).collection("members")
    .onSnapshot(snap => {
      const target = appState.clubs[clubId];
      if (!target) return;
      const map = {};
      snap.forEach(doc => {
        map[doc.id] = { id: doc.id, ...doc.data() };
      });
      target.members = map;
      saveLocalState();
      render();
    }, err => console.warn("Members listener error:", err));

  // 2. Completed matches listener (latest 200)
  const unsubMatches = _fbDb.collection("matches")
    .where("clubId", "==", clubId)
    .orderBy("playedAt", "desc")
    .limit(200)
    .onSnapshot(snap => {
      const target = appState.clubs[clubId];
      if (!target) return;
      const list = [];
      const live = [];
      snap.forEach(doc => {
        const d = { id: doc.id, ...doc.data() };
        if (d.status === "in_progress") live.push(d);
        else list.push(d);
      });
      target.matches = list;
      appState.cloud.liveMatches = live;
      // Rebuild H2H locally from matches if needed
      const { h2h } = recomputeClubStatsFromMatches(target.members, list, "all");
      target.h2h = h2h;
      saveLocalState();
      render();
    }, err => console.warn("Matches listener error:", err));

  _clubUnsubs.push(unsubMembers, unsubMatches);
}

/* Auth Actions */
async function signInWithGoogle() {
  if (!_fbAuth) {
    showToast("Firebase not loaded yet.");
    return;
  }
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    await _fbAuth.signInWithPopup(provider);
    closeSheet();
    showToast("Signed in with Google!");
  } catch (err) {
    showToast("Google sign-in failed: " + (err.message || err.code));
  }
}

async function signInWithEmailPassword(email, password, isRegister) {
  if (!_fbAuth) return;
  try {
    if (isRegister) {
      await _fbAuth.createUserWithEmailAndPassword(email, password);
      showToast("Account created!");
    } else {
      await _fbAuth.signInWithEmailAndPassword(email, password);
      showToast("Signed in!");
    }
    closeSheet();
  } catch (err) {
    showToast(err.message || "Auth error");
  }
}

async function sendPasswordlessEmailLink(email) {
  if (!_fbAuth) return;
  try {
    await _fbAuth.sendSignInLinkToEmail(email, {
      url: window.location.origin + window.location.pathname,
      handleCodeInApp: true
    });
    localStorage.setItem("veight_pool_email_for_signin", email);
    showToast("Sign-in link sent to " + email);
    closeSheet();
  } catch (err) {
    showToast(err.message || "Could not send link");
  }
}

async function signOutCloud() {
  if (!_fbAuth) return;
  await _fbAuth.signOut();
  closeSheet();
  showToast("Signed out — switched to local mode");
}

/* Club Creation & Joining */
async function createCloudClub(clubName) {
  const name = String(clubName || "").trim();
  if (!name) return null;

  if (!_fbDb || !appState.cloud.user) {
    // Create local club
    const cid = genId("club");
    const m1 = genId("mem");
    const localClub = {
      id: cid,
      name: name.slice(0, 32),
      inviteCode: genInviteCode(6),
      isLocal: true,
      createdBy: null,
      activeSeason: getCurrentSeason(),
      defaultRules: { pool: "wpa_8ball", snookerReds: 15 },
      members: {
        [m1]: {
          id: m1, uid: null, displayName: "Me", avatarUrl: "",
          isGuest: true, claimCode: genInviteCode(6), role: "admin",
          stats: createEmptyAllStats(), updatedAt: Date.now()
        }
      },
      matches: [],
      h2h: {},
      auditLog: [],
      tournaments: []
    };
    appState.clubs[cid] = localClub;
    appState.activeClubId = cid;
    saveLocalState();
    showToast(`Created local club "${localClub.name}"`);
    return localClub;
  }

  try {
    const user = appState.cloud.user;
    const clubRef = _fbDb.collection("clubs").doc();
    const clubId = clubRef.id;
    const inviteCode = genInviteCode(6);
    const now = Date.now();

    const clubDoc = {
      name: name.slice(0, 32),
      inviteCode,
      createdBy: user.uid,
      activeSeason: getCurrentSeason(),
      defaultRules: { pool: "wpa_8ball", snookerReds: 15 },
      createdAt: now
    };
    await clubRef.set(clubDoc);

    const memberId = "u_" + user.uid.slice(0, 14);
    const memberDoc = {
      uid: user.uid,
      displayName: user.displayName || "Admin",
      avatarUrl: user.photoURL || "",
      isGuest: false,
      role: "admin",
      stats: createEmptyAllStats(),
      updatedAt: now
    };
    await clubRef.collection("members").doc(memberId).set(memberDoc);

    await _fbDb.collection("users").doc(user.uid).set({
      clubIds: firebase.firestore.FieldValue.arrayUnion(clubId)
    }, { merge: true });

    appState.clubs[clubId] = {
      id: clubId,
      ...clubDoc,
      isLocal: false,
      members: { [memberId]: { id: memberId, ...memberDoc } },
      matches: [],
      h2h: {},
      auditLog: [],
      tournaments: []
    };
    appState.activeClubId = clubId;
    saveLocalState();
    attachActiveClubListeners();
    showToast(`Created cloud club "${name}" (${inviteCode})`);
    return appState.clubs[clubId];
  } catch (err) {
    showToast("Could not create cloud club: " + err.message);
    return null;
  }
}

async function joinClubByInviteCode(code) {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) return false;
  if (!_fbDb || !appState.cloud.user) {
    showToast("Sign in first to join a shared Cloud Club.");
    return false;
  }
  try {
    const qSnap = await _fbDb.collection("clubs").where("inviteCode", "==", clean).limit(1).get();
    if (qSnap.empty) {
      showToast("No club found with code " + clean);
      return false;
    }
    const clubDoc = qSnap.docs[0];
    const clubId = clubDoc.id;
    const cData = clubDoc.data();
    const user = appState.cloud.user;

    // Check if already a member
    const existing = await _fbDb.collection("clubs").doc(clubId).collection("members")
      .where("uid", "==", user.uid).limit(1).get();

    if (existing.empty) {
      const memberId = "u_" + user.uid.slice(0, 14);
      await _fbDb.collection("clubs").doc(clubId).collection("members").doc(memberId).set({
        uid: user.uid,
        displayName: user.displayName || "Player",
        avatarUrl: user.photoURL || "",
        isGuest: false,
        role: "member",
        stats: createEmptyAllStats(),
        updatedAt: Date.now()
      });
    }

    await _fbDb.collection("users").doc(user.uid).set({
      clubIds: firebase.firestore.FieldValue.arrayUnion(clubId)
    }, { merge: true });

    appState.clubs[clubId] = {
      id: clubId,
      name: cData.name,
      inviteCode: cData.inviteCode,
      isLocal: false,
      createdBy: cData.createdBy,
      activeSeason: cData.activeSeason || getCurrentSeason(),
      defaultRules: cData.defaultRules || { pool: "wpa_8ball", snookerReds: 15 },
      members: {},
      matches: [],
      h2h: {},
      auditLog: [],
      tournaments: []
    };
    appState.activeClubId = clubId;
    saveLocalState();
    attachActiveClubListeners();
    showToast(`Joined "${cData.name}"!`);
    return true;
  } catch (err) {
    showToast("Join failed: " + err.message);
    return false;
  }
}

/* Claim a Guest Profile via Claim Code */
async function claimGuestProfileByCode(claimCode) {
  const clean = String(claimCode || "").trim().toUpperCase();
  if (!clean) return false;
  const club = getActiveClub();
  const guest = Object.values(club.members || {}).find(m => m.isGuest && m.claimCode === clean);
  if (!guest) {
    showToast("Invalid guest claim code.");
    return false;
  }
  return await claimGuestDirectly(guest.id);
}

/* Upload a local offline club to Cloud Firestore in 1 tap */
async function upgradeLocalClubToCloud(localClubId) {
  if (!_fbDb || !appState.cloud.user) {
    showToast("Sign in first to upload your club to the cloud.");
    return null;
  }
  const src = appState.clubs[localClubId || appState.activeClubId];
  if (!src || !src.isLocal) return src;

  try {
    const user = appState.cloud.user;
    reconcileSignedInUserInClub(user, src);
    const clubRef = _fbDb.collection("clubs").doc();
    const newId = clubRef.id;
    const inviteCode = src.inviteCode || genInviteCode(6);
    const now = Date.now();

    const clubDoc = {
      name: src.name || "My Pool Club",
      inviteCode,
      createdBy: user.uid,
      activeSeason: src.activeSeason || getCurrentSeason(),
      defaultRules: src.defaultRules || { pool: "wpa_8ball", snookerReds: 15 },
      createdAt: now
    };
    await clubRef.set(clubDoc);

    for (const mem of Object.values(src.members || {})) {
      await clubRef.collection("members").doc(mem.id).set(mem, { merge: true });
    }
    for (const mat of (src.matches || [])) {
      const mCopy = { ...mat, clubId: newId };
      await _fbDb.collection("matches").doc(mCopy.id).set(mCopy, { merge: true });
    }
    for (const [pairId, h] of Object.entries(src.h2h || {})) {
      await clubRef.collection("h2h").doc(pairId).set(h, { merge: true });
    }

    await _fbDb.collection("users").doc(user.uid).set({
      clubIds: firebase.firestore.FieldValue.arrayUnion(newId)
    }, { merge: true });

    const upgraded = {
      ...src,
      id: newId,
      inviteCode,
      isLocal: false,
      createdBy: user.uid,
      matches: (src.matches || []).map(m => ({ ...m, clubId: newId }))
    };
    delete appState.clubs[src.id];
    appState.clubs[newId] = upgraded;
    appState.activeClubId = newId;
    saveLocalState();
    attachActiveClubListeners();
    showToast(`Uploaded "${upgraded.name}" to Cloud! Invite code: ${inviteCode}`);
    return upgraded;
  } catch (err) {
    showToast("Cloud upload failed: " + err.message);
    return null;
  }
}

async function deleteClubMemberFromCloud(club, memberId) {
  if (!_fbDb || !appState.cloud.user || !club || club.isLocal) return;
  try {
    await _fbDb.collection("clubs").doc(club.id).collection("members").doc(memberId).delete();
  } catch (err) {
    console.warn("Member cloud delete failed:", err);
  }
}

/* Cloud Writes */
async function syncClubMemberToCloud(club, member) {
  if (!_fbDb || !appState.cloud.user || !club || club.isLocal) return;
  try {
    await _fbDb.collection("clubs").doc(club.id).collection("members").doc(member.id).set(member, { merge: true });
  } catch (err) {
    console.warn("Member cloud write failed:", err);
  }
}

async function syncCompletedMatchTransaction(club, match) {
  if (!_fbDb || !appState.cloud.user || !club || club.isLocal) return;
  try {
    const matchRef = _fbDb.collection("matches").doc(match.id);
    const clubRef = _fbDb.collection("clubs").doc(club.id);
    const [pA, pB] = match.playerIds || [];

    if (!["8ball", "9ball", "snooker"].includes(match.mode) || !pA || !pB) {
      await matchRef.set(match, { merge: true });
      return;
    }

    const memARef = clubRef.collection("members").doc(pA);
    const memBRef = clubRef.collection("members").doc(pB);
    const pairId = getSortedPairId(pA, pB);
    const h2hRef = clubRef.collection("h2h").doc(pairId);

    await _fbDb.runTransaction(async tx => {
      await tx.get(memARef);
      await tx.get(memBRef);
      tx.set(matchRef, match, { merge: true });
      if (club.members[pA]) tx.set(memARef, club.members[pA], { merge: true });
      if (club.members[pB]) tx.set(memBRef, club.members[pB], { merge: true });
      if (club.h2h[pairId]) tx.set(h2hRef, club.h2h[pairId], { merge: true });
    });
  } catch (err) {
    console.warn("Match transaction queued/failed:", err);
  }
}

async function syncMatchPatchToCloud(club, matchId, patch) {
  if (!_fbDb || !appState.cloud.user || !club || club.isLocal) return;
  try {
    await _fbDb.collection("matches").doc(matchId).set(patch, { merge: true });
  } catch (err) {
    console.warn("Match patch failed:", err);
  }
}

async function deleteMatchFromCloud(club, matchId) {
  if (!_fbDb || !appState.cloud.user || !club || club.isLocal) return;
  try {
    await _fbDb.collection("matches").doc(matchId).delete();
    // Push recalculated member stats
    for (const mem of Object.values(club.members || {})) {
      await _fbDb.collection("clubs").doc(club.id).collection("members").doc(mem.id).set(mem, { merge: true });
    }
  } catch (err) {
    console.warn("Cloud match delete failed:", err);
  }
}

/* Live Snooker Draft Sync & Spectator Mode */
async function pushLiveSnookerDraft(snookerMatch) {
  if (!_fbDb || !appState.cloud.user || !snookerMatch) return;
  const club = getActiveClub();
  if (club.isLocal) return;
  try {
    const liveDoc = {
      id: snookerMatch.id,
      clubId: club.id,
      season: club.activeSeason || getCurrentSeason(),
      mode: "snooker",
      status: "in_progress",
      playerIds: snookerMatch.playerIds,
      playerNames: snookerMatch.playerNames,
      raceTo: snookerMatch.raceTo,
      score: snookerMatch.framesWon,
      playedAt: snookerMatch.startedAt || Date.now(),
      updatedAt: Date.now(),
      liveState: {
        startingReds: snookerMatch.startingReds,
        currentFrameNumber: snookerMatch.frames.length + 1,
        actions: snookerMatch.currentFrameActions || [],
        startingPlayerIdx: snookerMatch.currentFrameStarterIdx || 0
      }
    };
    await _fbDb.collection("matches").doc(snookerMatch.id).set(liveDoc, { merge: true });
  } catch (err) {
    console.warn("Live snooker sync error:", err);
  }
}

function startSpectatingMatch(matchId) {
  stopSpectatingMatch();
  if (!_fbDb) {
    showToast("Sign in to spectate live cloud matches.");
    return;
  }
  _spectateUnsub = _fbDb.collection("matches").doc(matchId).onSnapshot(snap => {
    if (!snap.exists) {
      showToast("Live match ended or not found.");
      stopSpectatingMatch();
      render();
      return;
    }
    appState.spectatingMatch = { id: snap.id, ...snap.data() };
    render();
  }, err => {
    showToast("Spectator error: " + err.message);
  });
}

function stopSpectatingMatch() {
  if (_spectateUnsub) {
    try { _spectateUnsub(); } catch (_) {}
    _spectateUnsub = null;
  }
  appState.spectatingMatch = null;
}
