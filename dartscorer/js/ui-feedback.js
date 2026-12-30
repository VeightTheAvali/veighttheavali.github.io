"use strict";

/* ============================================================================
   3. FEEDBACK: HAPTICS, TOAST, BREAK BANNER, SHEETS & CONFIRM DIALOG
   ============================================================================ */
function haptic(kind = "tap") {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    if (kind === "tap") navigator.vibrate(12);
    else if (kind === "ok") navigator.vibrate(20);
    else if (kind === "bust") navigator.vibrate([45, 35, 45]);
    else if (kind === "checkout" || kind === "180") navigator.vibrate([30, 25, 65]);
  } catch (_) {}
}

let toastSeq = 0;
function toast(msg, tone = "", opts = null) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  const hasAction = !!(opts && opts.actionText && typeof opts.onAction === "function");
  el.className = "toast " + tone + (hasAction ? " toast-interactive" : "");
  const id = "t_" + (++toastSeq);
  el.id = id;

  if (hasAction) {
    const span = document.createElement("span");
    span.textContent = msg;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = opts.actionText;
    btn.addEventListener("click", () => {
      el.remove();
      opts.onAction();
    });
    el.appendChild(span);
    el.appendChild(btn);
  } else {
    el.textContent = msg;
  }

  root.appendChild(el);
  const duration = (opts && opts.duration) || (hasAction ? 3500 : 2400);
  setTimeout(() => {
    const node = document.getElementById(id);
    if (node) node.remove();
  }, duration);
}

let breakTimer = null;
function showBreakBanner(winner, broken) {
  const root = document.getElementById("break-banner-root");
  if (!root) return;
  clearTimeout(breakTimer);
  root.innerHTML = `
    <div class="break-banner-wrap">
      <div class="break-banner">
        <div style="font-size:14px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;">Break of Throw</div>
        <div style="font-size:12px;font-weight:600;margin-top:2px;">${esc(winner.name)} broke ${esc(broken.name)}'s throw</div>
      </div>
    </div>
  `;
  breakTimer = setTimeout(() => { root.innerHTML = ""; }, 2700);
}

function openSheet(html) {
  const root = document.getElementById("sheet-root");
  if (!root) return;

  const existing = root.querySelector(".sheet");
  if (existing) {
    const prevScroll = existing.scrollTop;
    existing.innerHTML = html;
    existing.scrollTop = prevScroll;
    return;
  }

  root.innerHTML = `<div class="sheet-backdrop sheet-enter" onclick="if(event.target===this) closeSheet()"><div class="sheet">${html}</div></div>`;
  const bd = root.querySelector(".sheet-backdrop");
  const sh = root.querySelector(".sheet");
  if (sh && bd) {
    sh.addEventListener("animationend", () => bd.classList.remove("sheet-enter"), { once: true });
  }
}

function closeSheet() {
  const root = document.getElementById("sheet-root");
  if (root) root.innerHTML = "";
}

let confirmCallback = null;
function openConfirm({ title, message, confirmText = "Confirm", danger = false, onConfirm }) {
  confirmCallback = onConfirm;
  document.getElementById("confirm-root").innerHTML = `
    <div class="confirm-backdrop" onclick="if(event.target===this) closeConfirm()">
      <div class="confirm-box">
        <div style="font-size:16px;font-weight:900;margin-bottom:6px;">${esc(title)}</div>
        <div class="muted text-sm" style="margin-bottom:14px;line-height:1.45;">${esc(message)}</div>
        <div class="grid-2">
          <button class="btn btn-sm" onclick="closeConfirm()">Cancel</button>
          <button class="btn btn-sm ${danger ? "btn-danger" : "btn-primary"}" onclick="execConfirm()">${esc(confirmText)}</button>
        </div>
      </div>
    </div>
  `;
}

function closeConfirm() {
  confirmCallback = null;
  document.getElementById("confirm-root").innerHTML = "";
}

function execConfirm() {
  const fn = confirmCallback;
  closeConfirm();
  if (typeof fn === "function") fn();
}

function safeHexColor(raw, fallback = "#71e3ed") {
  const s = String(raw || "").trim();
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s : fallback;
}

function safeAvatarDataUrl(raw) {
  const s = String(raw || "").trim();
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s) ? s : "";
}

function buildQrSvg(text, cellSize = 6) {
  try {
    if (typeof window.qrcode !== "function") return "";
    const qr = window.qrcode(0, "M");
    qr.addData(String(text || ""));
    qr.make();
    return qr.createSvgTag(cellSize, 2);
  } catch (_) {
    return "";
  }
}

function openKeyboardShortcutsSheet() {
  const row = (keys, desc) => `
    <div class="order-item" style="padding:7px 10px;">
      <span class="text-sm">${esc(desc)}</span>
      <span class="row" style="gap:4px;">${keys.map(k => `<kbd class="kbd-key">${esc(k)}</kbd>`).join("")}</span>
    </div>
  `;
  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("keyboard", 15)} Keyboard Shortcuts</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    <div class="card">
      <div class="card-title"><span>Keypad Mode (X01)</span></div>
      ${row(["0 – 9"], "Type visit score (0–180)")}
      ${row(["Enter"], "Submit visit score")}
      ${row(["Backspace"], "Delete digit / Undo last visit")}
      ${row(["Esc", "Del"], "Clear typed score")}
      ${row(["Ctrl", "Z"], "Undo last dart / visit")}
    </div>
    <div class="card">
      <div class="card-title"><span>Dart-by-Dart &amp; Board Mode</span></div>
      ${row(["S", "D", "T"], "Select Single / Double / Treble")}
      ${row(["1 – 20", "Enter"], "Record dart on selected bed")}
      ${row(["B"], "Outer Bull (25) — or D then B for Bull (50)")}
      ${row(["M"], "Record Miss (0)")}
      ${row(["Ctrl", "Z"], "Undo last dart")}
    </div>
    <div class="card">
      <div class="card-title"><span>Global &amp; TV Mode</span></div>
      ${row(["?"], "Toggle this shortcuts sheet")}
      ${row(["F"], "Fullscreen (in TV mode)")}
      ${row(["T"], "Toggle Tale of the Tape (in TV mode)")}
    </div>
  `);
}

