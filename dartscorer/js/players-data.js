"use strict";

/* ============================================================================
   10. PLAYERS, COLOR PICKER, BACKUP & DEMO DATA
   ============================================================================ */
function openPlayerEditor(editId = null) {
  const existing = editId ? state.players.find(p => p.id === editId) : null;
  let pickedColor = existing ? existing.color : PLAYER_COLORS[state.players.length % PLAYER_COLORS.length];
  const pickedFlag = existing ? (existing.flag || "") : "";
  const pickedSeed = existing ? (existing.seed || "") : "";
  const pickedFavDouble = existing ? (existing.favDouble || "") : "";
  const customCoText = existing && existing.customCheckouts
    ? Object.entries(existing.customCheckouts).map(([k, v]) => `${k}=${v}`).join("\n")
    : "";
  window.__editPlayerColor = pickedColor;
  window.__editPlayerFlag = pickedFlag;
  const FLAGS = ["", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "🇳🇱", "🏴󠁧󠁢󠁷󠁬󠁳󠁿", "🏴󠁧󠁢󠁳󠁣󠁴󠁿", "🇨🇿", "🇩🇪", "🇧🇪", "🇮🇪", "🇦🇺", "🇺🇸", "🇵🇱", "🇦🇹", "🇸🇪", "🇨🇦"];
  const DOUBLES = ["", "D20", "D16", "D18", "D12", "D10", "D8", "D4"];

  openSheet(`
    <div class="sheet-title"><span>${existing ? "Edit Player" : "New Player"}</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <label class="field-label">Name</label>
    <input class="input mb-2" id="pe-name" placeholder="Player name" value="${existing ? esc(existing.name) : ""}" maxlength="22">
    <div class="grid-2 mb-2">
      <div>
        <label class="field-label">Seed</label>
        <input class="input num" id="pe-seed" type="number" min="1" max="128" placeholder="Optional" value="${esc(pickedSeed)}">
      </div>
      <div>
        <label class="field-label">Flag</label>
        <input class="input" id="pe-flag" placeholder="Optional" value="${esc(pickedFlag)}" maxlength="8">
      </div>
    </div>
    <div class="chip-wrap mb-2">
      ${FLAGS.map(fl => `<button type="button" class="btn btn-xs btn-ghost" style="padding:4px 7px;font-size:14px;" onclick="document.getElementById('pe-flag').value='${fl}';">${fl || "None"}</button>`).join("")}
    </div>
    <label class="field-label">Preferred Double</label>
    <select class="select mb-2" id="pe-fav-double">
      ${DOUBLES.map(d => `<option value="${d}" ${pickedFavDouble === d ? "selected" : ""}>${d ? d : "Standard routes"}</option>`).join("")}
    </select>
    <label class="field-label">Custom Checkouts (one per line)</label>
    <textarea class="textarea mb-2 num" id="pe-custom-co" rows="2" placeholder="132=BULL BULL D16&#10;90=T18 D18">${esc(customCoText)}</textarea>
    <label class="field-label">Player Color</label>
    <div class="swatch-grid mb-2" id="pe-swatches">
      ${PLAYER_COLORS.map(c => `<button type="button" class="swatch ${c.toLowerCase() === pickedColor.toLowerCase() ? "active" : ""}" style="background:${c};" onclick="pickEditorColor('${c}')"></button>`).join("")}
      <input type="color" class="color-input-native" id="pe-custom-color" value="${pickedColor}" oninput="pickEditorColor(this.value)" title="Custom color">
    </div>
    <button class="btn btn-primary btn-block" onclick="savePlayerEditor('${editId || ""}')">${existing ? "Save Changes" : "Create Player"}</button>
  `);
}

function pickEditorColor(color) {
  window.__editPlayerColor = color;
  const cc = document.getElementById("pe-custom-color");
  if (cc && /^#[0-9a-f]{6}$/i.test(color)) cc.value = color;
  document.querySelectorAll("#pe-swatches .swatch").forEach(btn => {
    btn.classList.toggle("active", btn.style.backgroundColor && rgbToHex(btn.style.backgroundColor) === color.toLowerCase());
  });
}

function rgbToHex(rgb) {
  if (rgb.startsWith("#")) return rgb.toLowerCase();
  const m = rgb.match(/\d+/g);
  if (!m) return rgb;
  return "#" + m.slice(0, 3).map(x => Number(x).toString(16).padStart(2, "0")).join("");
}

function savePlayerEditor(editId) {
  const name = (document.getElementById("pe-name")?.value || "").trim();
  if (!name) { toast("Enter a player name", "am"); return; }
  const color = window.__editPlayerColor || "#71e3ed";
  const flag = (document.getElementById("pe-flag")?.value || "").trim();
  const seed = (document.getElementById("pe-seed")?.value || "").trim();
  const favDouble = (document.getElementById("pe-fav-double")?.value || "").trim();
  const rawCo = (document.getElementById("pe-custom-co")?.value || "").split(/\r?\n/);
  const customCheckouts = {};
  rawCo.forEach(line => {
    const m = line.trim().match(/^(\d{1,3})\s*[:=]\s*(.+)$/);
    if (m) {
      const num = parseInt(m[1], 10);
      if (num >= 2 && num <= 180) customCheckouts[String(num)] = m[2].trim().toUpperCase();
    }
  });
  const badRoutes = Object.keys(customCheckouts).filter(k => routeTotal(customCheckouts[k]) !== Number(k));
  if (badRoutes.length) {
    badRoutes.forEach(k => delete customCheckouts[k]);
    toast(`Route does not add up, ignored: ${badRoutes.join(", ")}`, "am");
  }
  if (editId) {
    const p = state.players.find(x => x.id === editId);
    if (p) { p.name = name; p.color = color; p.flag = flag; p.seed = seed; p.favDouble = favDouble; p.customCheckouts = customCheckouts; p.updatedAt = Date.now(); }
  } else {
    const np = { id: uid("p"), name, color, flag, seed, favDouble, customCheckouts, createdAt: Date.now(), updatedAt: Date.now() };
    state.players.push(np);
    if (ui.setup.selectedPlayers.length < 2) ui.setup.selectedPlayers.push(np.id);
  }
  saveState();
  closeSheet();
  render();
}

function deletePlayer(pid) {
  if (state.players.length <= 1) { toast("Keep at least 1 player", "am"); return; }
  const p = getPlayer(pid);
  openConfirm({
    title: "Delete Player?",
    message: `Remove ${p.name} from the roster? Past match history stays intact.`,
    confirmText: "Delete",
    danger: true,
    onConfirm: () => {
      const removed = state.players.find(x => x.id === pid);
      if (removed) {
        if (!Array.isArray(state.archivedPlayers)) state.archivedPlayers = [];
        state.archivedPlayers = state.archivedPlayers.filter(x => x.id !== pid);
        state.archivedPlayers.push({
          id: removed.id,
          name: removed.name,
          color: removed.color,
          flag: removed.flag || "",
          seed: removed.seed || "",
          linkedUid: removed.linkedUid || "",
          linkedHandle: removed.linkedHandle || "",
          avatarDataUrl: removed.avatarDataUrl || "",
          avatarEmoji: removed.avatarEmoji || ""
        });
      }
      state.players = state.players.filter(x => x.id !== pid);
      ui.setup.selectedPlayers = ui.setup.selectedPlayers.filter(id => id !== pid);
      if (!ui.setup.selectedPlayers.length && state.players[0]) ui.setup.selectedPlayers = [state.players[0].id];
      if (ui.practice.playerId === pid) ui.practice.playerId = state.players[0]?.id || "";
      if (ui.stats.playerId === pid) ui.stats.playerId = "all";
      const other = (taken) => (state.players.find(x => x.id !== taken) || state.players[0])?.id || "";
      if (ui.stats.h2hP1 === pid) ui.stats.h2hP1 = other(ui.stats.h2hP2);
      if (ui.stats.h2hP2 === pid) ui.stats.h2hP2 = other(ui.stats.h2hP1);
      if (typeof cleanupKothPlayer === "function") cleanupKothPlayer(pid);
      saveState();
      render();
    }
  });
}

function openBackupSheet() {
  openSheet(`
    <div class="sheet-title"><span>Backup &amp; Restore</span><button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button></div>
    <div class="muted text-xs mb-2">Data stays in this browser's local storage.</div>
    <div class="grid-2 mb-2">
      <button class="btn btn-sm btn-primary" onclick="exportBackupJSON()">${uiIcon("download", 13)} Export JSON</button>
      <button class="btn btn-sm" onclick="copyBackupJSON()">${uiIcon("copy", 13)} Copy JSON</button>
    </div>
    <label class="field-label">Restore from JSON File</label>
    <input type="file" accept=".json,application/json" class="input mb-2" onchange="importBackupFile(this)">
    <div class="divider"></div>
    <div class="grid-2">
      <button class="btn btn-sm btn-amber" onclick="closeSheet(); loadDemoData();">Load Demo Data</button>
      <button class="btn btn-sm btn-danger" onclick="closeSheet(); confirmClearAll();">Reset All Data</button>
    </div>
  `);
}

function exportBackupJSON() {
  try {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ochepro-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Backup downloaded", "em");
  } catch (e) {
    toast("Download failed", "cr");
  }
}

function copyBackupJSON() {
  const text = JSON.stringify(state);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => toast("Backup JSON copied", "em"))
      .catch(() => fallbackCopyBackup(text));
  } else {
    fallbackCopyBackup(text);
  }
}

function fallbackCopyBackup(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    toast("Backup JSON copied", "em");
  } catch (_) {
    toast("Copy failed", "cr");
  }
  ta.remove();
}

// Point every saved selection at players that exist in the current data
function resetPlayerSelections() {
  const ids = state.players.map(p => p.id);
  ui.activeMatchId = null;
  ui.activeCricketId = null;
  ui.bullUp = null;
  ui.practice.active = null;
  ui.setup.selectedPlayers = ids.slice(0, 2);
  ui.setup.teams = [
    { name: "Team 1", color: "#71e3ed", memberIds: ids[0] ? [ids[0]] : [] },
    { name: "Team 2", color: "#9c85ff", memberIds: ids[1] ? [ids[1]] : [] }
  ];
  ui.practice.playerId = ids[0] || "";
  ui.stats.playerId = "all";
  ui.stats.h2hP1 = ids[0] || "";
  ui.stats.h2hP2 = ids[1] || ids[0] || "";
  ui.liveStatsPlayerId = null;
  ui.tourney.draft.playerIds = [];
  ui.tourney.selectedId = null;
  ui.tourney.view = "list";
}

function importBackupFile(input) {
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    input.value = "";
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result));
      if (!Array.isArray(parsed.players)) throw new Error("Invalid backup");
    } catch (_) {
      toast("Invalid JSON file", "cr");
      return;
    }
    const pCount = parsed.players.length;
    const mCount = Array.isArray(parsed.completedMatches) ? parsed.completedMatches.length : 0;
    const tCount = Array.isArray(parsed.tournaments) ? parsed.tournaments.length : 0;
    openConfirm({
      title: "Restore Backup?",
      message: `This will replace all current players, matches, stats, and tournaments on this device with the backup (${pCount} player${pCount === 1 ? "" : "s"}, ${mCount} match${mCount === 1 ? "" : "es"}, ${tCount} event${tCount === 1 ? "" : "s"}).`,
      confirmText: "Restore & Overwrite",
      danger: true,
      onConfirm: () => {
        state = {
          players: parsed.players,
          archivedPlayers: Array.isArray(parsed.archivedPlayers) ? parsed.archivedPlayers : [],
          savedMatches: parsed.savedMatches || [],
          completedMatches: parsed.completedMatches || [],
          savedCricketMatches: parsed.savedCricketMatches || [],
          completedCricketMatches: parsed.completedCricketMatches || [],
          tournaments: parsed.tournaments || [],
          practiceHistory: parsed.practiceHistory || []
        };
        resetPlayerSelections();
        saveState();
        closeSheet();
        toast("Backup restored", "em");
        render();
      }
    });
  };
  reader.readAsText(file);
}

function confirmClearAll() {
  openConfirm({
    title: "Reset All Data?",
    message: "This permanently deletes all players, saved games, stats, practice history, and tournaments on this device.",
    confirmText: "Reset Everything",
    danger: true,
    onConfirm: () => {
      state = defaultState();
      resetPlayerSelections();
      saveState();
      toast("All data cleared", "am");
      render();
    }
  });
}

function loadDemoData() {
  openConfirm({
    title: "Load Sample Data?",
    message: "This replaces your players and match history with sample data. Export a backup first if you want to keep them.",
    confirmText: "Replace My Data",
    danger: true,
    onConfirm: applyDemoData
  });
}

function applyDemoData() {
  const p1 = { id: "demo_1", name: "Tom", color: "#71e3ed", createdAt: Date.now() - 86400000 * 14 };
  const p2 = { id: "demo_2", name: "Dave", color: "#9c85ff", createdAt: Date.now() - 86400000 * 14 };
  const p3 = { id: "demo_3", name: "Martin", color: "#e0b94d", createdAt: Date.now() - 86400000 * 14 };

  const randGauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.11;
  const makeDartAt = (tx, ty) => {
    const x = Math.max(-0.92, Math.min(0.92, tx + randGauss()));
    const y = Math.max(-0.92, Math.min(0.92, ty + randGauss()));
    return hitTestBoard(x, y);
  };

  const makeDemoMatch = (a, b, matchType, daysAgo) => {
    const m = createMatchObject({ startScore: 501, inMode: "straight", outMode: "double", formatType: "firstTo", legsTarget: 3, setsTarget: 1 }, [a.id, b.id], matchType);
    m.createdAt = Date.now() - daysAgo * 86400000;
    m.completedAt = m.createdAt + 600000;
    m.winnerId = a.id;
    m.players[0].legsWon = 3; m.players[1].legsWon = 1;
    m.players[0].holds = 2; m.players[0].breaks = 1;
    m.players[1].holds = 1; m.players[1].breaks = 0;

    for (let leg = 1; leg <= 4; leg++) {
      const winner = leg === 2 ? b.id : a.id;
      const starter = leg % 2 === 1 ? a.id : b.id;
      for (let v = 0; v < 5; v++) {
        [a.id, b.id].forEach((pid, idx) => {
          const isLast = v === 4 && pid === winner;
          const darts = [0, 1, 2].map(() => makeDartAt(0, idx === 0 ? -0.47 : -0.58));
          const pts = isLast ? (leg === 1 ? 82 : leg === 2 ? 40 : 104) : Math.min(180, darts.reduce((s, d) => s + d.points, 0));
          m.visits.push({
            id: uid("dv"), playerId: pid, setNumber: 1, legNumber: leg,
            points: pts, dartsUsed: isLast ? 2 : 3, isBust: false, isCheckout: isLast,
            coAttempts: isLast ? 2 : (v === 4 ? 1 : 0), checkoutScore: isLast ? pts : 0,
            inputMode: "board", darts
          });
        });
      }
      m.legHistory.push({ setNumber: 1, legNumber: leg, winnerId: winner, starterId: starter, isBreak: winner !== starter, checkoutScore: leg === 1 ? 82 : 40, darts: 14 });
    }
    return m;
  };

  state.players = [p1, p2, p3];
  state.archivedPlayers = [];
  state.completedMatches = [
    makeDemoMatch(p1, p2, "casual", 1),
    makeDemoMatch(p1, p3, "league", 4),
    makeDemoMatch(p2, p3, "tournament", 9)
  ];
  resetPlayerSelections();
  saveState();
  toast("Sample matches loaded", "em");
  render();
}
