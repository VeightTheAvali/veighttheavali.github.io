"use strict";

/* ============================================================================
   2. CHECKOUT SOLVER (Double Out, Master Out & Easiest-Path Straight Out)
   ============================================================================ */
const PDC_DOUBLE_OUT = {
  170: "T20 T20 BULL", 167: "T20 T19 BULL", 164: "T20 T18 BULL", 161: "T20 T17 BULL",
  160: "T20 T20 D20", 158: "T20 T20 D19", 157: "T20 T19 D20", 156: "T20 T20 D18",
  155: "T20 T19 D19", 154: "T20 T18 D20", 153: "T20 T19 D18", 152: "T20 T20 D16",
  151: "T20 T17 D20", 150: "T20 T18 D18", 149: "T20 T19 D16", 148: "T20 T16 D20",
  147: "T20 T17 D18", 146: "T20 T18 D16", 145: "T20 T15 D20", 144: "T20 T20 D12",
  143: "T20 T17 D16", 142: "T20 T14 D20", 141: "T20 T19 D12", 140: "T20 T20 D10",
  139: "T20 T13 D20", 138: "T20 T18 D12", 137: "T20 T19 D10", 136: "T20 T20 D8",
  135: "T20 T17 D12", 134: "T20 T14 D16", 133: "T20 T19 D8",  132: "BULL BULL D16",
  131: "T20 T13 D16", 130: "T20 T20 D5",  129: "T19 T16 D12", 128: "T18 T14 D16",
  127: "T20 T17 D8",  126: "T19 T19 D6",  125: "25 T20 D20",   124: "T20 T16 D8",
  123: "T19 T16 D9",  122: "T18 T20 D4",  121: "T20 T11 D14", 120: "T20 S20 D20",
  119: "T19 T12 D13", 118: "T20 S18 D20", 117: "T20 S17 D20", 116: "T20 S16 D20",
  115: "T20 S15 D20", 114: "T20 S14 D20", 113: "T20 S13 D20", 112: "T20 S12 D20",
  111: "T20 S19 D16", 110: "T20 S18 D16", 109: "T20 S17 D16", 108: "T20 S16 D16",
  107: "T19 S18 D16", 106: "T20 S14 D16", 105: "T20 S13 D16", 104: "T18 S18 D16",
  103: "T20 S11 D16", 102: "T20 S10 D16", 101: "T20 S9 D16",  100: "T20 D20",
  99:  "T19 S10 D16", 98:  "T20 D19",     97:  "T19 D20",     96:  "T20 D18",
  95:  "T19 D19",     94:  "T18 D20",     93:  "T19 D18",     92:  "T20 D16",
  91:  "T17 D20",     90:  "T20 D15",     89:  "T19 D16",     88:  "T16 D20",
  87:  "T17 D18",     86:  "T18 D16",     85:  "T15 D20",     84:  "T20 D12",
  83:  "T17 D16",     82:  "BULL D16",    81:  "T19 D12",     80:  "T20 D10",
  79:  "T19 D11",     78:  "T18 D12",     77:  "T19 D10",     76:  "T20 D8",
  75:  "T17 D12",     74:  "T14 D16",     73:  "T19 D8",      72:  "T16 D12",
  71:  "T13 D16",     70:  "T18 D8",      69:  "T19 D6",      68:  "T20 D4",
  67:  "T17 D8",      66:  "T10 D18",     65:  "25 D20",      64:  "T16 D8",
  63:  "T13 D12",     62:  "T10 D16",     61:  "T15 D8",      60:  "S20 D20",
  59:  "S19 D20",     58:  "S18 D20",     57:  "S17 D20",     56:  "S16 D20",
  55:  "S15 D20",     54:  "S14 D20",     53:  "S13 D20",     52:  "S12 D20",
  51:  "S19 D16",     50:  "BULL",        49:  "S17 D16",     48:  "S16 D16",
  47:  "S15 D16",     46:  "S14 D16",     45:  "S13 D16",     44:  "S12 D16",
  43:  "S11 D16",     42:  "S10 D16",     41:  "S9 D16",      40:  "D20",
  39:  "S7 D16",      38:  "D19",         37:  "S5 D16",      36:  "D18",
  35:  "S3 D16",      34:  "D17",         33:  "S1 D16",      32:  "D16",
  31:  "S15 D8",      30:  "D15",         29:  "S13 D8",      28:  "D14",
  27:  "S11 D8",      26:  "D13",         25:  "S9 D8",       24:  "D12",
  23:  "S7 D8",       22:  "D11",         21:  "S5 D8",       20:  "D10",
  19:  "S3 D8",       18:  "D9",          17:  "S1 D8",       16:  "D8",
  15:  "S7 D4",       14:  "D7",          13:  "S5 D4",       12:  "D6",
  11:  "S3 D4",       10:  "D5",          9:   "S1 D4",       8:   "D4",
  7:   "S3 D2",       6:   "D3",          5:   "S1 D2",       4:   "D2",
  3:   "S1 D1",       2:   "D1"
};

// Build darts list for DP solvers
const ALL_DARTS = (() => {
  const arr = [];
  for (let n = 20; n >= 1; n--) {
    arr.push({ label: "S" + n, val: n, mult: 1, base: n, straightCost: 1.0 + (20 - n) * 0.008, masterCost: 1.0 + (20 - n) * 0.01 });
  }
  arr.push({ label: "25", val: 25, mult: 1, base: 25, straightCost: 2.2, masterCost: 2.2 });
  for (let n = 20; n >= 1; n--) {
    const favBonus = (n === 20 || n === 16 || n === 18 || n === 10 || n === 12 || n === 8) ? -0.15 : 0;
    arr.push({ label: "D" + n, val: n * 2, mult: 2, base: n, straightCost: 4.0 + (20 - n) * 0.012 + favBonus, masterCost: 2.8 + (20 - n) * 0.012 + favBonus });
  }
  for (let n = 20; n >= 1; n--) {
    const favBonus = (n === 20 || n === 19 || n === 18 || n === 17) ? -0.2 : 0;
    arr.push({ label: "T" + n, val: n * 3, mult: 3, base: n, straightCost: 7.0 + (20 - n) * 0.015 + favBonus, masterCost: 3.1 + (20 - n) * 0.015 + favBonus });
  }
  arr.push({ label: "BULL", val: 50, mult: 2, base: 25, straightCost: 8.8, masterCost: 5.0 });
  return arr;
})();

const straightMemo = new Map();
const masterMemo = new Map();

function solveDP(rem, dartsLeft, mode) {
  if (rem <= 0 || dartsLeft <= 0) return null;
  const maxPossible = mode === "double" ? 170 : 180;
  if (rem > maxPossible) return null;
  const memo = mode === "straight" ? straightMemo : masterMemo;
  const key = rem + "_" + dartsLeft;
  if (memo.has(key)) return memo.get(key);

  let best = null;
  for (let i = 0; i < ALL_DARTS.length; i++) {
    const d = ALL_DARTS[i];
    if (d.val > rem) continue;
    const cost = mode === "straight" ? d.straightCost : d.masterCost;
    if (d.val === rem) {
      if (mode === "master" && d.mult < 2) continue;
      const cand = { darts: [d.label], cost };
      if (!best || cand.darts.length < best.darts.length || (cand.darts.length === best.darts.length && cand.cost < best.cost)) {
        best = cand;
      }
    } else if (dartsLeft > 1) {
      const sub = solveDP(rem - d.val, dartsLeft - 1, mode);
      if (sub) {
        const cand = { darts: [d.label, ...sub.darts], cost: cost + sub.cost };
        if (!best || cand.darts.length < best.darts.length || (cand.darts.length === best.darts.length && cand.cost < best.cost)) {
          best = cand;
        }
      }
    }
  }
  memo.set(key, best);
  return best;
}

// Value of one dart label (S5, D16, T20, 25, BULL), or NaN if it is not a dart
function dartLabelValue(label) {
  if (label === "BULL") return 50;
  if (label === "25") return 25;
  const m = String(label).match(/^([SDT]?)(\d{1,2})$/);
  if (!m || +m[2] < 1 || +m[2] > 20) return NaN;
  return +m[2] * (m[1] === "T" ? 3 : m[1] === "D" ? 2 : 1);
}

function routeTotal(route) {
  return String(route).trim().split(/\s+/).reduce((sum, d) => sum + dartLabelValue(d), 0);
}

// A custom route must add up and end on a dart the out rule allows
function isValidRoute(parts, score, outMode) {
  const last = parts[parts.length - 1];
  const finishes = outMode === "straight" || last === "BULL" || last.startsWith("D") ||
    (outMode === "master" && last.startsWith("T"));
  return finishes && routeTotal(parts.join(" ")) === score;
}

function getCheckout(score, dartsLeft, outMode, playerObj = null) {
  if (score <= 0 || dartsLeft <= 0) return null;

  // 1. Check player's custom checkout overrides first
  if (playerObj && playerObj.customCheckouts && typeof playerObj.customCheckouts === "object") {
    const custom = playerObj.customCheckouts[String(score)];
    if (custom) {
      const parts = String(custom).trim().split(/\s+/).filter(Boolean);
      if (parts.length > 0 && parts.length <= dartsLeft && isValidRoute(parts, score, outMode)) {
        return parts.join(" ");
      }
    }
  }

  if (outMode === "straight") {
    if (score > dartsLeft * 60) return null;
    const res = solveDP(score, dartsLeft, "straight");
    return res ? res.darts.join(" ") : null;
  }
  if (outMode === "master") {
    if (score < 2 || score > dartsLeft * 60) return null;
    const res = solveDP(score, dartsLeft, "master");
    return res ? res.darts.join(" ") : null;
  }

  // Double Out
  if (score < 2 || score > 170) return null;
  if (score === 50) return "BULL";
  if (score <= 40 && score % 2 === 0) return "D" + (score / 2);
  if (dartsLeft === 1) return null;

  // 2. Respect player's Preferred Double when a clean setup exists
  const fav = playerObj && playerObj.favDouble ? String(playerObj.favDouble).toUpperCase() : "";
  if (fav && /^D(\d+)$/.test(fav)) {
    const favNum = parseInt(fav.slice(1), 10);
    const favVal = favNum * 2;
    if (favVal >= 2 && favVal <= 40) {
      if (score === favVal) return fav;
      const diff = score - favVal;
      if (diff >= 1 && diff <= 20) return `S${diff} ${fav}`;
      if (diff === 25) return `25 ${fav}`;
      if (diff > 20 && diff <= 60 && diff % 3 === 0) return `T${diff / 3} ${fav}`;
      if (dartsLeft === 3 && score > 100 && score <= 160) {
        const remAfterT20 = score - 60;
        const d2 = remAfterT20 - favVal;
        if (d2 >= 1 && d2 <= 20) return `T20 S${d2} ${fav}`;
        if (d2 === 25) return `T20 25 ${fav}`;
        if (d2 > 20 && d2 <= 60 && d2 % 3 === 0) return `T20 T${d2 / 3} ${fav}`;
      }
    }
  }

  const route = PDC_DOUBLE_OUT[score];
  if (!route) return null;
  const parts = route.split(" ");
  if (parts.length <= dartsLeft) return route;
  // Find shorter 2-dart route if possible (e.g. score 100 -> T20 D20)
  for (let i = 0; i < ALL_DARTS.length; i++) {
    const d1 = ALL_DARTS[i];
    const r2 = score - d1.val;
    if (r2 === 50) return d1.label + " BULL";
    if (r2 >= 2 && r2 <= 40 && r2 % 2 === 0) return d1.label + " D" + (r2 / 2);
  }
  return null;
}

const BOGEY_SCORES = [159, 162, 163, 165, 166, 168, 169];

// Setup shot for Double Out when there is no finish: bogey numbers and 171-210
function getSetupShot(score, dartsLeft, outMode) {
  if (outMode !== "double" || dartsLeft <= 0) return null;
  if (!BOGEY_SCORES.includes(score) && (score < 171 || score > 210)) return null;

  const byLabel = (l) => ALL_DARTS.find(d => d.label === l);
  const first = ["T20", "T19", "T18"].map(byLabel);
  const second = ["T19", "T20", "T18"].map(byLabel);
  // Last dart: singles are easiest, then 25, trebles, BULL
  const last = ALL_DARTS.filter(d => d.mult !== 2 || d.label === "BULL");
  const hardness = (d) => d.label === "BULL" ? 3 : d.mult === 3 ? 2 : d.label === "25" ? 1 : 0;
  const nice = [40, 32, 36, 16, 24, 20, 8];
  const rank = (leave) => nice.includes(leave) ? nice.indexOf(leave) : nice.length + leave;

  const slots = [first, second].slice(0, dartsLeft - 1).concat([last]);
  let best = null;
  const walk = (i, path, rem) => {
    for (const d of slots[i]) {
      const leave = rem - d.val;
      if (i < slots.length - 1) { walk(i + 1, [...path, d.label], leave); continue; }
      if (!PDC_DOUBLE_OUT[leave]) continue;
      const cost = rank(leave) * 10 + hardness(d);
      if (!best || cost < best.cost) best = { cost, darts: [...path, d.label], leave };
    }
  };
  walk(0, [], score);
  return best ? { darts: best.darts, leave: best.leave } : null;
}

function isCheckoutPossible(score, outMode) {
  if (score <= 0) return false;
  if (outMode === "straight") return score <= 180;
  if (outMode === "master") return score >= 2 && score <= 180 && !!getCheckout(score, 3, "master");
  return score >= 2 && score <= 170 && !!PDC_DOUBLE_OUT[score];
}

function canStartIn(dart, inMode) {
  if (inMode === "straight") return true;
  if (inMode === "double") return dart.mult === 2;
  return dart.mult === 2 || dart.mult === 3;
}

function canCheckOut(dart, outMode) {
  if (outMode === "straight") return true;
  if (outMode === "double") return dart.mult === 2;
  return dart.mult === 2 || dart.mult === 3;
}
