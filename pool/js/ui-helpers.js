"use strict";

/* ============================================================================
   UI HELPERS — Escaping, Toast, Bottom Sheets, Confirm, Wake Lock, QR, SVG Charts
   ============================================================================ */

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function initials(name) {
  const parts = String(name || "?").trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || "?").slice(0, 2).toUpperCase();
}

function renderAvatar(member, sizeClass = "") {
  if (!member) return `<span class="avatar ${sizeClass}">?</span>`;
  if (member.avatarUrl) {
    return `<span class="avatar ${sizeClass}"><img src="${esc(member.avatarUrl)}" alt=""></span>`;
  }
  return `<span class="avatar ${sizeClass}">${esc(initials(member.displayName))}</span>`;
}

function formatModeLabel(mode) {
  if (mode === "8ball") return "8-Ball";
  if (mode === "9ball") return "9-Ball";
  if (mode === "snooker") return "Snooker";
  if (mode === "killer") return "Killer";
  return "Overall";
}

function formatRelTime(ts) {
  if (!ts) return "";
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function haptic(ms = 12) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch (_) {}
}

/* Toast */
let _toastTimer = null;
function showToast(msg, duration = 2600) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { root.innerHTML = ""; }, duration);
}

/* Bottom Sheet */
function openSheet(title, bodyHtml) {
  const root = document.getElementById("sheet-root");
  if (!root) return;
  root.innerHTML = `
    <div class="sheet-backdrop" onclick="if(event.target===this) closeSheet()">
      <div class="sheet-panel" role="dialog" aria-modal="true">
        <div class="sheet-handle"></div>
        <div class="sheet-title">
          <span>${title}</span>
          <button class="btn btn-xs btn-ghost" onclick="closeSheet()" aria-label="Close">✕</button>
        </div>
        ${bodyHtml}
      </div>
    </div>
  `;
}

function closeSheet() {
  const root = document.getElementById("sheet-root");
  if (root) root.innerHTML = "";
}

/* Confirm Modal */
let _confirmCallback = null;
function openConfirm(title, message, confirmLabel, onConfirm, isDanger = false) {
  _confirmCallback = onConfirm;
  const root = document.getElementById("confirm-root");
  if (!root) return;
  root.innerHTML = `
    <div class="sheet-backdrop" style="align-items:center; padding:16px;" onclick="if(event.target===this) closeConfirm()">
      <div class="sheet-panel" style="border-radius:16px; max-width:390px; padding:18px;">
        <h3 class="display" style="margin:0 0 8px; font-size:17px;">${esc(title)}</h3>
        <p class="muted" style="margin:0 0 16px; font-size:13.5px;">${esc(message)}</p>
        <div class="row" style="justify-content:flex-end;">
          <button class="btn btn-ghost" onclick="closeConfirm()">Cancel</button>
          <button class="btn ${isDanger ? "btn-danger" : "btn-primary"}" onclick="runConfirmCallback()">${esc(confirmLabel || "Confirm")}</button>
        </div>
      </div>
    </div>
  `;
}

function runConfirmCallback() {
  const cb = _confirmCallback;
  closeConfirm();
  if (typeof cb === "function") cb();
}

function closeConfirm() {
  _confirmCallback = null;
  const root = document.getElementById("confirm-root");
  if (root) root.innerHTML = "";
}

/* Screen Wake Lock API (keeps screen awake during Snooker & Killer) */
let _wakeLock = null;
async function updateWakeLock(shouldHold) {
  if (!("wakeLock" in navigator)) return;
  try {
    if (shouldHold && !_wakeLock) {
      _wakeLock = await navigator.wakeLock.request("screen");
      _wakeLock.addEventListener("release", () => { _wakeLock = null; });
    } else if (!shouldHold && _wakeLock) {
      await _wakeLock.release();
      _wakeLock = null;
    }
  } catch (_) {}
}

/* QR Code Helper (uses qrcode-generator from CDN) */
function renderQrDataUrl(text) {
  if (typeof qrcode !== "function") return "";
  try {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createDataURL(5, 2);
  } catch (_) {
    return "";
  }
}

/* Mini Elo Sparkline SVG (for Leaderboard rows) */
function renderSparklineSvg(history) {
  const pts = (history || []).slice(-10).map(h => h.elo);
  if (pts.length < 2) return "";
  const w = 52;
  const h = 18;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(10, max - min);
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - 2 - ((v - min) / span) * (h - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const trendingUp = pts[pts.length - 1] >= pts[0];
  const color = trendingUp ? "var(--good)" : "var(--crimson)";
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle;"><polyline fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${coords}"/></svg>`;
}

/* Full Elo History Line Chart SVG (for Profile tab) */
function renderEloChartSvg(history) {
  const list = (history || []).slice(-25);
  if (list.length < 2) {
    return `<div class="empty-state" style="padding:18px 10px;"><span class="subtle">Play at least 2 matches in this mode to see your Elo trend graph.</span></div>`;
  }
  const W = 340;
  const H = 136;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const padB = 20;
  const values = list.map(d => d.elo);
  const minVal = Math.floor((Math.min(...values) - 15) / 10) * 10;
  const maxVal = Math.ceil((Math.max(...values) + 15) / 10) * 10;
  const span = Math.max(20, maxVal - minVal);

  const toX = i => padL + (i / (list.length - 1)) * (W - padL - padR);
  const toY = v => padT + (1 - (v - minVal) / span) * (H - padT - padB);

  const poly = list.map((d, i) => `${toX(i).toFixed(1)},${toY(d.elo).toFixed(1)}`).join(" ");
  const area = `${padL},${H - padB} ${poly} ${toX(list.length - 1).toFixed(1)},${H - padB}`;

  const midVal = Math.round((minVal + maxVal) / 2);
  const dots = list.map((d, i) =>
    `<circle cx="${toX(i).toFixed(1)}" cy="${toY(d.elo).toFixed(1)}" r="2.8" fill="var(--accent)"/>`
  ).join("");

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Elo Rating History">
        <defs>
          <linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3,3"/>
        <line x1="${padL}" y1="${toY(midVal).toFixed(1)}" x2="${W - padR}" y2="${toY(midVal).toFixed(1)}" stroke="var(--border)" stroke-dasharray="3,3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border)"/>
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="9.5" fill="var(--text-3)" font-family="var(--font-mono)">${maxVal}</text>
        <text x="${padL - 5}" y="${toY(midVal) + 3}" text-anchor="end" font-size="9.5" fill="var(--text-3)" font-family="var(--font-mono)">${midVal}</text>
        <text x="${padL - 5}" y="${H - padB + 3}" text-anchor="end" font-size="9.5" fill="var(--text-3)" font-family="var(--font-mono)">${minVal}</text>
        <polygon points="${area}" fill="url(#eloFill)"/>
        <polyline fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${poly}"/>
        ${dots}
        <text x="${padL}" y="${H - 4}" font-size="9.5" fill="var(--text-3)">Oldest</text>
        <text x="${W - padR}" y="${H - 4}" text-anchor="end" font-size="9.5" fill="var(--text-3)">Latest (${values[values.length - 1]})</text>
      </svg>
    </div>
  `;
}

function copyText(text, toastMsg = "Copied!") {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(toastMsg)).catch(() => showToast("Copy failed"));
  } else {
    showToast(text);
  }
}
