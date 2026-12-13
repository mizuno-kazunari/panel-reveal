(() => {
"use strict";
const KEY = "panel-reveal-config-v1";
const $ = (id) => document.getElementById(id);
const board = $("board"), stage = $("stage");

// ---------- procedural textures ----------
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function makeGlass() {
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S;
  const ctx = c.getContext("2d");
  const rnd = mulberry32(7);
  // base vertical-ish gradient
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, "#4a4d52"); g.addColorStop(0.5, "#3b3e43"); g.addColorStop(1, "#31343a");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // hammered blobs
  for (let i = 0; i < 140; i++) {
    const x = rnd() * S, y = rnd() * S, r = 8 + rnd() * 26;
    const light = rnd() > 0.45;
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S], [S, S], [-S, -S], [S, -S], [-S, S]]) {
      const rg = ctx.createRadialGradient(x + dx - r * .3, y + dy - r * .3, 0, x + dx, y + dy, r);
      if (light) { rg.addColorStop(0, "rgba(255,255,255,.13)"); rg.addColorStop(.7, "rgba(255,255,255,.03)"); rg.addColorStop(1, "rgba(255,255,255,0)"); }
      else { rg.addColorStop(0, "rgba(0,0,0,.20)"); rg.addColorStop(.7, "rgba(0,0,0,.06)"); rg.addColorStop(1, "rgba(0,0,0,0)"); }
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // fine grain noise
  const img = ctx.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - .5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

// shattered-glass cracks: white starburst, deterministic per cell
function crackSVG(seed) {
  const rnd = mulberry32(seed * 7919 + 13);
  const W = 100, H = 100;
  const cx = 38 + rnd() * 24, cy = 38 + rnd() * 24;
  let lines = [], rings = [];
  const n = 9 + Math.floor(rnd() * 4);
  const ends = [];
  for (let i = 0; i < n; i++) {
    let a = (i / n) * Math.PI * 2 + (rnd() - .5) * 0.5;
    let x = cx, y = cy, pts = [[x, y]];
    const segs = 3 + Math.floor(rnd() * 3);
    for (let s = 0; s < segs; s++) {
      a += (rnd() - .5) * 0.5;
      const len = 12 + rnd() * 22;
      x += Math.cos(a) * len; y += Math.sin(a) * len;
      pts.push([x, y]);
      if (s === 1 && rnd() > .4) { // branch
        const ba = a + (rnd() > .5 ? 1 : -1) * (0.5 + rnd() * 0.5);
        const bl = 8 + rnd() * 14;
        lines.push([[x, y], [x + Math.cos(ba) * bl, y + Math.sin(ba) * bl]]);
      }
    }
    lines.push(pts); ends.push(pts);
  }
  // concentric connecting cracks between neighbouring rays
  for (let ring = 1; ring <= 2; ring++) {
    for (let i = 0; i < ends.length; i++) {
      const A = ends[i], B = ends[(i + 1) % ends.length];
      const ia = Math.min(ring + (rnd() > .5 ? 1 : 0), A.length - 1), ib = Math.min(ring + (rnd() > .5 ? 1 : 0), B.length - 1);
      if (rnd() > .25) rings.push([A[ia], [(A[ia][0] + B[ib][0]) / 2 + (rnd() - .5) * 6, (A[ia][1] + B[ib][1]) / 2 + (rnd() - .5) * 6], B[ib]]);
    }
  }
  const path = (pts) => "M" + pts.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L");
  const all = lines.concat(rings).map(path).join("");
  return '<svg class="crack" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="' + all + '" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="2.2" vector-effect="non-scaling-stroke" transform="translate(.6,.6)"/>' +
    '<path d="' + all + '" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
    '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3" fill="rgba(255,255,255,.85)"/>' +
    '</svg>';
}
document.documentElement.style.setProperty("--glass", 'url("' + makeGlass() + '")');

// ---------- state ----------
function freshCells(n) { return Array.from({ length: n }, () => ({ durable: false, hit: false, hitImage: null })); }
function defaults() { return { rows: 5, cols: 7, gap: 4, gapColor: "#ffffff", base: null, baseW: 0, baseH: 0, aspect: "16:9", panel: null, panelFit: "cover", panelStyle: "color", panelColor: "#3a3d42", showNumbers: true, numberColor: "#ffffff", numberScale: 50, fontFamily: "", fontData: null, fontName: "", fontBold: false, outlineColor: "#000000", outlineWidth: 0, cells: freshCells(35), progress: [] }; }
let cfg = defaults();
const PAGE = ["play", "obs"].includes(document.body.dataset.page) ? document.body.dataset.page : "settings";
const PLAYLIKE = PAGE === "play" || PAGE === "obs";
let mode = PLAYLIKE ? "play" : "edit";
let hasConfig = false;
let selected = -1;
let pendingHit = -1;
const imgCache = new Map();
function loadImg(src) {
  if (imgCache.has(src)) return Promise.resolve(imgCache.get(src));
  return new Promise((res) => { const im = new Image(); im.onload = () => { imgCache.set(src, im); res(im); }; im.onerror = () => res(null); im.src = src; });
}

function status(msg, warn) { const s = $("status"); if (!s) return; s.textContent = msg || ""; s.classList.toggle("warn", !!warn); }

// ---------- persistence ----------
let saveTimer = null;
// Large configs (big base image + font) can exceed the localStorage quota (~5MB).
// Mirror every save into IndexedDB, which has a much larger quota, and remember which copy is newest.
const IDB_NAME = "panel-reveal", IDB_STORE = "kv", META_KEY = "panel-reveal-meta-v1";
let idbCache = null; // latest config text known to be in IndexedDB
function idbOpen() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no idb"));
    const rq = indexedDB.open(IDB_NAME, 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore(IDB_STORE); };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
async function idbPut(text) {
  const db = await idbOpen();
  return new Promise((res, rej) => { const tx = db.transaction(IDB_STORE, "readwrite"); tx.objectStore(IDB_STORE).put(text, KEY); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
async function idbGet() {
  const db = await idbOpen();
  return new Promise((res, rej) => { const rq = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(KEY); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => rej(rq.error); });
}
function getMeta() { try { return JSON.parse(localStorage.getItem(META_KEY) || "null"); } catch (e) { return null; } }
function setMeta(m) { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) {} }
let saveSeq = 0;
function persist(text) {
  const t = Date.now() * 1000 + (++saveSeq % 1000);
  let lsOk = false;
  try { localStorage.setItem(KEY, text); lsOk = true; } catch (e) { try { localStorage.removeItem(KEY); } catch (e2) {} }
  setMeta({ t, ls: lsOk });
  const pr = idbPut(text).then(() => { idbCache = text; return true; }).catch(() => false);
  return pr.then(idbOk => ({ lsOk, idbOk }));
}
// newest stored config text (IndexedDB copy if it is newer than localStorage)
function storedText() {
  let ls = null; try { ls = localStorage.getItem(KEY); } catch (e) {}
  const m = getMeta();
  if (idbCache && m && m.ls === false) return idbCache;
  if (idbCache && !ls) return idbCache;
  return ls || idbCache;
}
function readStored() { try { const raw = storedText(); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
let resetProgress = new Set();
// settings page: keep the play progress that the play page saved meanwhile (except cells whose settings changed here)
function mergedForSave() {
  if (PAGE !== "settings") return cfg;
  const st = readStored(); if (!st) return cfg;
  const n = normalize(st);
  const out = Object.assign({}, cfg);
  if (n.rows === cfg.rows && n.cols === cfg.cols) out.progress = cfg.progress.map((p, i) => resetProgress.has(i) ? p : n.progress[i]);
  resetProgress = new Set();
  return out;
}
function save(now) {
  clearTimeout(saveTimer);
  const doSave = () => {
    const m = mergedForSave(); if (PAGE === "settings") cfg.progress = m.progress.slice();
    const text = JSON.stringify(m);
    hasConfig = true;
    persist(text).then(r => {
      if (r.lsOk || r.idbOk) status("自動保存しました（" + new Date().toLocaleTimeString("ja-JP") + "）" + (r.lsOk ? "" : "（大きいデータ用の保存領域）"));
      else status("⚠ ブラウザに自動保存できませんでした。「JSONで書き出す」で保存してください。", true);
    });
  };
  if (now) doSave(); else saveTimer = setTimeout(doSave, 300);
}
// OBS export: embedded config is the source of truth; only progress is stored, keyed by the export id
const EMBED = window.__PANEL_REVEAL_EMBEDDED__ || null;
let OBS_PKEY = null;
function hashStr(str) { let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16); }
function saveObsProgress() { if (!OBS_PKEY) return; try { localStorage.setItem(OBS_PKEY, JSON.stringify(cfg.progress)); } catch (e) {} }
function loadObs() {
  const e = EMBED || {};
  cfg = normalize(e.config || {}); hasConfig = true;
  const id = e.exportId || hashStr(JSON.stringify(e.config || {}));
  OBS_PKEY = "panel-reveal-obs-progress-" + id;
  try {
    const p = JSON.parse(localStorage.getItem(OBS_PKEY) || "null");
    if (Array.isArray(p)) cfg.progress = cfg.cells.map((_, i) => clampInt(p[i], 0, 2, 0));
    // tidy old progress entries from earlier exports
    for (let k = localStorage.length - 1; k >= 0; k--) { const key = localStorage.key(k); if (key && key.indexOf("panel-reveal-obs-progress-") === 0 && key !== OBS_PKEY) localStorage.removeItem(key); }
  } catch (err) {}
  if (e.hideControls) document.body.classList.add("nocontrols");
}
function applyStoredText(raw) {
  if (!raw) return false;
  try { cfg = normalize(JSON.parse(raw)); hasConfig = true; return true; } catch (e) { console.warn(e); return false; }
}
function load() {
  if (PAGE === "obs") { loadObs(); return; }
  try { applyStoredText(localStorage.getItem(KEY)); } catch (e) { console.warn(e); }
}
// IndexedDB copy: used when it is newer than localStorage (e.g. localStorage quota was exceeded)
async function loadIdb() {
  if (PAGE === "obs") return;
  try {
    const txt = await idbGet();
    idbCache = txt;
    if (!txt) return;
    const m = getMeta();
    let ls = null; try { ls = localStorage.getItem(KEY); } catch (e) {}
    if (txt !== ls && (!ls || (m && m.ls === false))) {
      if (applyStoredText(txt)) { selected = -1; syncInputs(); build(); updateHint(); }
    }
  } catch (e) { /* IndexedDB unavailable */ }
}
function normalize(o) {
  const d = defaults();
  const c = Object.assign(d, o || {});
  c.rows = clampInt(c.rows, 1, 40, 5); c.cols = clampInt(c.cols, 1, 40, 7);
  c.gap = clampInt(c.gap, 0, 20, 4);
  const n = c.rows * c.cols;
  const cells = Array.isArray(c.cells) ? c.cells : [];
  c.cells = Array.from({ length: n }, (_, i) => { const x = cells[i] || {}; return { durable: !!x.durable, hit: !!x.hit, hitImage: typeof x.hitImage === "string" ? x.hitImage : null }; });
  if (!["color", "glass", "image"].includes(c.panelStyle)) c.panelStyle = "color";
  c.numberScale = clampInt(c.numberScale, 10, 100, 50);
  c.outlineWidth = clampInt(c.outlineWidth, 0, 30, 0);
  c.showNumbers = c.showNumbers !== false;
  c.progress = Array.from({ length: n }, (_, i) => clampInt((c.progress || [])[i], 0, 2, 0));
  return c;
}
function clampInt(v, a, b, d) { v = parseInt(v, 10); if (!isFinite(v)) return d; return Math.max(a, Math.min(b, v)); }

// ---------- image files ----------
// read file, optionally downscale; keeps PNG (alpha) for hit/panel, JPEG for base if opaque-ish
function readImageFile(file, maxSide, keepAlpha) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error);
    fr.onload = () => {
      const src = fr.result;
      if (file.type === "image/gif" || file.type === "image/svg+xml") return resolve({ src, w: 0, h: 0 });
      const im = new Image();
      im.onload = () => {
        let w = im.naturalWidth, h = im.naturalHeight;
        const k = Math.min(1, maxSide / Math.max(w, h));
        if (k === 1 && src.length < 1.5e6) return resolve({ src, w, h });
        w = Math.round(w * k); h = Math.round(h * k);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(im, 0, 0, w, h);
        resolve({ src: keepAlpha ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.9), w, h });
      };
      im.onerror = () => reject(new Error("画像を読み込めませんでした"));
      im.src = src;
    };
    fr.readAsDataURL(file);
  });
}

// ---------- layout ----------
function aspect() {
  if (cfg.base && cfg.baseW && cfg.baseH) return cfg.baseW / cfg.baseH;
  const [a, b] = (cfg.aspect || "16:9").split(":").map(Number); return a / b;
}
let geo = null;
function layout() {
  const pad = mode === "edit" ? 20 : 0;
  const aw = stage.clientWidth - pad * 2, ah = stage.clientHeight - pad * 2;
  const ar = aspect();
  let w = aw, h = w / ar;
  if (h > ah) { h = ah; w = h * ar; }
  board.style.width = Math.round(w) + "px"; board.style.height = Math.round(h) + "px";
  const bw = board.clientWidth, bh = board.clientHeight;
  document.documentElement.style.setProperty("--bw", bw + "px");
  document.documentElement.style.setProperty("--bh", bh + "px");
  board.style.setProperty("--gap", "#000");
  const g = cfg.gap * Math.max(0.5, bw / 1280); // scale gap with board size
  const cw = (bw - g * (cfg.cols + 1)) / cfg.cols, ch = (bh - g * (cfg.rows + 1)) / cfg.rows;
  geo = { bw, bh, g, cw, ch };
  drawLines();
  placeCells();
}
// grid lines as the topmost layer: above panels, cracks, numbers, prize images and base
function drawLines() {
  const { bw, bh, g, cw, ch } = geo;
  const ll = $("lineLayer");
  if (!(g > 0)) { ll.style.backgroundImage = "none"; return; }
  const c = cfg.gapColor || "#ffffff";
  const px = (v) => (Math.round(v * 100) / 100) + "px";
  const imgs = [], sizes = [], pos = [];
  const add = (w, h, x, y) => { imgs.push("linear-gradient(" + c + "," + c + ")"); sizes.push(w + " " + h); pos.push(x + " " + y); };
  add("100%", px(g), "0", "0"); add("100%", px(g), "0", "100%");
  add(px(g), "100%", "0", "0"); add(px(g), "100%", "100%", "0");
  for (let i = 1; i < cfg.cols; i++) add(px(g), "100%", px(i * (cw + g)), "0");
  for (let j = 1; j < cfg.rows; j++) add("100%", px(g), "0", px(j * (ch + g)));
  ll.style.backgroundImage = imgs.join(",");
  ll.style.backgroundSize = sizes.join(",");
  ll.style.backgroundPosition = pos.join(",");
  ll.style.backgroundRepeat = "no-repeat";
}
function cellRect(i) {
  const r = Math.floor(i / cfg.cols), c = i % cfg.cols;
  const { g, cw, ch } = geo;
  return { x: g + c * (cw + g), y: g + r * (ch + g), w: cw, h: ch };
}
function place(el, rc) { el.style.left = rc.x + "px"; el.style.top = rc.y + "px"; el.style.width = rc.w + "px"; el.style.height = rc.h + "px"; }

// ---------- render ----------
function build() {
  $("hitLayer").innerHTML = ""; $("panelLayer").innerHTML = ""; $("badgeLayer").innerHTML = "";
  const n = cfg.rows * cfg.cols;
  for (let i = 0; i < n; i++) {
    const hit = document.createElement("div"); hit.className = "cell hit"; hit.dataset.i = i;
    const img = document.createElement("img"); img.alt = ""; hit.appendChild(img);
    $("hitLayer").appendChild(hit);

    const p = document.createElement("div"); p.className = "cell panel"; p.dataset.i = i;
    p.innerHTML = crackSVG(i + 1) + '<span class="num"></span>';
    p.addEventListener("click", () => onCellClick(i, false));
    p.addEventListener("contextmenu", (e) => { e.preventDefault(); onCellClick(i, true); });
    $("panelLayer").appendChild(p);

    const b = document.createElement("div"); b.className = "cell badge"; b.dataset.i = i;
    $("badgeLayer").appendChild(b);
  }
  // base
  const bl = $("baseLayer");
  if (cfg.base) { bl.style.backgroundImage = 'url("' + cfg.base + '")'; bl.classList.remove("placeholder"); }
  else { bl.style.backgroundImage = ""; bl.classList.add("placeholder"); }
  layout();
  refreshAll();
}
function refreshAll() { for (let i = 0; i < cfg.cells.length; i++) refreshCell(i); applyPanelLook(); updateInfo(); updateObsSize(); }
function numLabel(i) { const n = cfg.rows * cfg.cols; return String(i + 1).padStart(n > 99 ? 3 : 2, "0"); }
function fontStack() {
  const custom = cfg.fontData ? '"PanelRevealCustom", ' : "";
  const fam = (cfg.fontFamily || "").trim();
  return custom + (fam ? fam : '"Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif');
}
let fontLoadedKey = null;
function ensureFont() {
  if (!cfg.fontData) { fontLoadedKey = null; return; }
  if (fontLoadedKey === cfg.fontData) return;
  fontLoadedKey = cfg.fontData;
  try {
    const ff = new FontFace("PanelRevealCustom", 'url("' + cfg.fontData + '")');
    ff.load().then(f => { document.fonts.add(f); applyPanelLook(); }).catch(() => { if (PAGE === "settings") status("⚠ フォントファイルを読み込めませんでした。", true); });
  } catch (e) { /* FontFace unsupported */ }
}
function applyPanelLook() {
  ensureFont();
  const style = cfg.panelStyle === "image" && !cfg.panel ? "color" : cfg.panelStyle;
  document.querySelectorAll(".panel").forEach((p, i) => {
    p.classList.toggle("custom-board", style === "image" && cfg.panelFit === "cover");
    p.classList.toggle("custom-tile", style === "image" && cfg.panelFit === "tile");
    p.classList.toggle("glass", style === "glass");
    p.style.backgroundColor = cfg.panelColor || "#3a3d42";
    const num = p.querySelector(".num");
    if (num && geo) {
      num.textContent = numLabel(i);
      num.style.display = cfg.showNumbers ? "" : "none";
      num.style.color = cfg.numberColor || "#ffffff";
      num.style.fontFamily = fontStack();
      num.style.fontWeight = cfg.fontBold ? "bold" : "normal";
      const fs = Math.min(geo.cw, geo.ch) * (cfg.numberScale || 50) / 100;
      num.style.fontSize = fs + "px";
      const ow = (cfg.outlineWidth || 0) * geo.bw / 1920;
      if (ow > 0) { num.style.webkitTextStroke = (ow * 2) + "px " + (cfg.outlineColor || "#000000"); num.style.paintOrder = "stroke fill"; }
      else { num.style.webkitTextStroke = ""; }
    }
    if (cfg.panel) {
      document.documentElement.style.setProperty("--panelimg", 'url("' + cfg.panel + '")');
      const rc = cellRect(+p.dataset.i);
      p.style.backgroundPosition = (-rc.x) + "px " + (-rc.y) + "px";
    } else p.style.backgroundPosition = "";
  });
}
function refreshCell(i) {
  const c = cfg.cells[i], prog = cfg.progress[i] || 0;
  const need = c.durable ? 2 : 1;
  const open = mode === "play" && prog >= need;
  const p = $("panelLayer").children[i];
  if (!p) return;
  p.classList.toggle("open", open);
  p.classList.toggle("cracked", mode === "play" && !open && c.durable && prog >= 1);
  const hit = $("hitLayer").children[i];
  const img = hit.querySelector("img");
  if (c.hit && c.hitImage) {
    if (img.getAttribute("src") !== c.hitImage) img.src = c.hitImage;
    img.style.display = "block";
    loadImg(c.hitImage).then(im => {
      if (!im) return;
      const rc = cellRect(i);
      // fit inside the cell, keep aspect, never upscale
      const k = Math.min(1, rc.w / im.naturalWidth, rc.h / im.naturalHeight);
      img.style.width = (im.naturalWidth * k) + "px"; img.style.height = (im.naturalHeight * k) + "px";
    });
  } else { img.removeAttribute("src"); img.style.display = "none"; }
  const b = $("badgeLayer").children[i];
  const fs = Math.max(9, Math.min(16, geo.cw / 9, geo.ch / 7));
  b.style.fontSize = fs + "px";
  let html = "";
  if (c.durable) html += '<span class="b-dur">耐久2</span>';
  if (c.hit) html += '<span class="b-hit">★当たり</span>';
  if (c.hit && !c.hitImage) html += '<span class="b-noimg">画像なし</span>';
  b.innerHTML = html;
  b.style.outline = (mode === "edit" && i === selected) ? "3px solid #ffd27a" : "";
  b.style.outlineOffset = "-3px";
}
function placeCells() {
  if (!geo) return;
  for (let i = 0; i < cfg.cells.length; i++) {
    const rc = cellRect(i);
    for (const L of ["hitLayer", "panelLayer", "badgeLayer"]) { const el = $(L).children[i]; if (el) place(el, rc); }
  }
  applyPanelLook();
  for (let i = 0; i < cfg.cells.length; i++) refreshCell(i);
}

// ---------- interaction ----------
function tool() { return document.querySelector('input[name=tool]:checked').value; }
function onCellClick(i, right) {
  if (mode === "play") { playClick(i); return; }
  selected = i;
  let t = tool();
  if (right) t = t === "hit" ? "durable" : "hit";
  const c = cfg.cells[i];
  if (t === "durable") { c.durable = !c.durable; cfg.progress[i] = 0; resetProgress.add(i); }
  else {
    if (!c.hit) { c.hit = true; if (!c.hitImage) pickHitImage(i); }
    else pickHitImage(i); // already hit: change image / remove
  }
  for (let k = 0; k < cfg.cells.length; k++) refreshCell(k);
  updateInfo(); save();
}
function syncFromStorage() {
  const st = readStored(); if (!st) return false;
  const n = normalize(st);
  const changedShape = n.rows !== cfg.rows || n.cols !== cfg.cols;
  cfg = n; hasConfig = true;
  return changedShape;
}
function playClick(i) {
  if (PAGE === "obs") {
    if (!cfg.cells[i]) return;
    const c0 = cfg.cells[i], need0 = c0.durable ? 2 : 1;
    if ((cfg.progress[i] || 0) >= need0) return;
    cfg.progress[i] = (cfg.progress[i] || 0) + 1;
    refreshCell(i); saveObsProgress();
    return;
  }
  if (syncFromStorage() || $("panelLayer").children.length !== cfg.cells.length) { build(); updateHint(); }
  if (!cfg.cells[i]) return;
  const c = cfg.cells[i], need = c.durable ? 2 : 1;
  if ((cfg.progress[i] || 0) >= need) return;
  cfg.progress[i] = (cfg.progress[i] || 0) + 1;
  refreshCell(i);
  try {
    const st = readStored(); const n = st ? normalize(st) : cfg;
    if (n.rows === cfg.rows && n.cols === cfg.cols) { n.progress = cfg.progress.slice(); persist(JSON.stringify(n)); }
    else persist(JSON.stringify(cfg));
  } catch (e) { /* ignore */ }
}
function pickHitImage(i) { pendingHit = i; const f = $("hitFile"); f.value = ""; f.click(); }

function updateInfo() {
  const el = $("cellInfo");
  if (!el) return;
  if (selected < 0 || selected >= cfg.cells.length) { el.textContent = "マスをクリックすると、ここに設定が出ます。"; return; }
  const c = cfg.cells[selected];
  const r = Math.floor(selected / cfg.cols) + 1, col = selected % cfg.cols + 1;
  el.innerHTML = '<b>' + r + '行 ' + col + '列</b><br>パネル：' + (c.durable ? "耐久2回（1回目でヒビ、2回目で開く）" : "1回で開く") +
    '<br>当たり：' + (c.hit ? "あり" : "なし") + (c.hit && c.hitImage ? ' <img src="' + c.hitImage + '">' : (c.hit ? "（画像なし）" : "")) +
    '<div class="bulk" style="margin-top:4px">' +
    '<button data-act="dur">' + (c.durable ? "1回で開くに戻す" : "耐久2回にする") + '</button>' +
    (c.hit ? '<button data-act="img">当たり画像を選ぶ</button><button data-act="unhit">当たりを外す</button>' : '<button data-act="hit">当たりにする</button>') +
    '</div>';
}
// ---------- settings page controls ----------
function on(id, ev, fn) { const el = $(id); if (el) el.addEventListener(ev, fn); }

if (PAGE === "settings") {
  $("cellInfo").addEventListener("click", (e) => {
    const a = e.target.dataset && e.target.dataset.act; if (!a || selected < 0) return;
    const c = cfg.cells[selected];
    if (a === "dur") { c.durable = !c.durable; cfg.progress[selected] = 0; resetProgress.add(selected); }
    if (a === "hit") { c.hit = true; if (!c.hitImage) pickHitImage(selected); }
    if (a === "img") pickHitImage(selected);
    if (a === "unhit") { c.hit = false; c.hitImage = null; }
    refreshCell(selected); updateInfo(); save();
  });

  $("hitFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; const i = pendingHit; if (!f || i < 0) return;
    try {
      const r = await readImageFile(f, 800, true);
      cfg.cells[i].hitImage = r.src; cfg.cells[i].hit = true;
      refreshCell(i); updateInfo(); save();
    } catch (err) { status("⚠ 画像を読み込めませんでした。", true); }
  });

  $("baseFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = await readImageFile(f, 2560, false);
      cfg.base = r.src;
      if (r.w) { cfg.baseW = r.w; cfg.baseH = r.h; } else { const im = await loadImg(r.src); cfg.baseW = im ? im.naturalWidth : 0; cfg.baseH = im ? im.naturalHeight : 0; }
      build(); save(true);
    } catch (err) { status("⚠ 画像を読み込めませんでした。", true); }
    e.target.value = "";
  });
  $("clearBase").onclick = () => { cfg.base = null; cfg.baseW = cfg.baseH = 0; build(); save(); };
  $("aspect").onchange = (e) => { cfg.aspect = e.target.value; layout(); save(); };

  $("applyGrid").onclick = () => {
    cfg.rows = clampInt($("rows").value, 1, 40, cfg.rows); cfg.cols = clampInt($("cols").value, 1, 40, cfg.cols);
    $("rows").value = cfg.rows; $("cols").value = cfg.cols;
    cfg.cells = freshCells(cfg.rows * cfg.cols); cfg.progress = cfg.cells.map(() => 0); selected = -1;
    cfg.cells.forEach((_, i) => resetProgress.add(i));
    build(); save();
  };
  $("gap").oninput = (e) => { cfg.gap = +e.target.value; $("gapVal").textContent = cfg.gap; layout(); save(); };
  $("gapColor").oninput = (e) => { cfg.gapColor = e.target.value; layout(); save(); };

  $("panelStyle").onchange = (e) => { cfg.panelStyle = e.target.value; applyPanelLook(); save(); };
  $("panelColor").oninput = (e) => { cfg.panelColor = e.target.value; applyPanelLook(); save(); };
  $("panelFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const r = await readImageFile(f, 2560, true); cfg.panel = r.src; cfg.panelStyle = "image"; syncInputs(); build(); save(true); }
    catch (err) { status("⚠ 画像を読み込めませんでした。", true); }
    e.target.value = "";
  });
  $("clearPanel").onclick = () => { cfg.panel = null; if (cfg.panelStyle === "image") cfg.panelStyle = "color"; syncInputs(); applyPanelLook(); save(); };
  $("panelFit").onchange = (e) => { cfg.panelFit = e.target.value; applyPanelLook(); save(); };

  $("showNumbers").onchange = (e) => { cfg.showNumbers = e.target.checked; applyPanelLook(); save(); };
  $("numberColor").oninput = (e) => { cfg.numberColor = e.target.value; applyPanelLook(); save(); };
  $("numberScale").oninput = (e) => { cfg.numberScale = +e.target.value; $("numberScaleVal").textContent = cfg.numberScale; applyPanelLook(); save(); };
  $("fontPreset").onchange = (e) => { if (!e.target.value) return; cfg.fontFamily = e.target.value; $("fontFamily").value = cfg.fontFamily; applyPanelLook(); save(); };
  $("fontFamily").oninput = (e) => { cfg.fontFamily = e.target.value; applyPanelLook(); save(); };
  $("fontBold").onchange = (e) => { cfg.fontBold = e.target.checked; applyPanelLook(); save(); };
  $("outlineColor").oninput = (e) => { cfg.outlineColor = e.target.value; applyPanelLook(); save(); };
  $("outlineWidth").oninput = (e) => { cfg.outlineWidth = clampInt(e.target.value, 0, 30, 0); applyPanelLook(); save(); };
  $("fontFile").addEventListener("change", (e) => {
    const f = e.target.files[0]; if (!f) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try { const ff = new FontFace("PanelRevealCheck", 'url("' + fr.result + '")'); await ff.load(); }
      catch (err) { status("⚠ このフォントファイルは読み込めませんでした。", true); return; }
      cfg.fontData = fr.result; cfg.fontName = f.name; fontLoadedKey = null;
      syncInputs(); applyPanelLook(); save(true);
    };
    fr.readAsDataURL(f); e.target.value = "";
  });
  $("clearFont").onclick = () => { cfg.fontData = null; cfg.fontName = ""; syncInputs(); applyPanelLook(); save(); };

  document.querySelectorAll("[data-bulk]").forEach(b => b.onclick = () => {
    const k = b.dataset.bulk;
    cfg.cells.forEach((c, i) => { if (k === "normal") { c.durable = false; cfg.progress[i] = 0; resetProgress.add(i); } if (k === "durable") { c.durable = true; cfg.progress[i] = 0; resetProgress.add(i); } if (k === "clearhit") { c.hit = false; c.hitImage = null; } });
    refreshAll(); save();
  });

  $("exportBtn").onclick = () => {
    const blob = new Blob([JSON.stringify(Object.assign({ app: "panel-reveal", version: 2 }, mergedForSave()), null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    const d = new Date(), z = (n) => String(n).padStart(2, "0");
    a.download = "panel-reveal_" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "_" + z(d.getHours()) + z(d.getMinutes()) + ".json";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $("importFile").addEventListener("change", (e) => {
    const f = e.target.files[0]; if (!f) return;
    importJsonFile(f, (ok) => { if (ok) { selected = -1; status("JSONを読み込みました。"); } else status("⚠ JSONを読み込めませんでした。ファイルを確認してください。", true); });
    e.target.value = "";
  });
  $("resetAll").onclick = () => { if (!confirm("設定と画像をすべて消して初期状態に戻しますか？")) return; cfg = defaults(); selected = -1; cfg.cells.forEach((_, i) => resetProgress.add(i)); syncInputs(); build(); save(true); };

  $("hideControls").onchange = updatePlayUrl;
  $("copyUrl").onclick = () => copyText($("playUrl").value, "本番ページのURLをコピーしました。");
  $("copySize").onclick = () => copyText($("obsW").textContent + "x" + $("obsH").textContent, "サイズをコピーしました。");
  $("sizeMode").onchange = () => { sizeMode = $("sizeMode").value; if (sizeMode === "h") sizeVal = 1080; if (sizeMode === "w") sizeVal = 1920; $("sizeVal").value = sizeVal; updateObsSize(); saveSizePref(); };
  $("sizeVal").oninput = () => { sizeVal = clampInt($("sizeVal").value, 16, 8192, sizeVal); updateObsSize(); saveSizePref(); };

  window.addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== META_KEY) return;
    const upd = (txt) => { try { const n = normalize(JSON.parse(txt)); cfg.progress = n.progress.slice(); } catch (err) {} };
    if (e.key === KEY && e.newValue) { upd(e.newValue); return; }
    idbGet().then(t => { if (t) { idbCache = t; upd(t); } }).catch(() => {});
  });
}

function importJsonFile(f, cb) {
  const fr = new FileReader();
  fr.onload = () => {
    let ok = false;
    try {
      const o = JSON.parse(fr.result);
      if (!o || typeof o !== "object" || (!Array.isArray(o.cells) && !o.rows)) throw new Error("bad");
      cfg = normalize(o); hasConfig = true; ok = true;
      syncInputs(); build();
      persist(JSON.stringify(cfg)).then(r => { if (!r.lsOk && !r.idbOk && PAGE === "settings") status("⚠ ブラウザに自動保存できませんでした。", true); });
    } catch (err) { ok = false; }
    if (cb) cb(ok);
  };
  fr.onerror = () => cb && cb(false);
  fr.readAsText(f);
}

// ---------- OBS size / play URL (settings) ----------
let sizeMode = "fit", sizeVal = 1080;
const SIZE_KEY = "panel-reveal-obssize-v1";
function saveSizePref() { try { localStorage.setItem(SIZE_KEY, JSON.stringify({ sizeMode, sizeVal })); } catch (e) {} }
function loadSizePref() { try { const o = JSON.parse(localStorage.getItem(SIZE_KEY) || "null"); if (o) { sizeMode = o.sizeMode || "fit"; sizeVal = clampInt(o.sizeVal, 16, 8192, 1080); } } catch (e) {} }
function obsSize() {
  const ar = aspect();
  let w, h;
  if (sizeMode === "h") { h = sizeVal; w = Math.round(h * ar); }
  else if (sizeMode === "w") { w = sizeVal; h = Math.round(w / ar); }
  else if (ar >= 1920 / 1080) { w = 1920; h = Math.round(1920 / ar); }
  else { h = 1080; w = Math.round(1080 * ar); }
  return [Math.max(1, w), Math.max(1, h)];
}
function updateObsSize() {
  if (PAGE !== "settings" || !$("obsW")) return;
  const [w, h] = obsSize();
  $("obsW").textContent = w; $("obsH").textContent = h;
  $("sizeVal").hidden = sizeMode === "fit";
  const src = cfg.base && cfg.baseW ? "下地画像（" + cfg.baseW + "×" + cfg.baseH + "）" : "下地なし時の形 " + cfg.aspect;
  $("obsNote").textContent = src + " の比率に合わせたサイズです。OBSのブラウザソースの幅・高さにこの値を入れると、余白なしでぴったり表示されます。";
}
function playUrl() {
  const u = new URL("play.html", location.href);
  if ($("hideControls") && $("hideControls").checked) u.searchParams.set("controls", "0");
  return u.href;
}
function updatePlayUrl() { if (!$("playUrl")) return; const u = playUrl(); $("playUrl").value = u; $("openPlay").href = u; }
async function copyText(t, ok) {
  try { await navigator.clipboard.writeText(t); status(ok); }
  catch (e) { const inp = $("playUrl"); inp.select(); try { document.execCommand("copy"); status(ok); } catch (e2) { status("コピーできませんでした。欄の文字を選択してコピーしてください。", true); } }
}

// ---------- play page ----------
function updateHint() { if (PAGE === "play") document.body.classList.toggle("noconfig", !hasConfig); }
let dropTimer = null;
function dropMsg(t) { const el = $("dropMsg"); if (!el) return; el.textContent = t; el.style.display = "block"; clearTimeout(dropTimer); dropTimer = setTimeout(() => { el.style.display = "none"; }, 3000); }
if (PLAYLIKE) {
  const q = new URLSearchParams(location.search);
  if (q.get("controls") === "0") document.body.classList.add("nocontrols");
  $("closeAll").onclick = () => {
    if (PAGE !== "obs") syncFromStorage();
    cfg.progress = cfg.cells.map(() => 0); build();
    if (PAGE === "obs") { saveObsProgress(); return; }
    persist(JSON.stringify(cfg));
  };
}
if (PAGE === "play") {
  $("playImport").addEventListener("change", (e) => {
    const f = e.target.files[0]; if (!f) return;
    importJsonFile(f, (ok) => { updateHint(); dropMsg(ok ? "設定を読み込みました。" : "JSONを読み込めませんでした。"); });
    e.target.value = "";
  });
  window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragover"); });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragover"); });
  window.addEventListener("drop", (e) => {
    e.preventDefault(); document.body.classList.remove("dragover");
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    importJsonFile(f, (ok) => { updateHint(); dropMsg(ok ? "設定を読み込みました。" : "JSONファイルを読み込めませんでした。"); });
  });
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== META_KEY) return;
    if (e.key === KEY && e.newValue === null && !(getMeta() && getMeta().ls === false)) { hasConfig = false; cfg = defaults(); build(); updateHint(); return; }
    if (e.key === KEY && e.newValue) { try { cfg = normalize(JSON.parse(e.newValue)); hasConfig = true; build(); updateHint(); } catch (err) {} return; }
    idbGet().then(t => { if (t) { idbCache = t; try { cfg = normalize(JSON.parse(t)); hasConfig = true; build(); updateHint(); } catch (err) {} } }).catch(() => {});
  });
}

// ---------- OBS HTML export (settings) ----------
function exportMsg(text, kind) {
  const el = $("exportMsg");
  if (el) { el.textContent = text; el.className = "exportmsg " + (kind || ""); el.hidden = !text; }
  status(text, kind === "err");
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return true;
  } catch (e) {
    try { window.open(url, "_blank"); return true; } catch (e2) { return false; }
  }
}
async function exportObsHtml() {
  const btn = $("exportObs");
  try {
    if (btn) btn.disabled = true;
    exportMsg("OBS用HTMLを書き出しています…", "");
    const bundle = window.__OBS_BUNDLE__;
    if (!bundle || !bundle.play || !bundle.css || !bundle.js) throw new Error("書き出し用データ（obs-bundle.js）が読み込めていません。ページを再読み込み（Ctrl+F5）してください。");
    const css = bundle.css, js = bundle.js, playHtml = bundle.play;
    const conf = normalize(mergedForSave());
    conf.progress = conf.cells.map(() => 0);
    const exportId = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    const embed = { exportId, hideControls: !!($("hideObsControls") && $("hideObsControls").checked), size: obsSize(), config: conf };
    const json = JSON.stringify(embed).replace(/</g, "\\u003c");
    let html = playHtml;
    const put = (str, find, repl) => { const i = str.indexOf(find); if (i < 0) throw new Error("テンプレートの形が想定と違います（" + find + "）"); return str.slice(0, i) + repl + str.slice(i + find.length); };
    html = put(html, '<link rel="stylesheet" href="style.css">', "<style>\n" + css.replace(/<\/style/gi, "<\\/style") + "\nbody.obs, body.obs #stage { background: transparent; }\n</style>");
    html = put(html, '<body class="play" data-page="play">', '<body class="play obs" data-page="obs">');
    html = put(html, "<title>パネルめくりボード 本番</title>", "<title>パネルめくりボード OBS用</title>");
    html = html.replace(/\s*<label class="filebtn" id="loadLabel">[\s\S]*?<\/label>/, "");
    html = html.replace(/\s*<div id="hint">[\s\S]*?<\/div>\s*<div id="dropMsg"><\/div>/, "");
    html = put(html, '<script src="app.js"></script>', '<script>window.__PANEL_REVEAL_EMBEDDED__ = ' + json + ';</script>\n<script>\n' + js.replace(/<\/script/gi, "<\\/script") + '\n</script>');
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const d = new Date(), z = (n) => String(n).padStart(2, "0");
    const name = "panel-reveal-obs_" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "_" + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + ".html";
    if (!downloadBlob(blob, name)) throw new Error("ファイルのダウンロードを開始できませんでした。");
    const [w, h] = obsSize();
    const mb = (blob.size / 1048576).toFixed(1);
    let warn = "";
    if (conf.cells.some(c => c.hit && !c.hitImage)) warn += "\n※ 当たり画像が未設定の当たりマスがあります。";
    exportMsg("✅ 書き出しました：" + name + "（" + mb + " MB）\nダウンロードフォルダを確認してください。OBSのブラウザソースは 幅 " + w + " × 高さ " + h + " px です。" + warn, "ok");
    const link = $("exportLink");
    if (link) { link.hidden = false; link.href = URL.createObjectURL(blob); link.download = name; }
  } catch (e) {
    console.error(e);
    const msg = "⚠ OBS用HTMLを書き出せませんでした：" + (e && e.message ? e.message : String(e));
    exportMsg(msg, "err");
    try { alert(msg); } catch (e2) {}
  } finally {
    if (btn) btn.disabled = false;
  }
}
if (PAGE === "settings" && $("exportObs")) $("exportObs").onclick = exportObsHtml;

function syncInputs() {
  if (PAGE !== "settings") return;
  $("rows").value = cfg.rows; $("cols").value = cfg.cols; $("gap").value = cfg.gap; $("gapVal").textContent = cfg.gap;
  $("gapColor").value = cfg.gapColor; $("aspect").value = cfg.aspect; $("panelFit").value = cfg.panelFit;
  $("panelStyle").value = cfg.panelStyle; $("panelColor").value = cfg.panelColor || "#3a3d42";
  $("showNumbers").checked = cfg.showNumbers; $("numberColor").value = cfg.numberColor || "#ffffff";
  $("numberScale").value = cfg.numberScale; $("numberScaleVal").textContent = cfg.numberScale;
  $("fontFamily").value = cfg.fontFamily || ""; $("fontBold").checked = !!cfg.fontBold;
  $("outlineColor").value = cfg.outlineColor || "#000000"; $("outlineWidth").value = cfg.outlineWidth || 0;
  $("fontInfo").textContent = "読み込んだフォント：" + (cfg.fontData ? (cfg.fontName || "あり") : "なし");
  $("sizeMode").value = sizeMode; $("sizeVal").value = sizeVal;
  updatePlayUrl(); updateObsSize();
}

window.addEventListener("resize", () => layout());
if (PAGE === "settings") loadSizePref();
load(); syncInputs(); build(); updateHint();
loadIdb();
window.__panelReveal = { get cfg() { return cfg; }, get geo() { return geo; } };
})();
