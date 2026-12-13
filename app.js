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
function defaults() { return { rows: 5, cols: 7, gap: 4, gapColor: "#ffffff", base: null, baseW: 0, baseH: 0, aspect: "16:9", panel: null, panelFit: "cover", cells: freshCells(35), progress: [] }; }
let cfg = defaults();
let mode = "edit";
let selected = -1;
let pendingHit = -1;
const imgCache = new Map();
function loadImg(src) {
  if (imgCache.has(src)) return Promise.resolve(imgCache.get(src));
  return new Promise((res) => { const im = new Image(); im.onload = () => { imgCache.set(src, im); res(im); }; im.onerror = () => res(null); im.src = src; });
}

function status(msg, warn) { const s = $("status"); s.textContent = msg || ""; s.classList.toggle("warn", !!warn); }

// ---------- persistence ----------
let saveTimer = null;
function save(now) {
  clearTimeout(saveTimer);
  const doSave = () => {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); status("自動保存しました（" + new Date().toLocaleTimeString("ja-JP") + "）"); }
    catch (e) {
      status("⚠ ブラウザの保存容量がいっぱいで自動保存できませんでした。画像を小さくするか、「JSONで書き出す」で保存してください。", true);
    }
  };
  if (now) doSave(); else saveTimer = setTimeout(doSave, 300);
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    cfg = normalize(o);
  } catch (e) { console.warn(e); }
}
function normalize(o) {
  const d = defaults();
  const c = Object.assign(d, o || {});
  c.rows = clampInt(c.rows, 1, 40, 5); c.cols = clampInt(c.cols, 1, 40, 7);
  c.gap = clampInt(c.gap, 0, 20, 4);
  const n = c.rows * c.cols;
  const cells = Array.isArray(c.cells) ? c.cells : [];
  c.cells = Array.from({ length: n }, (_, i) => { const x = cells[i] || {}; return { durable: !!x.durable, hit: !!x.hit, hitImage: typeof x.hitImage === "string" ? x.hitImage : null }; });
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
  board.style.setProperty("--gap", cfg.gapColor);
  const g = cfg.gap * Math.max(0.5, bw / 1280); // scale gap with board size
  const cw = (bw - g * (cfg.cols + 1)) / cfg.cols, ch = (bh - g * (cfg.rows + 1)) / cfg.rows;
  geo = { bw, bh, g, cw, ch };
  placeCells();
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
    p.innerHTML = crackSVG(i + 1);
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
function refreshAll() { for (let i = 0; i < cfg.cells.length; i++) refreshCell(i); applyPanelLook(); updateInfo(); }
function applyPanelLook() {
  document.querySelectorAll(".panel").forEach(p => {
    p.classList.toggle("custom-board", !!cfg.panel && cfg.panelFit === "cover");
    p.classList.toggle("custom-tile", !!cfg.panel && cfg.panelFit === "tile");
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
  if (t === "durable") { c.durable = !c.durable; cfg.progress[i] = 0; }
  else {
    if (!c.hit) { c.hit = true; if (!c.hitImage) pickHitImage(i); }
    else pickHitImage(i); // already hit: change image / remove
  }
  for (let k = 0; k < cfg.cells.length; k++) refreshCell(k);
  updateInfo(); save();
}
function playClick(i) {
  const c = cfg.cells[i], need = c.durable ? 2 : 1;
  if ((cfg.progress[i] || 0) >= need) return;
  cfg.progress[i] = (cfg.progress[i] || 0) + 1;
  refreshCell(i); save();
}
function pickHitImage(i) { pendingHit = i; const f = $("hitFile"); f.value = ""; f.click(); }

function updateInfo() {
  const el = $("cellInfo");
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
$("cellInfo").addEventListener("click", (e) => {
  const a = e.target.dataset && e.target.dataset.act; if (!a || selected < 0) return;
  const c = cfg.cells[selected];
  if (a === "dur") { c.durable = !c.durable; cfg.progress[selected] = 0; }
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

// ---------- controls ----------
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
  build(); save();
};
$("gap").oninput = (e) => { cfg.gap = +e.target.value; $("gapVal").textContent = cfg.gap; layout(); save(); };
$("gapColor").oninput = (e) => { cfg.gapColor = e.target.value; layout(); save(); };

$("panelFile").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { const r = await readImageFile(f, 2560, true); cfg.panel = r.src; build(); save(true); }
  catch (err) { status("⚠ 画像を読み込めませんでした。", true); }
  e.target.value = "";
});
$("clearPanel").onclick = () => { cfg.panel = null; applyPanelLook(); save(); };
$("panelFit").onchange = (e) => { cfg.panelFit = e.target.value; applyPanelLook(); save(); };

document.querySelectorAll("[data-bulk]").forEach(b => b.onclick = () => {
  const k = b.dataset.bulk;
  cfg.cells.forEach((c, i) => { if (k === "normal") { c.durable = false; cfg.progress[i] = 0; } if (k === "durable") { c.durable = true; cfg.progress[i] = 0; } if (k === "clearhit") { c.hit = false; c.hitImage = null; } });
  refreshAll(); save();
});

function setMode(m) {
  mode = m; document.body.classList.toggle("edit", m === "edit"); document.body.classList.toggle("play", m === "play");
  requestAnimationFrame(() => { layout(); });
}
$("toPlay").onclick = () => setMode("play");
$("toEdit").onclick = () => setMode("edit");
$("closeAll").onclick = () => { cfg.progress = cfg.cells.map(() => 0); refreshAll(); save(); };

$("exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(Object.assign({ app: "panel-reveal", version: 1 }, cfg), null, 1)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  a.download = "panel-reveal_" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "_" + z(d.getHours()) + z(d.getMinutes()) + ".json";
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$("importFile").addEventListener("change", (e) => {
  const f = e.target.files[0]; if (!f) return;
  const fr = new FileReader();
  fr.onload = () => {
    try { cfg = normalize(JSON.parse(fr.result)); selected = -1; syncInputs(); build(); save(true); status("JSONを読み込みました。"); }
    catch (err) { status("⚠ JSONを読み込めませんでした。ファイルを確認してください。", true); }
  };
  fr.readAsText(f); e.target.value = "";
});
$("resetAll").onclick = () => { if (!confirm("設定と画像をすべて消して初期状態に戻しますか？")) return; cfg = defaults(); selected = -1; syncInputs(); build(); save(true); };

function syncInputs() {
  $("rows").value = cfg.rows; $("cols").value = cfg.cols; $("gap").value = cfg.gap; $("gapVal").textContent = cfg.gap;
  $("gapColor").value = cfg.gapColor; $("aspect").value = cfg.aspect; $("panelFit").value = cfg.panelFit;
}

window.addEventListener("resize", () => layout());
load(); syncInputs(); build();
window.__panelReveal = { get cfg() { return cfg; }, get geo() { return geo; } };
})();
