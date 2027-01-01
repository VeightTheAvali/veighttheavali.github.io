"use strict";

/* ============================================================================
   CUSTOMIZABLE PUBLIC PROFILES (VIEWER, EDITOR, AVATAR COMPRESSOR, SHARE LINK)
   Stored in Firebase RTDB under publicProfiles/{uid}
   ============================================================================ */

const PROFILE_BANNER_PRESETS = [
  { id: "cyan",    label: "Veight Cyan",    css: "linear-gradient(135deg, #102730 0%, #161d2e 60%, #1b1730 100%)" },
  { id: "violet",  label: "Midnight Violet",css: "linear-gradient(135deg, #21183a 0%, #111620 65%, #12262e 100%)" },
  { id: "gold",    label: "Championship",   css: "linear-gradient(135deg, #2d2310 0%, #141720 65%, #1e1810 100%)" },
  { id: "crimson", label: "Oche Red",       css: "linear-gradient(135deg, #321619 0%, #131620 65%, #24141b 100%)" },
  { id: "mint",    label: "Emerald",        css: "linear-gradient(135deg, #102b22 0%, #111620 65%, #12262a 100%)" },
  { id: "slate",   label: "Minimal Slate",  css: "linear-gradient(135deg, #161c28 0%, #0e121a 100%)" }
];

const PROFILE_AVATAR_EMOJIS = ["🎯", "🦊", "🐺", "🐉", "🦅", "⚡", "🔥", "👑", "🍀", "🎲", "💀", "🌟"];

function getBannerCss(bannerId, accentColor = "#71e3ed", c1 = "", c2 = "") {
  const safeAcc = safeHexColor(accentColor, "#71e3ed");
  if (bannerId === "gradient") {
    const g1 = safeHexColor(c1, safeAcc);
    const g2 = safeHexColor(c2, "#1b1730");
    return `linear-gradient(135deg, ${g1}55 0%, ${g2}88 65%, #0b0e14 100%)`;
  }
  const found = PROFILE_BANNER_PRESETS.find(b => b.id === bannerId);
  if (found) return found.css;
  if (bannerId === "custom") {
    return `linear-gradient(135deg, ${safeAcc}38 0%, #111620 68%, #0b0e14 100%)`;
  }
  return PROFILE_BANNER_PRESETS[0].css;
}

function buildPublicStatsSnapshot(playerId) {
  if (!playerId) return null;
  const matches = (state.completedMatches || []).filter(m =>
    Array.isArray(m.players) && m.players.some(p => p.id === playerId)
  );
  if (!matches.length) return { matches: 0, wins: 0, avg3: 0, coPct: 0, highCo: 0, c180: 0, bestLeg: 0 };

  let wins = 0, pts = 0, dts = 0, coHits = 0, coAtt = 0, highCo = 0, c180 = 0, bestLeg = 0;
  for (const m of matches) {
    if (m.winnerId === playerId) wins++;
    const st = computeMatchStats(m)[playerId];
    if (!st) continue;
    pts += st.pts || 0;
    dts += st.dts || 0;
    coHits += st.coHits || 0;
    coAtt += st.coAtt || 0;
    if ((st.highCo || 0) > highCo) highCo = st.highCo;
    c180 += st.c180 || 0;
    if (st.bestLegDarts && (!bestLeg || st.bestLegDarts < bestLeg)) bestLeg = st.bestLegDarts;
  }

  return {
    matches: matches.length,
    wins,
    avg3: dts ? Number(((pts / dts) * 3).toFixed(1)) : 0,
    coPct: coAtt ? Number(((coHits / coAtt) * 100).toFixed(1)) : 0,
    highCo,
    c180,
    bestLeg
  };
}

function buildProfileShareUrl(handle) {
  try {
    const u = new URL("index.html", window.location.href);
    u.search = "";
    u.hash = "";
    u.searchParams.set("profile", cleanHandle(handle));
    return u.toString();
  } catch (_) {
    return `https://www.veight.dev/dartscorer/?profile=${encodeURIComponent(cleanHandle(handle))}`;
  }
}

function computeViewerH2HAgainstUid(targetUid) {
  if (!targetUid || !isSignedInAccount() || targetUid === ui.account.user.uid) return null;
  const mySelf = getSelfPlayer();
  const targetLocal = state.players.find(p => p.linkedUid === targetUid)
    || (state.archivedPlayers || []).find(p => p.linkedUid === targetUid);
  if (!mySelf || !targetLocal) return null;

  const h2hMatches = (state.completedMatches || []).filter(m =>
    m.players?.length === 2 &&
    m.players.some(p => p.id === mySelf.id) &&
    m.players.some(p => p.id === targetLocal.id)
  );
  if (!h2hMatches.length) return null;

  let myWins = 0, theirWins = 0;
  h2hMatches.forEach(m => {
    if (m.winnerId === mySelf.id) myWins++;
    else if (m.winnerId === targetLocal.id) theirWins++;
  });
  return { total: h2hMatches.length, myWins, theirWins };
}

function renderProfileAvatarHtml(pub, size = 64) {
  const accent = safeHexColor(pub.color, "#71e3ed");
  const safeUrl = safeAvatarDataUrl(pub.avatarDataUrl);
  if (safeUrl) {
    return `<div class="prof-avatar" style="width:${size}px;height:${size}px;border-color:${accent};"><img src="${esc(safeUrl)}" alt=""></div>`;
  }
  if (pub.avatarEmoji) {
    return `<div class="prof-avatar prof-avatar-emoji" style="width:${size}px;height:${size}px;border-color:${accent};font-size:${Math.round(size * 0.52)}px;">${esc(pub.avatarEmoji)}</div>`;
  }
  const initials = String(pub.name || "P").trim().slice(0, 2).toUpperCase();
  return `<div class="prof-avatar prof-avatar-mono" style="width:${size}px;height:${size}px;border-color:${accent};color:${accent};font-size:${Math.round(size * 0.36)}px;">${esc(initials)}</div>`;
}

function getResolvedAvatar(info) {
  if (!info) return { dataUrl: "", emoji: "" };
  const uid = info.linkedUid || info.uid || "";
  const g = uid && ui.account?.globalEloMap ? ui.account.globalEloMap[uid] : null;
  const selfProf = uid && ui.account?.user?.uid === uid ? ui.account.profile : null;
  return {
    dataUrl: safeAvatarDataUrl(info.avatarDataUrl || selfProf?.avatarDataUrl || g?.avatarDataUrl || ""),
    emoji: info.avatarEmoji || selfProf?.avatarEmoji || g?.avatarEmoji || ""
  };
}

function renderAvatarDot(info, size = 22) {
  const color = safeHexColor(info?.color, "#71e3ed");
  const av = getResolvedAvatar(info);
  if (av.dataUrl) {
    return `<span class="mini-avatar" style="width:${size}px;height:${size}px;border-color:${color};"><img src="${esc(av.dataUrl)}" alt=""></span>`;
  }
  if (av.emoji) {
    return `<span class="mini-avatar mini-avatar-em" style="width:${size}px;height:${size}px;border-color:${color};font-size:${Math.round(size * 0.58)}px;">${esc(av.emoji)}</span>`;
  }
  const dotSize = Math.max(9, Math.round(size * 0.48));
  return `<span class="dot" style="width:${dotSize}px;height:${dotSize}px;background:${color};"></span>`;
}

async function openPublicProfileByHandle(rawHandle) {
  const handle = cleanHandle(rawHandle);
  if (handle.length < 3) { toast("Invalid profile handle", "am"); return; }
  openSheet(`
    <div class="sheet-title"><span>Profile · @${esc(handle)}</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="card text-xs muted" style="text-align:center; padding:24px;">Loading profile…</div>
  `);
  try {
    const { db } = await ensureFirebaseApp();
    const uidSnap = await db.ref(`handles/${handle}`).once("value");
    if (!uidSnap.exists()) {
      toast(`Profile @${handle} not found`, "cr");
      closeSheet();
      return;
    }
    await openPublicProfile(uidSnap.val());
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
    closeSheet();
  }
}

async function openPublicProfile(targetUid) {
  if (!targetUid) return;
  accountSheetOpen = false;
  openSheet(`
    <div class="sheet-title"><span>Player Profile</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="card text-xs muted" style="text-align:center; padding:24px;">Loading profile…</div>
  `);

  try {
    const { db } = await ensureFirebaseApp();
    const [pubSnap, eloSnap, gmSnap, allEloSnap] = await Promise.all([
      db.ref(`publicProfiles/${targetUid}`).once("value"),
      db.ref(`globalElo/${targetUid}`).once("value"),
      db.ref("globalEloMatches").once("value"),
      db.ref("globalElo").once("value")
    ]);

    const pub = pubSnap.val() || {};
    const g = eloSnap.val() || {};
    if (!pub.uid && !g.uid) {
      toast("Profile not found", "am");
      closeSheet();
      return;
    }

    const profile = {
      uid: targetUid,
      handle: cleanHandle(pub.handle || g.handle || ""),
      name: pub.name || g.name || "Player",
      nickname: pub.nickname || "",
      pronouns: pub.pronouns || "",
      bio: pub.bio || "",
      color: safeHexColor(pub.color || g.color, "#71e3ed"),
      flag: pub.flag || g.flag || "",
      favDouble: pub.favDouble || "",
      sigCheckout: pub.sigCheckout || "",
      gearBarrels: pub.gearBarrels || "",
      gearWeight: pub.gearWeight || "",
      gearSetup: pub.gearSetup || "",
      bannerId: pub.bannerId || "cyan",
      bannerColor1: pub.bannerColor1 ? safeHexColor(pub.bannerColor1, "") : "",
      bannerColor2: pub.bannerColor2 ? safeHexColor(pub.bannerColor2, "") : "",
      nameColor: pub.nameColor ? safeHexColor(pub.nameColor, "") : "",
      avatarEmoji: pub.avatarEmoji || "",
      avatarDataUrl: safeAvatarDataUrl(pub.avatarDataUrl || ""),
      hideStats: !!pub.hideStats,
      publicStats: pub.publicStats || null
    };

    const isMe = isSignedInAccount() && targetUid === ui.account.user.uid;
    const isAdminViewer = typeof canSeeUnrankedElo === "function" && canSeeUnrankedElo();
    const rating = typeof g.rating === "number" ? g.rating : ELO_START;
    const peak = typeof g.peak === "number" ? g.peak : rating;
    const ratedMatches = g.matches || 0;
    const ratedWins = g.wins || 0;
    const provTarget = getProvisionalTarget();
    const provisional = ratedMatches < provTarget;
    const tier = getEloTier(rating, provisional);

    // Compute rank from globalElo
    const allElo = allEloSnap.val() || {};
    const rankedList = Object.values(allElo)
      .filter(x => x && x.uid && (x.matches || 0) >= provTarget)
      .sort((a, b) => (b.rating || 1000) - (a.rating || 1000) || (b.matches || 0) - (a.matches || 0));
    const rankIdx = rankedList.findIndex(x => x.uid === targetUid);
    const rank = rankIdx >= 0 ? rankIdx + 1 : null;

    // Badges
    const specialBadges = Array.isArray(g.specialBadges) ? g.specialBadges : [];
    const earnedBadges = Array.isArray(g.badges) ? g.badges : [];
    const allBadges = [...specialBadges, ...earnedBadges];

    // Recent Global Rated Matches involving targetUid
    const allMatches = gmSnap.val() || {};
    const recentGlobal = Object.values(allMatches)
      .filter(m => m && (m.p1Uid === targetUid || m.p2Uid === targetUid))
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0))
      .slice(0, 5);

    const h2h = computeViewerH2HAgainstUid(targetUid);
    const alreadyLinkedLocal = state.players.some(p => p.linkedUid === targetUid);
    const canShowStats = !profile.hideStats || isMe;
    const ps = profile.publicStats || {};
    const hasGear = !!(profile.gearBarrels || profile.gearWeight || profile.gearSetup);
    const shareUrl = profile.handle ? buildProfileShareUrl(profile.handle) : "";

    openSheet(`
      <div class="sheet-title">
        <span>${profile.handle ? "@" + esc(profile.handle) : esc(profile.name)}</span>
        <div class="row" style="gap:5px;">
          ${isMe && !(typeof isBarKioskLocked === "function" && isBarKioskLocked()) ? `<button class="icon-btn" onclick="openAccountSheet()" title="Account Settings &amp; Sync">${uiIcon("settings", 14)}</button><button class="btn btn-xs btn-primary" onclick="openProfileEditor()">Edit Profile</button>` : ""}
          <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
        </div>
      </div>

      <div class="prof-banner" style="background:${getBannerCss(profile.bannerId, profile.color, profile.bannerColor1, profile.bannerColor2)}; border-color:${profile.color}66;">
        <div class="prof-banner-top">
          ${renderProfileAvatarHtml(profile, 66)}
          <div style="min-width:0; flex:1;">
            <div class="prof-name-row">
              ${profile.flag ? `<span style="font-size:18px;">${esc(profile.flag)}</span>` : ""}
              <span class="prof-name" style="${profile.nameColor ? `color:${profile.nameColor};` : ""}">${esc(profile.name)}</span>
              ${profile.pronouns ? `<span class="pill" style="font-size:10px;">${esc(profile.pronouns)}</span>` : ""}
            </div>
            ${profile.nickname ? `<div class="prof-nick" style="color:${profile.color};">“${esc(profile.nickname)}”</div>` : ""}
            <div class="text-xs muted num">${profile.handle ? "@" + esc(profile.handle) : ""}${rank ? ` · Global #${rank}` : ""}</div>
          </div>
        </div>
        ${profile.bio ? `<div class="prof-bio">${esc(profile.bio)}</div>` : ""}
      </div>

      <div class="card">
        <div class="row-between num">
          <div>
            <div class="kpi-lbl">Global Elo</div>
            <div class="row" style="gap:8px; margin-top:3px;">
              ${provisional && !isAdminViewer ? `
                <span class="fw-black" style="font-size:22px; font-family:var(--font-display); color:var(--text-2);">Unranked</span>
                <span class="pill">${ratedMatches}/${provTarget}</span>
              ` : `
                <span class="fw-black" style="font-size:26px; font-family:var(--font-display); color:${provisional ? getEloTier(rating, false).color : tier.color}; line-height:1;">${rating}${provisional ? "?" : ""}</span>
                <span class="pill" style="border-color:${tier.color}; color:${tier.color};">${tier.name}</span>
              `}
            </div>
          </div>
          <div style="text-align:right;" class="text-xs muted">
            <div>${provisional ? "Placement phase" : `Peak <strong>${peak}</strong>`}</div>
            <div>${ratedMatches} rated · ${ratedWins} wins</div>
          </div>
        </div>
      </div>

      ${(hasGear || profile.favDouble || profile.sigCheckout) ? `
        <div class="card">
          <div class="card-title"><span>Darts Setup</span></div>
          <div class="chip-wrap">
            ${profile.gearBarrels ? `<span class="pill">🎯 ${esc(profile.gearBarrels)}</span>` : ""}
            ${profile.gearWeight ? `<span class="pill">⚖️ ${esc(profile.gearWeight)}</span>` : ""}
            ${profile.gearSetup ? `<span class="pill">🪶 ${esc(profile.gearSetup)}</span>` : ""}
            ${profile.favDouble ? `<span class="pill pill-em">Fav ${esc(profile.favDouble)}</span>` : ""}
            ${profile.sigCheckout ? `<span class="pill pill-am">CO ${esc(profile.sigCheckout)}</span>` : ""}
          </div>
        </div>
      ` : ""}

      ${allBadges.length ? `
        <div class="card">
          <div class="card-title"><span>Badges</span><span class="pill num">${allBadges.length}</span></div>
          <div class="chip-wrap">
            ${specialBadges.map(b => `<span class="pill pill-am" style="font-size:14px; padding:4px 9px;">${esc(b)}</span>`).join("")}
            ${earnedBadges.map(b => `<span class="pill pill-em" style="font-size:14px; padding:4px 9px;">${esc(b)}</span>`).join("")}
          </div>
        </div>
      ` : ""}

      ${canShowStats ? `
        <div class="card">
          <div class="card-title"><span>Career Stats</span>${profile.hideStats ? `<span class="pill">Hidden from others</span>` : ""}</div>
          <div class="kpi-grid" style="margin-bottom:0;">
            <div class="kpi-card"><div class="kpi-lbl">3-Dart Avg</div><div class="kpi-val num" style="color:var(--accent);">${ps.avg3 ? Number(ps.avg3).toFixed(1) : "—"}</div></div>
            <div class="kpi-card"><div class="kpi-lbl">Checkout %</div><div class="kpi-val num" style="color:var(--amber-text);">${ps.coPct ? Number(ps.coPct).toFixed(0) + "%" : "—"}</div></div>
            <div class="kpi-card"><div class="kpi-lbl">High Finish</div><div class="kpi-val num">${ps.highCo || "—"}</div></div>
            <div class="kpi-card"><div class="kpi-lbl">180s / Best</div><div class="kpi-val num">${ps.c180 || 0} <span class="text-xs muted">/ ${ps.bestLeg ? ps.bestLeg + "d" : "—"}</span></div></div>
          </div>
        </div>
      ` : `
        <div class="card text-xs muted" style="text-align:center;">This player keeps detailed career stats private.</div>
      `}

      ${h2h ? `
        <div class="card">
          <div class="card-title"><span>Head-to-Head vs You</span><span class="pill num">${h2h.total} match${h2h.total === 1 ? "" : "es"}</span></div>
          <div class="row-between num">
            <div><span class="text-xs muted">You</span> <strong style="font-size:18px; color:var(--accent);">${h2h.myWins}</strong></div>
            <span class="muted text-xs">—</span>
            <div><strong style="font-size:18px; color:${profile.color};">${h2h.theirWins}</strong> <span class="text-xs muted">${esc(profile.name)}</span></div>
          </div>
        </div>
      ` : ""}

      ${canShowStats && recentGlobal.length ? `
        <div class="card">
          <div class="card-title"><span>Recent Global Matches</span></div>
          ${recentGlobal.map(rm => {
            const isP1 = rm.p1Uid === targetUid;
            const oppUid = isP1 ? rm.p2Uid : rm.p1Uid;
            const oppInfo = allElo[oppUid] || { name: "Opponent", color: "#9c85ff" };
            const oppName = oppInfo.name || "Opponent";
            const won = rm.winnerUid === targetUid;
            const myLegs = isP1 ? rm.legsA : rm.legsB;
            const oppLegs = isP1 ? rm.legsB : rm.legsA;
            const delta = isP1 ? rm.p1Delta : rm.p2Delta;
            return `
              <div class="order-item" style="${oppUid ? "cursor:pointer;" : ""}" ${oppUid ? `data-uid="${esc(oppUid)}" onclick="openPublicProfile(this.dataset.uid)"` : ""}>
                <div class="row">
                  <span class="pill ${won ? "pill-em" : "pill-cr"}">${won ? "W" : "L"}</span>
                  ${renderAvatarDot(oppInfo, 24)}
                  <div>
                    <div class="fw-bold text-sm">vs ${esc(oppName)}</div>
                    <div class="text-xs muted num">${myLegs}–${oppLegs} · ${new Date(rm.completedAt || 0).toLocaleDateString()}</div>
                  </div>
                </div>
                ${(!provisional || isAdminViewer) ? formatEloDeltaBadge(delta) : `<span class="text-xs muted">Placement</span>`}
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}

      <div class="grid-2 mt-1">
        ${shareUrl ? `<button class="btn btn-sm" data-url="${esc(shareUrl)}" onclick="navigator.clipboard?.writeText(this.dataset.url).then(()=>toast('Profile link copied','em')).catch(()=>toast('Copy failed','am'))">${uiIcon("share", 13)} Share Profile</button>` : ""}
        ${!isMe && !isSignedInAccount() ? `<button class="btn btn-sm btn-primary" onclick="closeSheet(); openAccountSheet();">${uiIcon("user", 13)} Sign In to Link</button>` : !isMe && !alreadyLinkedLocal && profile.handle ? `<button class="btn btn-sm btn-primary" data-handle="${esc(profile.handle)}" onclick="openIncomingLinkParamSheet(this.dataset.handle)">${uiIcon("link", 13)} Link Guest</button>` : !isMe ? `<button class="btn btn-sm btn-primary" onclick="openOnlineMatchSheet()">${uiIcon("radio", 13)} Online 1v1</button>` : `<button class="btn btn-sm btn-primary" onclick="openProfileEditor()">Edit Profile</button>`}
      </div>
    `);
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
    closeSheet();
  }
}

/* ============================================================================
   PROFILE CUSTOMIZER SHEET + AUTO-COMPRESSED AVATAR UPLOAD
   ============================================================================ */
function compressAvatarFile(file, maxSize = 144) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const cv = document.createElement("canvas");
        cv.width = maxSize;
        cv.height = maxSize;
        const ctx = cv.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        let dataUrl = cv.toDataURL("image/webp", 0.78);
        if (!dataUrl.startsWith("data:image/webp")) {
          dataUrl = cv.toDataURL("image/jpeg", 0.78);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

let __avatarCrop = null;

function handleProfileAvatarUpload(input) {
  const file = input.files?.[0];
  if (!file) return;
  input.value = "";
  const reader = new FileReader();
  reader.onerror = () => toast("Could not read image", "cr");
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => toast("Invalid image file", "cr");
    img.onload = () => openAvatarCropperModal(img);
    img.src = String(reader.result);
  };
  reader.readAsDataURL(file);
}

function openAvatarCropperModal(img) {
  const S = 240;
  const baseScale = S / Math.min(img.width, img.height);
  __avatarCrop = {
    img,
    size: S,
    baseScale,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0
  };

  document.getElementById("confirm-root").innerHTML = `
    <div class="confirm-backdrop" onclick="if(event.target===this) closeAvatarCropper()">
      <div class="confirm-box" style="max-width:340px;">
        <div class="row-between mb-2">
          <strong style="font-size:15px;">Crop Avatar</strong>
          <button type="button" class="icon-btn" onclick="closeAvatarCropper()">${uiIcon("close", 14)}</button>
        </div>
        <div class="text-xs muted mb-2">Drag to reposition, pinch/scroll or slide to zoom.</div>
        <div style="display:flex; justify-content:center; margin-bottom:10px;">
          <canvas id="avatar-crop-cv" width="${S}" height="${S}" style="width:${S}px; height:${S}px; border-radius:12px; border:1px solid var(--border); cursor:grab; touch-action:none; background:#0b0e14;"></canvas>
        </div>
        <div class="row mb-2" style="gap:8px;">
          <span class="text-xs muted">Zoom</span>
          <input type="range" id="avatar-crop-zoom" min="1" max="3.5" step="0.02" value="1" style="flex:1; accent-color:var(--accent);" oninput="setAvatarCropZoom(this.value)">
          <button type="button" class="btn btn-xs btn-ghost" onclick="resetAvatarCrop()">Reset</button>
        </div>
        <div class="grid-2">
          <button type="button" class="btn btn-sm" onclick="closeAvatarCropper()">Cancel</button>
          <button type="button" class="btn btn-sm btn-primary" onclick="applyAvatarCrop()">Apply Crop</button>
        </div>
      </div>
    </div>
  `;

  const cv = document.getElementById("avatar-crop-cv");
  if (cv) {
    cv.addEventListener("pointerdown", (e) => {
      if (!__avatarCrop) return;
      __avatarCrop.dragging = true;
      __avatarCrop.lastX = e.clientX;
      __avatarCrop.lastY = e.clientY;
      cv.style.cursor = "grabbing";
      cv.setPointerCapture?.(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!__avatarCrop || !__avatarCrop.dragging) return;
      __avatarCrop.offsetX += e.clientX - __avatarCrop.lastX;
      __avatarCrop.offsetY += e.clientY - __avatarCrop.lastY;
      __avatarCrop.lastX = e.clientX;
      __avatarCrop.lastY = e.clientY;
      clampAvatarCropOffsets();
      drawAvatarCropPreview();
    });
    const endDrag = () => {
      if (!__avatarCrop) return;
      __avatarCrop.dragging = false;
      cv.style.cursor = "grab";
    };
    cv.addEventListener("pointerup", endDrag);
    cv.addEventListener("pointercancel", endDrag);
    cv.addEventListener("wheel", (e) => {
      if (!__avatarCrop) return;
      e.preventDefault();
      const next = Math.max(1, Math.min(3.5, __avatarCrop.zoom + (e.deltaY < 0 ? 0.12 : -0.12)));
      const sl = document.getElementById("avatar-crop-zoom");
      if (sl) sl.value = String(next);
      setAvatarCropZoom(next);
    }, { passive: false });
  }
  drawAvatarCropPreview();
}

function clampAvatarCropOffsets() {
  const c = __avatarCrop;
  if (!c) return;
  const scale = c.baseScale * c.zoom;
  const drawW = c.img.width * scale;
  const drawH = c.img.height * scale;
  const maxX = Math.max(0, (drawW - c.size) / 2);
  const maxY = Math.max(0, (drawH - c.size) / 2);
  c.offsetX = Math.max(-maxX, Math.min(maxX, c.offsetX));
  c.offsetY = Math.max(-maxY, Math.min(maxY, c.offsetY));
}

function setAvatarCropZoom(val) {
  if (!__avatarCrop) return;
  __avatarCrop.zoom = Math.max(1, Math.min(3.5, parseFloat(val) || 1));
  clampAvatarCropOffsets();
  drawAvatarCropPreview();
}

function resetAvatarCrop() {
  if (!__avatarCrop) return;
  __avatarCrop.zoom = 1;
  __avatarCrop.offsetX = 0;
  __avatarCrop.offsetY = 0;
  const sl = document.getElementById("avatar-crop-zoom");
  if (sl) sl.value = "1";
  drawAvatarCropPreview();
}

function drawAvatarCropPreview() {
  const c = __avatarCrop;
  const cv = document.getElementById("avatar-crop-cv");
  if (!c || !cv) return;
  const ctx = cv.getContext("2d");
  const S = c.size;
  const scale = c.baseScale * c.zoom;
  const drawW = c.img.width * scale;
  const drawH = c.img.height * scale;
  const dx = (S - drawW) / 2 + c.offsetX;
  const dy = (S - drawH) / 2 + c.offsetY;

  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = "#0b0e14";
  ctx.fillRect(0, 0, S, S);
  ctx.drawImage(c.img, dx, dy, drawW, drawH);

  // Dim outside circular crop mask
  ctx.save();
  ctx.fillStyle = "rgba(11, 14, 20, 0.62)";
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2, true);
  ctx.fill();
  ctx.strokeStyle = "#71e3ed";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function closeAvatarCropper() {
  __avatarCrop = null;
  document.getElementById("confirm-root").innerHTML = "";
}

function applyAvatarCrop() {
  const c = __avatarCrop;
  if (!c) return;
  const outSize = 144;
  const ratio = outSize / c.size;
  const scale = c.baseScale * c.zoom;
  const drawW = c.img.width * scale * ratio;
  const drawH = c.img.height * scale * ratio;
  const dx = ((c.size - c.img.width * scale) / 2 + c.offsetX) * ratio;
  const dy = ((c.size - c.img.height * scale) / 2 + c.offsetY) * ratio;

  const out = document.createElement("canvas");
  out.width = outSize;
  out.height = outSize;
  const ctx = out.getContext("2d");
  ctx.drawImage(c.img, dx, dy, drawW, drawH);
  let dataUrl = out.toDataURL("image/webp", 0.8);
  if (!dataUrl.startsWith("data:image/webp")) {
    dataUrl = out.toDataURL("image/jpeg", 0.8);
  }

  window.__editProfAvatarData = dataUrl;
  window.__editProfAvatarEmoji = "";
  const prev = document.getElementById("prof-ed-avatar-preview");
  if (prev) prev.innerHTML = renderProfileAvatarHtml({
    name: document.getElementById("prof-ed-name")?.value || "P",
    color: window.__editProfColor || "#71e3ed",
    avatarDataUrl: dataUrl
  }, 56);
  closeAvatarCropper();
  toast("Cropped avatar ready — click Save Profile", "em");
}

function pickProfileAvatarEmoji(em) {
  window.__editProfAvatarEmoji = em;
  window.__editProfAvatarData = "";
  const prev = document.getElementById("prof-ed-avatar-preview");
  if (prev) prev.innerHTML = renderProfileAvatarHtml({
    name: document.getElementById("prof-ed-name")?.value || "P",
    color: window.__editProfColor || "#71e3ed",
    avatarEmoji: em
  }, 56);
}

function pickProfileColor(c) {
  window.__editProfColor = c;
  const cc = document.getElementById("prof-ed-custom-color");
  if (cc && /^#[0-9a-f]{6}$/i.test(c)) cc.value = c;
  const hx = document.getElementById("prof-ed-hex");
  if (hx && /^#[0-9a-f]{6}$/i.test(c)) hx.value = c;
  document.querySelectorAll("#prof-ed-swatches .swatch").forEach(btn => {
    btn.classList.toggle("active", btn.style.backgroundColor && rgbToHex(btn.style.backgroundColor) === c.toLowerCase());
  });
  if (typeof updateProfileColorPreview === "function") updateProfileColorPreview();
}

function openProfileEditor() {
  if (!isSignedInAccount() || !ui.account.profile) {
    toast("Sign in to customize your profile", "am");
    return;
  }
  const p = ui.account.profile;
  const FLAGS = ["", "🇨🇿", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "🇳🇱", "🏴󠁧󠁢󠁷󠁬󠁳󠁿", "🏴󠁧󠁢󠁳󠁣󠁴󠁿", "🇩🇪", "🇧🇪", "🇮🇪", "🇵🇱", "🇦🇹", "🇸🇪", "🇺🇸", "🇨🇦", "🇦🇺"];
  const DOUBLES = ["", "D20", "D16", "D18", "D12", "D10", "D8", "D4", "BULL"];

  window.__editProfColor = p.color || "#71e3ed";
  window.__editProfAvatarData = p.avatarDataUrl || "";
  window.__editProfAvatarEmoji = p.avatarEmoji || "";

  openSheet(`
    <div class="sheet-title">
      <span>Customize Profile</span>
      <button class="icon-btn" onclick="openPublicProfile('${ui.account.user.uid}')">${uiIcon("close", 15)}</button>
    </div>

    <div class="card">
      <div class="card-title"><span>Avatar</span></div>
      <div class="row mb-2" style="gap:12px;">
        <div id="prof-ed-avatar-preview">${renderProfileAvatarHtml(p, 56)}</div>
        <div style="flex:1;">
          <input type="file" accept="image/*" id="prof-ed-file" hidden onchange="handleProfileAvatarUpload(this)">
          <div class="row" style="gap:6px;">
            <button type="button" class="btn btn-xs btn-primary" onclick="document.getElementById('prof-ed-file').click()">Upload Photo</button>
            <button type="button" class="btn btn-xs btn-ghost" onclick="pickProfileAvatarEmoji('')">Initials</button>
          </div>
          <div class="text-xs muted mt-1">Auto-compressed to fit fast cloud sync.</div>
        </div>
      </div>
      <div class="chip-wrap">
        ${PROFILE_AVATAR_EMOJIS.map(em => `<button type="button" class="btn btn-xs btn-ghost" style="padding:4px 8px;font-size:15px;" onclick="pickProfileAvatarEmoji('${em}')">${em}</button>`).join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-title"><span>Identity</span></div>
      <div class="grid-2 mb-2">
        <div>
          <label class="field-label">Display Name</label>
          <input class="input" id="prof-ed-name" value="${esc(p.name || "")}" maxlength="22">
        </div>
        <div>
          <label class="field-label">Darts Nickname</label>
          <input class="input" id="prof-ed-nick" value="${esc(p.nickname || "")}" placeholder="e.g. The Machine" maxlength="26">
        </div>
      </div>
      <div class="grid-2 mb-2">
        <div>
          <label class="field-label">Pronouns</label>
          <input class="input" id="prof-ed-pronouns" value="${esc(p.pronouns || "")}" placeholder="e.g. he/him" maxlength="18">
        </div>
        <div>
          <label class="field-label">Country Flag</label>
          <input class="input" id="prof-ed-flag" value="${esc(p.flag || "")}" placeholder="🇨🇿" maxlength="8">
        </div>
      </div>
      <div class="chip-wrap mb-2">
        ${FLAGS.map(fl => `<button type="button" class="btn btn-xs btn-ghost" style="padding:3px 6px;font-size:14px;" onclick="document.getElementById('prof-ed-flag').value='${fl}';">${fl || "None"}</button>`).join("")}
      </div>
      <label class="field-label">Bio / Tagline</label>
      <textarea class="textarea" id="prof-ed-bio" rows="2" maxlength="140" placeholder="A short line about your game…">${esc(p.bio || "")}</textarea>
    </div>

    <div class="card">
      <div class="card-title"><span>Darts Gear &amp; Favorites</span></div>
      <div class="grid-2 mb-2">
        <div>
          <label class="field-label">Barrels</label>
          <input class="input" id="prof-ed-barrels" value="${esc(p.gearBarrels || "")}" placeholder="e.g. Target Bolide 01" maxlength="32">
        </div>
        <div>
          <label class="field-label">Weight</label>
          <input class="input" id="prof-ed-weight" value="${esc(p.gearWeight || "")}" placeholder="e.g. 23g" maxlength="12">
        </div>
      </div>
      <label class="field-label">Shafts &amp; Flights</label>
      <input class="input mb-2" id="prof-ed-setup" value="${esc(p.gearSetup || "")}" placeholder="e.g. K-Flex No.6 Medium" maxlength="36">
      <div class="grid-2">
        <div>
          <label class="field-label">Favorite Double</label>
          <select class="select" id="prof-ed-double">
            ${DOUBLES.map(d => `<option value="${d}" ${(p.favDouble || "") === d ? "selected" : ""}>${d || "None"}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="field-label">Signature Checkout</label>
          <input class="input" id="prof-ed-sigco" value="${esc(p.sigCheckout || "")}" placeholder="e.g. 121 (T20 T11 D14)" maxlength="26">
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><span>Banner &amp; Custom Colors</span></div>
      <div id="prof-ed-banner-preview" class="prof-banner mb-2" style="padding:10px 12px; background:${getBannerCss(p.bannerId || "cyan", p.color || "#71e3ed", p.bannerColor1, p.bannerColor2)}; border-color:${safeHexColor(p.color, "#71e3ed")}66;">
        <div class="fw-bold" id="prof-ed-preview-name" style="font-size:15px; ${p.nameColor ? `color:${safeHexColor(p.nameColor, "#e8edf5")};` : ""}">${esc(p.name || "Player")}</div>
        <div class="text-xs" id="prof-ed-preview-acc" style="color:${safeHexColor(p.color, "#71e3ed")};">Live profile color preview</div>
      </div>

      <label class="field-label">Banner Theme</label>
      <select class="select mb-2" id="prof-ed-banner" onchange="updateProfileColorPreview()">
        ${PROFILE_BANNER_PRESETS.map(b => `<option value="${b.id}" ${(p.bannerId || "cyan") === b.id ? "selected" : ""}>${esc(b.label)}</option>`).join("")}
        <option value="custom" ${p.bannerId === "custom" ? "selected" : ""}>Match Accent Color</option>
        <option value="gradient" ${p.bannerId === "gradient" ? "selected" : ""}>Custom 2-Color Gradient</option>
      </select>

      <div id="prof-ed-grad-row" class="grid-2 mb-2" style="${p.bannerId === "gradient" ? "" : "display:none;"}">
        <div class="row" style="gap:8px;">
          <input type="color" class="color-input-native" id="prof-ed-b1" value="${safeHexColor(p.bannerColor1 || p.color, "#71e3ed")}" oninput="updateProfileColorPreview()">
          <span class="text-xs muted">Banner Start</span>
        </div>
        <div class="row" style="gap:8px;">
          <input type="color" class="color-input-native" id="prof-ed-b2" value="${safeHexColor(p.bannerColor2, "#9c85ff")}" oninput="updateProfileColorPreview()">
          <span class="text-xs muted">Banner End</span>
        </div>
      </div>

      <label class="field-label">Accent Color (Avatar ring, nickname &amp; leaderboard)</label>
      <div class="swatch-grid mb-2" id="prof-ed-swatches">
        ${PLAYER_COLORS.map(c => `<button type="button" class="swatch ${c.toLowerCase() === (p.color || "#71e3ed").toLowerCase() ? "active" : ""}" style="background:${c};" onclick="pickProfileColor('${c}')"></button>`).join("")}
        <input type="color" class="color-input-native" id="prof-ed-custom-color" value="${safeHexColor(p.color, "#71e3ed")}" oninput="pickProfileColor(this.value)">
        <input class="input num" id="prof-ed-hex" value="${safeHexColor(p.color, "#71e3ed")}" maxlength="7" style="width:88px; padding:5px 8px; font-size:12px;" oninput="if(/^#[0-9a-f]{6}$/i.test(this.value)) pickProfileColor(this.value);">
      </div>

      <label class="field-label">Display Name Color (Optional)</label>
      <div class="row mb-2" style="gap:8px;">
        <input type="color" class="color-input-native" id="prof-ed-namecolor" value="${safeHexColor(p.nameColor, "#e8edf5")}" oninput="window.__editProfNameColor=this.value; updateProfileColorPreview();">
        <button type="button" class="btn btn-xs btn-ghost" onclick="window.__editProfNameColor=''; document.getElementById('prof-ed-namecolor').value='#e8edf5'; updateProfileColorPreview();">Reset to White</button>
      </div>

      <div class="toggle-row" style="padding-bottom:0;">
        <div>
          <div class="fw-bold text-sm">Hide Detailed Stats</div>
          <div class="text-xs muted">Only show your profile card, bio, badges &amp; Elo to others</div>
        </div>
        <div class="switch ${p.hideStats ? "on" : ""}" id="prof-ed-hidestats" onclick="this.classList.toggle('on')"></div>
      </div>
    </div>

    <button class="btn btn-primary btn-block" onclick="saveCustomizedProfile()">Save Profile</button>
  `);
  window.__editProfNameColor = p.nameColor || "";
}

function updateProfileColorPreview() {
  const ban = document.getElementById("prof-ed-banner")?.value || "cyan";
  const b1 = document.getElementById("prof-ed-b1")?.value || "#71e3ed";
  const b2 = document.getElementById("prof-ed-b2")?.value || "#9c85ff";
  const acc = window.__editProfColor || "#71e3ed";
  const gradRow = document.getElementById("prof-ed-grad-row");
  if (gradRow) gradRow.style.display = ban === "gradient" ? "" : "none";
  const prev = document.getElementById("prof-ed-banner-preview");
  if (prev) {
    prev.style.background = getBannerCss(ban, acc, b1, b2);
    prev.style.borderColor = acc + "66";
  }
  const pn = document.getElementById("prof-ed-preview-name");
  if (pn) pn.style.color = window.__editProfNameColor || "";
  const pa = document.getElementById("prof-ed-preview-acc");
  if (pa) pa.style.color = acc;
}

async function saveCustomizedProfile() {
  if (!isSignedInAccount() || !ui.account.profile) return;
  const p = ui.account.profile;
  const name = (document.getElementById("prof-ed-name")?.value || "").trim() || p.name || "Player";
  p.name = name;
  p.nickname = (document.getElementById("prof-ed-nick")?.value || "").trim();
  p.pronouns = (document.getElementById("prof-ed-pronouns")?.value || "").trim();
  p.flag = (document.getElementById("prof-ed-flag")?.value || "").trim();
  p.bio = (document.getElementById("prof-ed-bio")?.value || "").trim();
  p.gearBarrels = (document.getElementById("prof-ed-barrels")?.value || "").trim();
  p.gearWeight = (document.getElementById("prof-ed-weight")?.value || "").trim();
  p.gearSetup = (document.getElementById("prof-ed-setup")?.value || "").trim();
  p.favDouble = (document.getElementById("prof-ed-double")?.value || "").trim();
  p.sigCheckout = (document.getElementById("prof-ed-sigco")?.value || "").trim();
  p.bannerId = document.getElementById("prof-ed-banner")?.value || "cyan";
  p.bannerColor1 = document.getElementById("prof-ed-b1")?.value || "";
  p.bannerColor2 = document.getElementById("prof-ed-b2")?.value || "";
  p.nameColor = window.__editProfNameColor || "";
  p.color = window.__editProfColor || p.color || "#71e3ed";
  p.avatarDataUrl = window.__editProfAvatarData || "";
  p.avatarEmoji = window.__editProfAvatarEmoji || "";
  p.hideStats = !!document.getElementById("prof-ed-hidestats")?.classList.contains("on");
  p.updatedAt = Date.now();

  const sp = getSelfPlayer();
  if (sp) {
    sp.name = p.name;
    sp.color = p.color;
    sp.flag = p.flag;
    sp.favDouble = p.favDouble;
    sp.avatarDataUrl = p.avatarDataUrl || "";
    sp.avatarEmoji = p.avatarEmoji || "";
    sp.updatedAt = Date.now();
  }

  try {
    const { db } = await ensureFirebaseApp();
    const uid = ui.account.user.uid;
    await Promise.all([
      db.ref(`users/${uid}/profile`).set(p),
      db.ref(`publicProfiles/${uid}`).set(buildPublicProfile(p)),
      ensureMyGlobalEloProfile(db, p)
    ]);
    saveState();
    toast("Profile updated!", "em");
    openPublicProfile(uid);
    render();
  } catch (err) {
    toast(friendlyAuthError(err), "cr");
  }
}
