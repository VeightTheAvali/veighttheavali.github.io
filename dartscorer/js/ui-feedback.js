"use strict";

/* ============================================================================
   3. FEEDBACK: HAPTICS, TOAST, BREAK BANNER, SHEETS & CONFIRM DIALOG
   ============================================================================ */
let __sfxCtx = null;
function playSfx(kind = "tap") {
  if (typeof ui === "undefined" || !ui.settings?.soundFx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!__sfxCtx) __sfxCtx = new AC();
    if (__sfxCtx.state === "suspended") __sfxCtx.resume().catch(() => {});
    const now = __sfxCtx.currentTime;
    const tone = (freq, dur, type = "sine", gainVal = 0.08, delay = 0) => {
      const osc = __sfxCtx.createOscillator();
      const g = __sfxCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(gainVal, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(g);
      g.connect(__sfxCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur);
    };
    if (kind === "tap") tone(520, 0.045, "triangle", 0.06);
    else if (kind === "ok") tone(660, 0.065, "sine", 0.07);
    else if (kind === "bust") { tone(190, 0.14, "sawtooth", 0.08); tone(140, 0.18, "sawtooth", 0.08, 0.12); }
    else if (kind === "180" || kind === "high") { tone(523, 0.09, "triangle", 0.09, 0); tone(659, 0.09, "triangle", 0.09, 0.08); tone(784, 0.16, "triangle", 0.1, 0.16); }
    else if (kind === "checkout") { tone(523, 0.1, "sine", 0.09, 0); tone(659, 0.1, "sine", 0.09, 0.09); tone(784, 0.1, "sine", 0.09, 0.18); tone(1046, 0.24, "sine", 0.11, 0.27); }
  } catch (_) {}
}

function haptic(kind = "tap") {
  playSfx(kind);
  if (typeof ui !== "undefined" && ui.settings && ui.settings.haptics === false) return;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    if (kind === "tap") navigator.vibrate(12);
    else if (kind === "ok") navigator.vibrate(20);
    else if (kind === "bust") navigator.vibrate([45, 35, 45]);
    else if (kind === "checkout" || kind === "180" || kind === "high") navigator.vibrate([30, 25, 65]);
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

function renderAppSettingsCardHTML(refreshFn = "openAccountSheet()") {
  const s = ui.settings || {};
  return `
    <div class="card">
      <div class="card-title"><span>${uiIcon("settings", 13)} App Settings</span><span class="pill">Device</span></div>

      <div class="toggle-row">
        <div>
          <div class="fw-bold text-sm">Confirm 3rd Dart Before Advancing</div>
          <div class="text-xs muted">Hold visit on dart #3 in Dart/Board mode so you can review or undo</div>
        </div>
        <div class="switch ${s.confirmThirdDart ? "on" : ""}" onclick="updateAppSetting('confirmThirdDart', !ui.settings.confirmThirdDart); ${refreshFn}"></div>
      </div>

      <div class="toggle-row">
        <div>
          <div class="fw-bold text-sm">Left-Handed Scorer Layout</div>
          <div class="text-xs muted">Mirrors OK/CLR &amp; landscape input controls for left-thumb reach</div>
        </div>
        <div class="switch ${s.leftHanded ? "on" : ""}" onclick="updateAppSetting('leftHanded', !ui.settings.leftHanded); ${refreshFn}"></div>
      </div>

      <div class="toggle-row">
        <div>
          <div class="fw-bold text-sm">Sound Effects</div>
          <div class="text-xs muted">Subtle synth tones on dart taps, busts, 180s &amp; checkouts</div>
        </div>
        <div class="switch ${s.soundFx ? "on" : ""}" onclick="updateAppSetting('soundFx', !ui.settings.soundFx); if(ui.settings.soundFx) playSfx('ok'); ${refreshFn}"></div>
      </div>

      <div class="toggle-row">
        <div>
          <div class="fw-bold text-sm">Haptic Vibration</div>
          <div class="text-xs muted">Tactile feedback on mobile keypad &amp; dartboard taps</div>
        </div>
        <div class="switch ${s.haptics !== false ? "on" : ""}" onclick="updateAppSetting('haptics', ui.settings.haptics === false); ${refreshFn}"></div>
      </div>

      <div class="toggle-row">
        <div>
          <div class="fw-bold text-sm">Keep Screen Awake</div>
          <div class="text-xs muted">Prevents display sleep during active matches &amp; TV mode</div>
        </div>
        <div class="switch ${s.keepScreenAwake !== false ? "on" : ""}" onclick="updateAppSetting('keepScreenAwake', ui.settings.keepScreenAwake === false); ${refreshFn}"></div>
      </div>

      <div class="divider"></div>
      <label class="field-label">Display Theme</label>
      <div class="seg mb-2">
        <button class="seg-btn ${(ui.theme || "default") === "default" ? "active-em" : ""}" onclick="applyAppTheme('default'); saveUIPrefs(); render(); ${refreshFn}">🌙 Midnight</button>
        <button class="seg-btn ${ui.theme === "oled" ? "active-em" : ""}" onclick="applyAppTheme('oled'); saveUIPrefs(); render(); ${refreshFn}">⬛ OLED</button>
        <button class="seg-btn ${ui.theme === "contrast" ? "active-am" : ""}" onclick="applyAppTheme('contrast'); saveUIPrefs(); render(); ${refreshFn}">☀️ Bar</button>
      </div>

      <label class="field-label">Checkout &amp; Setup Hints</label>
      <div class="seg mb-2">
        <button class="seg-btn ${(s.coachHints || "all") === "all" ? "active-em" : ""}" onclick="updateAppSetting('coachHints', 'all'); ${refreshFn}">All</button>
        <button class="seg-btn ${s.coachHints === "checkoutOnly" ? "active-em" : ""}" onclick="updateAppSetting('coachHints', 'checkoutOnly'); ${refreshFn}">CO Only</button>
        <button class="seg-btn ${s.coachHints === "off" ? "active-am" : ""}" onclick="updateAppSetting('coachHints', 'off'); ${refreshFn}">Off (Purist)</button>
      </div>

      <label class="field-label">Scoreboard Size</label>
      <div class="seg">
        <button class="seg-btn ${s.scoreSize === "compact" ? "active-em" : ""}" onclick="updateAppSetting('scoreSize', 'compact'); ${refreshFn}">Compact</button>
        <button class="seg-btn ${(s.scoreSize || "standard") === "standard" ? "active-em" : ""}" onclick="updateAppSetting('scoreSize', 'standard'); ${refreshFn}">Standard</button>
        <button class="seg-btn ${s.scoreSize === "large" ? "active-am" : ""}" onclick="updateAppSetting('scoreSize', 'large'); ${refreshFn}">Large Oche</button>
      </div>
    </div>
  `;
}

function openAppSettingsSheet() {
  openSheet(`
    <div class="sheet-title">
      <span>${uiIcon("settings", 15)} App Settings</span>
      <button class="icon-btn" onclick="closeSheet()">${uiIcon("close", 15)}</button>
    </div>
    ${renderAppSettingsCardHTML("openAppSettingsSheet()")}
    <div class="text-xs muted num" style="text-align:center; padding:8px 0 2px;">Veight Darts · v${APP_VERSION}</div>
  `);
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

