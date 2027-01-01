"use strict";

/* ============================================================================
   4. SHARED VECTOR CANVAS DARTBOARD, HIT TEST & ZERO-OFFSET MAGNIFIER
   ============================================================================ */
function drawDartboardVector(ctx, cx, cy, half, opts = {}) {
  const pins = opts.pins || [];
  const highlightTarget = opts.highlightTarget || null;
  const heatPoints = opts.heatPoints || null;
  const segmentCounts = opts.segmentCounts || null;

  // Outer surround
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, half * 0.99, 0, Math.PI * 2);
  ctx.fillStyle = "#0b0e14";
  ctx.fill();
  ctx.strokeStyle = "#252b37";
  ctx.lineWidth = Math.max(1, half * 0.008);
  ctx.stroke();

  let maxSeg = 1;
  if (segmentCounts) {
    Object.values(segmentCounts).forEach(v => { if (v > maxSeg) maxSeg = v; });
  }

  function heatColor(ratio) {
    const t = Math.max(0, Math.min(1, ratio));
    if (t < 0.35) return `rgba(56, 189, 248, ${0.28 + t * 1.1})`;
    if (t < 0.7) return `rgba(245, 158, 11, ${0.45 + (t - 0.35) * 0.9})`;
    return `rgba(239, 68, 68, ${0.72 + (t - 0.7) * 0.6})`;
  }

  function drawRingArc(rIn, rOut, a1, a2, fill) {
    ctx.beginPath();
    ctx.arc(cx, cy, rOut * half, a1, a2);
    ctx.arc(cx, cy, rIn * half, a2, a1, true);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = Math.max(0.7, half * 0.0055);
    ctx.stroke();
  }

  // 20 wedges
  for (let i = 0; i < 20; i++) {
    const segVal = SEG_ORDER[i];
    const a1 = ((i * 18 - 99) * Math.PI) / 180;
    const a2 = ((i * 18 - 81) * Math.PI) / 180;
    const isEven = i % 2 === 0;
    const cSingle = isEven ? "#111827" : "#f5ebd6";
    const cRing = isEven ? "#dc2626" : "#059669";

    const kS = "S" + segVal;
    const kD = "D" + segVal;
    const kT = "T" + segVal;

    drawRingArc(R_OUTER_BULL, R_TREBLE_IN, a1, a2, segmentCounts ? (segmentCounts[kS] ? heatColor(segmentCounts[kS] / maxSeg) : (isEven ? "#111827" : "#1e293b")) : cSingle);
    drawRingArc(R_TREBLE_IN, R_TREBLE_OUT, a1, a2, segmentCounts ? (segmentCounts[kT] ? heatColor(segmentCounts[kT] / maxSeg) : "#1f2937") : cRing);
    drawRingArc(R_TREBLE_OUT, R_DOUBLE_IN, a1, a2, segmentCounts ? (segmentCounts[kS] ? heatColor(segmentCounts[kS] / maxSeg) : (isEven ? "#111827" : "#1e293b")) : cSingle);
    drawRingArc(R_DOUBLE_IN, R_DOUBLE_OUT, a1, a2, segmentCounts ? (segmentCounts[kD] ? heatColor(segmentCounts[kD] / maxSeg) : "#1f2937") : cRing);
  }

  // Outer bull (25)
  ctx.beginPath();
  ctx.arc(cx, cy, R_OUTER_BULL * half, 0, Math.PI * 2);
  ctx.fillStyle = segmentCounts ? (segmentCounts["25"] ? heatColor(segmentCounts["25"] / maxSeg) : "#1e293b") : "#059669";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = Math.max(0.7, half * 0.006);
  ctx.stroke();

  // Inner bull (50)
  ctx.beginPath();
  ctx.arc(cx, cy, R_INNER_BULL * half, 0, Math.PI * 2);
  ctx.fillStyle = segmentCounts ? (segmentCounts["BULL"] ? heatColor(segmentCounts["BULL"] / maxSeg) : "#111827") : "#dc2626";
  ctx.fill();
  ctx.stroke();

  // Numbers
  const fontSize = Math.max(10, Math.round(half * 0.088));
  ctx.font = `900 ${fontSize}px Inter, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f1f5f9";
  for (let i = 0; i < 20; i++) {
    const aMid = ((i * 18 - 90) * Math.PI) / 180;
    const rx = cx + Math.cos(aMid) * R_NUM_RING * half;
    const ry = cy + Math.sin(aMid) * R_NUM_RING * half;
    ctx.fillText(String(SEG_ORDER[i]), rx, ry);
  }

  // Optional target highlight (practice or TV checkout hint)
  if (highlightTarget) {
    ctx.save();
    ctx.strokeStyle = "#fbbf24";
    ctx.fillStyle = "rgba(251, 191, 36, 0.36)";
    ctx.lineWidth = Math.max(2, half * 0.018);
    if (highlightTarget.val === 25) {
      const r = (highlightTarget.mult === 2 ? R_INNER_BULL : R_OUTER_BULL) * half;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const idx = SEG_ORDER.indexOf(highlightTarget.val);
      if (idx >= 0) {
        const a1 = ((idx * 18 - 99) * Math.PI) / 180;
        const a2 = ((idx * 18 - 81) * Math.PI) / 180;
        const rIn = highlightTarget.mult === 3 ? R_TREBLE_IN : highlightTarget.mult === 2 ? R_DOUBLE_IN : R_TREBLE_OUT;
        const rOut = highlightTarget.mult === 3 ? R_TREBLE_OUT : highlightTarget.mult === 2 ? R_DOUBLE_OUT : R_DOUBLE_IN;
        ctx.beginPath();
        ctx.arc(cx, cy, rOut * half, a1, a2);
        ctx.arc(cx, cy, rIn * half, a2, a1, true);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Thermal (x, y) glow overlay
  if (heatPoints && heatPoints.length) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const rad = Math.max(10, half * 0.085);
    for (const pt of heatPoints) {
      const px = cx + pt.x * half;
      const py = cy + pt.y * half;
      const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, "rgba(239, 68, 68, 0.65)");
      g.addColorStop(0.45, "rgba(245, 158, 11, 0.35)");
      g.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Dart pins
  for (const pin of pins) {
    const px = cx + pin.x * half;
    const py = cy + pin.y * half;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(4, half * 0.025), 0, Math.PI * 2);
    ctx.fillStyle = pin.color || "#fbbf24";
    ctx.fill();
    ctx.strokeStyle = "#060910";
    ctx.lineWidth = Math.max(1.5, half * 0.008);
    ctx.stroke();
  }

  ctx.restore();
}

function hitTestBoard(nx, ny) {
  const r = Math.hypot(nx, ny);
  if (r <= R_INNER_BULL) {
    return { label: "BULL", base: 25, mult: 2, points: 50, r, x: nx, y: ny };
  }
  if (r <= R_OUTER_BULL) {
    return { label: "25", base: 25, mult: 1, points: 25, r, x: nx, y: ny };
  }
  if (r > R_DOUBLE_OUT) {
    return { label: "MISS", base: 0, mult: 0, points: 0, r, x: nx, y: ny };
  }
  let deg = (Math.atan2(ny, nx) * 180) / Math.PI + 90 + 9;
  deg = ((deg % 360) + 360) % 360;
  const idx = Math.floor(deg / 18) % 20;
  const base = SEG_ORDER[idx];
  if (r >= R_TREBLE_IN && r <= R_TREBLE_OUT) {
    return { label: "T" + base, base, mult: 3, points: base * 3, r, x: nx, y: ny };
  }
  if (r >= R_DOUBLE_IN && r <= R_DOUBLE_OUT) {
    return { label: "D" + base, base, mult: 2, points: base * 2, r, x: nx, y: ny };
  }
  return { label: "S" + base, base, mult: 1, points: base, r, x: nx, y: ny };
}

function parseTargetHighlight(str) {
  if (!str) return null;
  const tok = String(str).trim().split(/\s+/)[0];
  if (!tok) return null;
  if (tok === "BULL") return { val: 25, mult: 2 };
  if (tok === "25") return { val: 25, mult: 1 };
  const m = tok.match(/^([SDT])?(\d+)$/i);
  if (!m) return null;
  const mult = m[1] === "T" ? 3 : m[1] === "D" ? 2 : 1;
  return { val: parseInt(m[2], 10), mult };
}

// Compute normalized (x, y) center coordinates for any dartboard bed (used by DartBot)
function getTargetCenterXY(label) {
  if (!label) return { x: 0, y: -(R_TREBLE_IN + R_TREBLE_OUT) / 2 };
  const tok = String(label).trim().toUpperCase();
  if (tok === "BULL") return { x: 0, y: 0 };
  if (tok === "25") return { x: 0, y: -((R_INNER_BULL + R_OUTER_BULL) / 2) };
  const m = tok.match(/^([SDT])?(\d+)$/);
  if (!m) return { x: 0, y: -(R_TREBLE_IN + R_TREBLE_OUT) / 2 };
  const mult = m[1] === "T" ? 3 : m[1] === "D" ? 2 : 1;
  const num = parseInt(m[2], 10);
  const idx = SEG_ORDER.indexOf(num);
  if (idx < 0) return { x: 0, y: 0 };
  const radAngle = ((idx * 18 - 90) * Math.PI) / 180;
  const r = mult === 3
    ? (R_TREBLE_IN + R_TREBLE_OUT) / 2
    : mult === 2
      ? (R_DOUBLE_IN + R_DOUBLE_OUT) / 2
      : (R_TREBLE_OUT + R_DOUBLE_IN) / 2;
  return { x: Math.cos(radAngle) * r, y: Math.sin(radAngle) * r };
}

// Mount an interactive dartboard canvas with exact zero-offset 2.6x loupe strictly ABOVE finger
let activeLoupeEl = null;
function destroyLoupe() {
  if (activeLoupeEl) {
    activeLoupeEl.remove();
    activeLoupeEl = null;
  }
}

function mountInteractiveBoard(container, opts) {
  if (!container) return;
  const pins = opts.pins || [];
  const highlightTarget = opts.highlightTarget || null;
  const onThrow = opts.onThrow;

  const rect = container.getBoundingClientRect();
  const availW = rect.width || container.clientWidth || 300;
  const availH = rect.height || container.clientHeight || 300;
  const S = Math.max(116, Math.floor(Math.min(availW, availH) - 4));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  container.innerHTML = `<canvas id="${opts.id || "interactive-board-cv"}"></canvas>`;
  const canvas = container.querySelector("canvas");
  canvas.style.width = S + "px";
  canvas.style.height = S + "px";
  canvas.width = Math.round(S * dpr);
  canvas.height = Math.round(S * dpr);

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const half = S / 2;
  drawDartboardVector(ctx, half, half, half, { pins, highlightTarget });

  const L = 132;
  const ZOOM = 2.6;
  let dragging = false;
  let holdTimer = null;
  let loupeVisible = false;
  let lastCoords = null;

  function ensureLoupe() {
    if (!activeLoupeEl) {
      activeLoupeEl = document.createElement("div");
      activeLoupeEl.className = "loupe-float";
      activeLoupeEl.innerHTML = `<canvas width="${L * dpr}" height="${L * dpr}"></canvas><div class="loupe-cross"></div><div class="loupe-badge num">MISS</div>`;
      document.body.appendChild(activeLoupeEl);
    }
    return activeLoupeEl;
  }

  function updatePointer(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const h = r.width / 2;
    const nx = (clientX - cx) / h;
    const ny = (clientY - cy) / h;
    const hit = hitTestBoard(nx, ny);
    lastCoords = { clientX, clientY, nx, ny, hit };

    if (loupeVisible) {
      const lp = ensureLoupe();
      // Strictly above the finger, shifting laterally near the top edge / short landscape so it never covers the finger
      let left = Math.max(8, Math.min(window.innerWidth - L - 8, clientX - L / 2));
      let top = clientY - L - 48;
      if (top < 8) {
        left = clientX < window.innerWidth / 2
          ? Math.min(window.innerWidth - L - 8, clientX + 38)
          : Math.max(8, clientX - L - 38);
        top = Math.max(8, Math.min(window.innerHeight - L - 8, clientY - L / 2));
      }
      lp.style.left = left + "px";
      lp.style.top = top + "px";

      const badge = lp.querySelector(".loupe-badge");
      badge.textContent = hit.label === "MISS" ? "MISS" : `${hit.label} · ${hit.points}`;

      const lcv = lp.querySelector("canvas");
      const lctx = lcv.getContext("2d");
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.clearRect(0, 0, L, L);
      const virtualHalf = h * ZOOM;
      // Zero-offset projection: (nx, ny) renders at exact center (L/2, L/2)
      drawDartboardVector(lctx, L / 2 - nx * virtualHalf, L / 2 - ny * virtualHalf, virtualHalf, { pins, highlightTarget });
    }
  }

  function onStart(clientX, clientY) {
    dragging = true;
    loupeVisible = false;
    updatePointer(clientX, clientY);
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      if (!dragging) return;
      loupeVisible = true;
      if (lastCoords) updatePointer(lastCoords.clientX, lastCoords.clientY);
    }, 110);
  }

  function onMove(clientX, clientY) {
    if (!dragging) return;
    if (!loupeVisible) {
      loupeVisible = true;
      clearTimeout(holdTimer);
    }
    updatePointer(clientX, clientY);
  }

  function onEnd() {
    if (!dragging) return;
    dragging = false;
    clearTimeout(holdTimer);
    destroyLoupe();
    loupeVisible = false;
    if (lastCoords && typeof onThrow === "function") {
      onThrow(lastCoords.hit);
    }
    lastCoords = null;
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    onStart(e.clientX, e.clientY);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    e.preventDefault();
    onMove(e.clientX, e.clientY);
  });
  canvas.addEventListener("pointerup", (e) => {
    e.preventDefault();
    onEnd();
  });
  canvas.addEventListener("pointercancel", () => {
    dragging = false;
    clearTimeout(holdTimer);
    destroyLoupe();
    loupeVisible = false;
    lastCoords = null;
  });
}

