// =====================================================================
// SEMESTER WRAPPED - share.js  (v3.4: the share image is the receipt)
// Turns a WrapResult (see CHANGES-v3.md §4) into a 1080x1920 story image PNG and
// opens a share sheet with: preview, Download image, Share, Copy link, Close.
//
//   import { openShare, shareUrl } from "./share.js";
//   openShare(wrapResult);          // returns a Promise, resolves when the image is ready
//
// The image: the same receipt as the last slide (your grades, your numbers, your
// personality, a barcode made from your own grades), printed on white paper over
// the app's colourful "Playground" background (gradient, bubbles, shapes, waves),
// with the logo + site address at the bottom. No comparison with other students.
//
// Everything is drawn by hand on a <canvas> (works the same in every browser).
// All text from the API goes in with fillText, never innerHTML.
// =====================================================================

import { PALETTES } from "./palettes.js";

const W = 1080;
const H = 1920;
const INK = "#F5F5F7";
const INK2 = "rgba(245,245,247,.72)";
const DARK = "#0F1112";
const PAPER = "#FBFAF6";
const MUTED = "rgba(15,17,18,.62)";

const FONT = '"Outfit", ui-sans-serif, system-ui, sans-serif';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
const MONO = `ui-monospace, "Cascadia Mono", Consolas, "SF Mono", Menlo, ${EMOJI}, monospace`;

// Font files + logo, found relative to this script so it works from any page path
const FONT_FILES = ["400", "600", "800"].map((weight) => ({
  weight, url: new URL(`../fonts/outfit-${weight}.woff2`, import.meta.url).href,
}));
const MARK_URL = new URL("../assets/mark.svg", import.meta.url).href;

// ---------- Small helpers ----------

// Create an element with a class and (safe) text in one line
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

// API text can be anything: make it a trimmed one-line string with a max length
function clean(value, max = 80) {
  if (value == null) return "";
  const s = String(value).replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}

const isNum = (n) => typeof n === "number" && Number.isFinite(n);

// 91.83 -> "91.8", 97 -> "97"
function fmt(n) {
  if (!isNum(n)) return "–";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// "#A99BFF" -> "rgba(169,155,255,.5)"
function rgba(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  const v = m ? parseInt(m[1], 16) : 0xa99bff;
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

// Hue (0-360) and saturation (0-1) of a hex colour, or null if it isn't one
function hueOf(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return null;
  let h6 = m[1];
  if (h6.length === 3) h6 = h6.split("").map((ch) => ch + ch).join("");
  const r = parseInt(h6.slice(0, 2), 16) / 255, g = parseInt(h6.slice(2, 4), 16) / 255, b = parseInt(h6.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  const l = (max + min) / 2;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)) };
}

// The image's palette: the one whose accent hue is closest to the AI's mood colour.
// Grey / missing / invalid colours get the default, lavender.
function pickPalette(moodColor) {
  const mood = hueOf(moodColor);
  if (!mood || mood.s < 0.15) return "lavender";
  let best = "lavender", bestD = Infinity;
  for (const [name, p] of Object.entries(PALETTES)) {
    const ph = hueOf(p.accent);
    if (!ph) continue;
    const d = Math.min(Math.abs(ph.h - mood.h), 360 - Math.abs(ph.h - mood.h));
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

function siteHost() {
  // file:// pages have no host; then we simply leave it out
  return location.host || "";
}

/** The link that opens this Wrapped again: /?w=<id>, or for a sample /?sample=1&s=<key>. */
export function shareUrl(wrapResult) {
  const origin = location.origin && location.origin !== "null"
    ? location.origin
    : location.href.split(/[?#]/)[0].replace(/\/[^/]*$/, ""); // file:// fallback
  const id = wrapResult && wrapResult.id ? String(wrapResult.id) : "";
  if (id.startsWith("sample-")) {
    const key = id.slice("sample-".length);
    return key ? `${origin}/?sample=1&s=${encodeURIComponent(key)}` : `${origin}/?sample=1`;
  }
  return id ? `${origin}/?w=${encodeURIComponent(id)}` : `${origin}/`;
}

// A tiny seeded random generator, so one Wrapped always gets the same bubbles.
function seeded(text) {
  let s = 2166136261;
  for (const ch of String(text)) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- What goes on the receipt ----------
// The same rows as the receipt slide (js/story.js receiptSlide).
function receiptData(wrap) {
  const w = wrap || {};
  const stats = w.stats || {};
  const persona = w.persona || {};
  const paletteName = pickPalette(w.mood && w.mood.color);
  const courses = (Array.isArray(w.courses) ? w.courses : [])
    .filter((c) => c && isNum(c.grade))
    .map((c) => ({ name: clean(c.name, 60), grade: c.grade }));
  const ranked = [...courses].sort((a, b) => b.grade - a.grade);
  const year = clean(w.year || (String(w.term || "").match(/\d{4}/) || [""])[0] || new Date().getFullYear(), 8);
  const word = clean(persona.word || String(persona.title || "").replace(/^the\s+/i, "") || "Dreamer", 24);
  const top = stats.top && isNum(stats.top.grade) ? stats.top : ranked[0] || null;
  const count = isNum(stats.courseCount) ? stats.courseCount : courses.length;

  const rows = [
    ["Courses", fmt(count)],
    isNum(stats.hours) && stats.hours > 0 ? ["Hours", `${stats.hoursEstimated ? "about " : ""}${fmt(Math.round(stats.hours))}`] : null,
    isNum(stats.attendance) ? ["Attendance", `${fmt(stats.attendance)}%`] : null,
    isNum(stats.average) ? ["Average", `${fmt(stats.average)}%`] : null,
    top ? ["Best course", clean(top.name, 60), ` ${fmt(top.grade)}%`] : null, // the grade never gets cut off
  ].filter(Boolean);

  return {
    palette: paletteName,
    p: PALETTES[paletteName] || PALETTES.lavender,
    term: clean(w.term || w.year || "This semester", 40),
    year,
    ranked,
    rows,
    emoji: clean(persona.emoji || "✨", 8),
    word,
    badge: persona.badge && typeof persona.badge === "object" && persona.badge.word
      ? `with a touch of ${clean(persona.badge.emoji || "✨", 8)} ${clean(persona.badge.word, 24)}` : "",
    id: clean(w.id || "", 32),
    digits: `${year}${Math.round(stats.hours || count)}${ranked.map((c) => Math.round(c.grade)).join("")}`.replace(/\D/g, "").slice(0, 40),
    host: siteHost(),
  };
}

// ---------- Fonts + assets ----------
// Outfit is declared by css/theme.css; document.fonts.load() makes sure all three
// weights are really downloaded before we draw.
let assetsPromise = null;
function loadAssets() {
  if (assetsPromise) return assetsPromise;
  assetsPromise = (async () => {
    await Promise.all(FONT_FILES.map(async (f) => {
      try {
        let faces = [];
        try { faces = await document.fonts.load(`${f.weight} 40px "Outfit"`); } catch { faces = []; }
        // theme.css missing (e.g. a test page)? then register the face ourselves
        if (!faces.length && "FontFace" in window) {
          const buf = await (await fetch(f.url)).arrayBuffer();
          const face = new FontFace("Outfit", buf, { weight: f.weight });
          await face.load();
          document.fonts.add(face);
        }
      } catch (e) {
        console.warn("[share] font failed to load", f.url, e); // image still works with fallback fonts
      }
    }));
    try { await document.fonts.ready; } catch { /* very old browsers */ }

    let markImg = null;
    try {
      const svg = await (await fetch(MARK_URL)).text();
      if (svg.includes("<svg")) markImg = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
    } catch (e) { console.warn("[share] logo mark missing", e); markImg = null; }
    return { markImg };
  })();
  return assetsPromise;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------- Canvas helpers ----------
function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setFont(ctx, weight, size, family = FONT, spacing = 0) {
  ctx.font = `${weight} ${size}px ${family}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = spacing + "px";
}

// Draw one line of text inside a CSS-like line box (top + line-height),
// so the baseline sits where the browser would put it.
function textBox(ctx, text, x, top, lh) {
  const m = ctx.measureText("Hg");
  const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)[1]);
  const asc = m.fontBoundingBoxAscent || size * 1.0;
  const desc = m.fontBoundingBoxDescent || size * 0.26;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, x, top + (lh - (asc + desc)) / 2 + asc);
}

// Shorten one line with "…" until it fits
function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

// Split text into lines that fit maxWidth; the last allowed line gets "…"
function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width <= maxWidth || !line) line = test;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const rest = lines.slice(maxLines - 1).join(" ");
    lines.length = maxLines;
    lines[maxLines - 1] = ellipsize(ctx, rest + "…", maxWidth).replace(/……$/, "…");
  }
  return lines.map((l) => ellipsize(ctx, l, maxWidth));
}

// ---------- 1. The colourful background (same idea as js/background.js) ----------
function drawBackground(ctx, d) {
  const { p } = d;
  const rand = seeded(d.id || d.term);
  ctx.fillStyle = p.bg; ctx.fillRect(0, 0, W, H);

  // gradient wash, corner to corner
  const wash = ctx.createLinearGradient(0, 0, W, H);
  wash.addColorStop(0, rgba(p.blobs[0], 0.55));
  wash.addColorStop(0.5, rgba(p.blobs[2], 0.22));
  wash.addColorStop(1, rgba(p.blobs[1], 0.5));
  ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);

  // soft spotlights
  for (const [x, y, r, c, a] of [[160, 240, 620, 1, 0.5], [960, 980, 560, 2, 0.32], [300, 1700, 640, 0, 0.4]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(p.blobs[c], a)); g.addColorStop(1, rgba(p.blobs[c], 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // bubbles (with a little shine)
  for (let i = 0; i < 26; i++) {
    const r = 8 + rand() * 30;
    const x = rand() * W, y = 220 + rand() * (H - 300);
    ctx.fillStyle = "rgba(255,255,255,.08)";
    ctx.strokeStyle = "rgba(255,255,255,.42)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = Math.max(2, r * 0.16); ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke();
  }

  // playful shapes along the sides (ring, plus, triangle, squiggle, sparkle)
  const kinds = ["ring", "plus", "tri", "squiggle", "spark", "pill"];
  for (let i = 0; i < 12; i++) {
    const left = i % 2 === 0;
    const x = left ? 30 + rand() * 70 : W - 30 - rand() * 70;
    const y = 260 + (i / 12) * (H - 520) + rand() * 60;
    const s = 22 + rand() * 18;
    const color = p.blobs[i % 4] === "#FFFFFF" || /^#F/i.test(p.blobs[i % 4]) ? p.accent : p.blobs[i % 4];
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rand() * Math.PI);
    ctx.strokeStyle = rgba(color, 0.85); ctx.fillStyle = rgba(color, 0.85);
    ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round";
    const k = kinds[i % kinds.length];
    ctx.beginPath();
    if (k === "ring") { ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.stroke(); }
    else if (k === "plus") { ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.stroke(); }
    else if (k === "tri") { ctx.moveTo(0, -s); ctx.lineTo(s * 0.9, s * 0.7); ctx.lineTo(-s * 0.9, s * 0.7); ctx.closePath(); ctx.stroke(); }
    else if (k === "squiggle") { ctx.moveTo(-s * 1.2, 0); for (let t = -1.2; t <= 1.2; t += 0.1) ctx.lineTo(t * s, Math.sin(t * 5) * s * 0.35); ctx.stroke(); }
    else if (k === "spark") { for (let a = 0; a < 4; a++) { const ang = (a * Math.PI) / 2; ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(ang + 0.8) * s * 0.2, Math.sin(ang + 0.8) * s * 0.2, Math.cos(ang) * s, Math.sin(ang) * s); } ctx.stroke(); }
    else { roundRect(ctx, -s * 1.1, -s * 0.35, s * 2.2, s * 0.7, s * 0.35); ctx.fill(); }
    ctx.restore();
  }

  // three waves at the bottom
  [[H - 250, 0.3, 1], [H - 190, 0.36, 2], [H - 130, 0.45, 0]].forEach(([base, a, c], i) => {
    ctx.fillStyle = rgba(p.blobs[c] === "#FFFFFF" ? p.accent : p.blobs[c], a);
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, base + Math.sin(x / (150 + i * 40) + i * 1.7) * (22 + i * 6));
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  });
}

// ---------- 2. The receipt: laid out once (to know its height), then drawn ----------
const PW = 840;          // paper width
const PAD = 56;          // paper padding
const CW = PW - PAD * 2; // content width
const MONO_SIZE = 31, MONO_LH = 48;

// Builds a list of draw steps and returns them with the total paper height.
function receiptSteps(ctx, d) {
  const steps = [];
  let y = 52;
  steps.push({ t: "header", y }); y += 56 + 22;

  setFont(ctx, 800, 62, FONT, -1);
  const title = wrapLines(ctx, `${d.term} recap`, CW, 2);
  steps.push({ t: "title", y, lines: title }); y += title.length * 68 + 24;

  steps.push({ t: "dash", y }); y += 26;
  steps.push({ t: "bold", y, text: "YOUR GRADES" }); y += MONO_LH;
  const shown = d.ranked.slice(0, 8);
  shown.forEach((c, i) => { steps.push({ t: "pair", y, left: `${i + 1}  ${c.name}`, right: `${fmt(c.grade)}%` }); y += MONO_LH; });
  if (d.ranked.length > shown.length) { steps.push({ t: "muted", y, text: `+ ${d.ranked.length - shown.length} more` }); y += MONO_LH; }

  y += 14; steps.push({ t: "dash", y }); y += 26;
  d.rows.forEach(([k, v, tail = ""]) => { steps.push({ t: "pair", y, left: k, right: v, tail, keyMuted: true }); y += MONO_LH; });

  y += 14; steps.push({ t: "dash", y }); y += 34;
  steps.push({ t: "kicker", y, text: "MY SEMESTER PERSONALITY" }); y += 42;
  steps.push({ t: "persona", y }); y += 112;
  if (d.badge) { steps.push({ t: "badge", y, text: d.badge }); y += 48; }

  y += 26; steps.push({ t: "barcode", y }); y += 96 + 24;
  steps.push({ t: "footer", y }); y += 40;
  return { steps, height: y + 64 }; // + bottom padding and the torn edge
}

function drawReceipt(ctx, d, assets, x0, y0, steps, height) {
  const { p } = d;
  const xL = x0 + PAD, xR = x0 + PW - PAD, mid = x0 + PW / 2;

  // printer slot: a glowing bar the paper comes out of
  ctx.save();
  ctx.shadowColor = rgba(p.accent, 0.9); ctx.shadowBlur = 40;
  ctx.fillStyle = p.accent; roundRect(ctx, x0 - 30, y0 - 22, PW + 60, 24, 12); ctx.fill();
  ctx.restore();

  // the paper, with a torn zigzag edge at the bottom and a soft shadow
  const tooth = 30, deep = 16;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.moveTo(x0, y0); ctx.lineTo(x0 + PW, y0); ctx.lineTo(x0 + PW, y0 + height - deep);
  for (let x = PW; x > 0; x -= tooth) {
    ctx.lineTo(x0 + x - tooth / 2, y0 + height);
    ctx.lineTo(x0 + Math.max(0, x - tooth), y0 + height - deep);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // dark slot lip over the top edge of the paper
  ctx.fillStyle = "rgba(15,17,18,.85)"; ctx.fillRect(x0 - 10, y0 - 2, PW + 20, 6);

  ctx.fillStyle = DARK;
  for (const s of steps) {
    const y = y0 + s.y;
    if (s.t === "header") {
      let x = xL;
      if (assets.markImg) { ctx.drawImage(assets.markImg, x, y + 4, 48, 48); x += 64; }
      ctx.fillStyle = DARK; setFont(ctx, 700, 30, MONO, 3);
      textBox(ctx, "SEMESTER WRAPPED", x, y, 56);
      ctx.textAlign = "right"; textBox(ctx, d.year, xR, y, 56); ctx.textAlign = "left";
    } else if (s.t === "title") {
      ctx.fillStyle = DARK; setFont(ctx, 800, 62, FONT, -1);
      s.lines.forEach((l, i) => textBox(ctx, l, xL, y + i * 68, 68));
    } else if (s.t === "dash") {
      ctx.strokeStyle = "rgba(15,17,18,.5)"; ctx.lineWidth = 3; ctx.setLineDash([12, 10]);
      ctx.beginPath(); ctx.moveTo(xL, y); ctx.lineTo(xR, y); ctx.stroke(); ctx.setLineDash([]);
    } else if (s.t === "bold") {
      ctx.fillStyle = DARK; setFont(ctx, 700, MONO_SIZE, MONO, 2); textBox(ctx, s.text, xL, y, MONO_LH);
    } else if (s.t === "muted") {
      ctx.fillStyle = MUTED; setFont(ctx, 400, MONO_SIZE, MONO); textBox(ctx, s.text, xL, y, MONO_LH);
    } else if (s.t === "pair") {
      setFont(ctx, 700, MONO_SIZE, MONO);
      const tail = s.tail || "";
      const right = ellipsize(ctx, s.right, CW * 0.66 - ctx.measureText(tail).width) + tail;
      const rw = ctx.measureText(right).width;
      ctx.fillStyle = DARK; ctx.textAlign = "right"; textBox(ctx, right, xR, y, MONO_LH); ctx.textAlign = "left";
      setFont(ctx, 400, MONO_SIZE, MONO);
      ctx.fillStyle = s.keyMuted ? MUTED : DARK;
      textBox(ctx, ellipsize(ctx, s.left, CW - rw - 28), xL, y, MONO_LH);
    } else if (s.t === "kicker") {
      ctx.fillStyle = MUTED; setFont(ctx, 700, 26, MONO, 4); ctx.textAlign = "center";
      textBox(ctx, s.text, mid, y, 42); ctx.textAlign = "left";
    } else if (s.t === "persona") {
      // emoji + the ONE word, centred, shrinking if the word is long
      let size = 104;
      setFont(ctx, 800, size, FONT, -2);
      const emojiW = size * 1.15;
      while (size > 52 && ctx.measureText(d.word).width + emojiW + 20 > CW) { size -= 4; setFont(ctx, 800, size, FONT, -2); }
      const wordW = ctx.measureText(d.word).width;
      const eW = size * 1.15;
      const startX = mid - (eW + 20 + wordW) / 2;
      setFont(ctx, 400, size * 0.9, EMOJI);
      textBox(ctx, d.emoji, startX, y + (112 - size) / 2, size);
      ctx.fillStyle = DARK; setFont(ctx, 800, size, FONT, -2);
      textBox(ctx, d.word, startX + eW + 20, y + (112 - size) / 2, size);
    } else if (s.t === "badge") {
      setFont(ctx, 600, 28, MONO);
      const text = ellipsize(ctx, s.text, CW - 60);
      const bw = ctx.measureText(text).width + 48;
      ctx.fillStyle = DARK; roundRect(ctx, mid - bw / 2, y, bw, 44, 22); ctx.fill();
      ctx.fillStyle = PAPER; ctx.textAlign = "center"; textBox(ctx, text, mid, y, 44); ctx.textAlign = "left";
    } else if (s.t === "barcode") {
      // bars made from your own numbers, so every receipt gets a different one
      const digits = (d.digits || "2026").split("").map(Number);
      let x = xL, i = 0;
      ctx.fillStyle = DARK;
      while (x < xR) {
        const digit = digits[i % digits.length];
        const bar = 3 + (digit % 4) * 2.5, gap = 3 + ((digit + i) % 3) * 2.5;
        ctx.fillRect(x, y, Math.min(bar, xR - x), 96);
        x += bar + gap; i++;
      }
    } else if (s.t === "footer") {
      ctx.fillStyle = DARK; setFont(ctx, 700, 26, MONO, 2);
      textBox(ctx, "THANK YOU FOR STUDYING", xL, y, 40);
      if (d.id) { ctx.fillStyle = MUTED; ctx.textAlign = "right"; setFont(ctx, 400, 26, MONO); textBox(ctx, ellipsize(ctx, d.id.startsWith("sample-") ? "#SAMPLE" : `#${d.id}`, 300), xR, y, 40); ctx.textAlign = "left"; }
    }
  }
}

// ---------- 3. The whole image ----------
function drawReceiptImage(d, assets = {}) {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");

  drawBackground(ctx, d);

  // Top pill: "Fall 2026 · Wrapped"
  setFont(ctx, 600, 32, FONT, 1);
  const pillText = ellipsize(ctx, `${d.term} · Wrapped`, W - 240);
  const pw = ctx.measureText(pillText).width + 72;
  ctx.fillStyle = "rgba(15,17,18,.6)"; roundRect(ctx, (W - pw) / 2, 96, pw, 68, 34); ctx.fill();
  ctx.strokeStyle = "rgba(245,245,247,.25)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = INK; ctx.textAlign = "center"; textBox(ctx, pillText, W / 2, 96, 68); ctx.textAlign = "left";

  // The receipt, centred between the pill and the footer; scaled down if it's very long
  const { steps, height } = receiptSteps(ctx, d);
  const top = 250, bottom = 1730;
  const scale = Math.min(1, (bottom - top) / height);
  ctx.save();
  ctx.translate(W / 2, top + (bottom - top) / 2);
  ctx.scale(scale, scale);
  drawReceipt(ctx, d, assets, -PW / 2, -height / 2, steps, height);
  ctx.restore();

  // Footer: logo + name, and the site address
  const fy = 1786;
  ctx.fillStyle = "rgba(15,17,18,.55)"; roundRect(ctx, 60, fy - 18, W - 120, 100, 50); ctx.fill();
  setFont(ctx, 800, 36, FONT, -0.5);
  const brandW = (assets.markImg ? 56 + 16 : 0) + ctx.measureText("Semester Wrapped").width;
  let bx = d.host ? 100 : (W - brandW) / 2;
  if (assets.markImg) { ctx.drawImage(assets.markImg, bx, fy + 4, 56, 56); bx += 56 + 16; }
  ctx.fillStyle = INK; textBox(ctx, "Semester Wrapped", bx, fy + 10, 44);
  if (d.host) {
    ctx.fillStyle = INK2; setFont(ctx, 600, 30); ctx.textAlign = "right";
    textBox(ctx, ellipsize(ctx, d.host, 420), W - 100, fy + 13, 38); ctx.textAlign = "left";
  }
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";

  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas export failed"))), "image/png"));
}

async function renderPng(wrap) {
  const assets = await loadAssets(); // fonts first: the layout measures text with them
  return drawReceiptImage(receiptData(wrap), assets);
}

/** The receipt image as a PNG Blob. No UI. (renderCardCanvas kept as an alias for old callers.) */
export function renderCard(wrapResult) {
  return renderPng(wrapResult);
}
export const renderCardCanvas = renderCard;

// ---------- The share sheet (modal) ----------
let ui = null;          // DOM refs, built once
let current = null;     // { wrap, blob, file, objectUrl }
let lastFocus = null;   // where focus goes back to on close
const blobCache = new Map(); // wrap id -> Promise<Blob>, so reopening is instant

function buildSheet() {
  const overlay = el("div", "ss-overlay");
  overlay.hidden = true;

  const sheet = el("div", "ss-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-labelledby", "ss-title");
  sheet.setAttribute("aria-describedby", "ss-sub");

  const handle = el("div", "ss-handle");
  handle.setAttribute("aria-hidden", "true");
  const title = el("h2", "ss-title", "Share your Wrapped");
  title.id = "ss-title";
  const sub = el("p", "ss-sub", "Your receipt, sized for Instagram and TikTok stories.");
  sub.id = "ss-sub";
  const close = el("button", "ss-close");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  const x = el("span", "", "✕");
  x.setAttribute("aria-hidden", "true");
  close.append(x);

  const preview = el("div", "ss-preview is-loading");
  const img = el("img");
  img.alt = "";
  img.hidden = true;
  preview.append(img);

  const actions = el("div", "ss-actions");
  const download = el("button", "ss-btn is-primary", "Download image");
  const share = el("button", "ss-btn", "Share");
  const copy = el("button", "ss-btn", "Copy link");
  [download, share, copy].forEach((b) => { b.type = "button"; });
  actions.append(download, share, copy);

  const status = el("p", "ss-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const link = el("p", "ss-link");

  sheet.append(handle, close, title, sub, preview, actions, status, link);
  overlay.append(sheet);
  document.body.append(overlay);

  // Clicking the dark area outside the sheet closes it
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeShare(); });
  close.addEventListener("click", closeShare);
  download.addEventListener("click", onDownload);
  share.addEventListener("click", onShare);
  copy.addEventListener("click", onCopy);
  overlay.addEventListener("keydown", onKeydown);

  return { overlay, sheet, preview, img, download, share, copy, status, link, close };
}

function say(text) {
  ui.status.textContent = "";
  // small delay so screen readers notice a repeated message
  setTimeout(() => { ui.status.textContent = text; }, 30);
}

// Focus trap + Esc
function onKeydown(e) {
  if (e.key === "Escape") { e.preventDefault(); closeShare(); return; }
  if (e.key !== "Tab") return;
  const items = [...ui.sheet.querySelectorAll("button:not(:disabled), [href], [tabindex]:not([tabindex='-1'])")]
    .filter((n) => !n.hidden && n.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!ui.sheet.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

// Make the rest of the page inert while the sheet is open
function setBackgroundInert(on) {
  for (const child of document.body.children) {
    if (child === ui.overlay || child.classList.contains("sc-holder")) continue;
    if (on) {
      if (!child.hasAttribute("inert")) { child.setAttribute("inert", ""); child.dataset.ssInert = "1"; }
    } else if (child.dataset.ssInert) {
      child.removeAttribute("inert"); delete child.dataset.ssInert;
    }
  }
}

function setBusy(busy) {
  ui.download.disabled = busy;
  ui.share.disabled = busy;
  ui.preview.classList.toggle("is-loading", busy);
  ui.preview.setAttribute("aria-busy", busy ? "true" : "false");
}

function fileName(wrap) {
  const base = clean((wrap && (wrap.term || wrap.year)) || "semester", 30).toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `semester-wrapped-${base || "card"}.png`;
}

function shareText(wrap) {
  const p = (wrap && wrap.persona) || {};
  const word = clean(p.word || String(p.title || "").replace(/^the\s+/i, ""), 24);
  const who = word ? `My semester personality: ${word} ${clean(p.emoji, 8)}`.trim() : "My semester, wrapped";
  return `${who}. Make your own Semester Wrapped:`;
}

/**
 * Open the share sheet for a WrapResult. Safe to call again with a new result.
 * @returns {Promise<void>} resolves when the card image is ready (or failed)
 */
export async function openShare(wrapResult) {
  if (!ui) ui = buildSheet();
  if (ui.overlay.hidden) {
    lastFocus = document.activeElement;
    ui.overlay.hidden = false;
    setBackgroundInert(true);
  }
  if (current && current.objectUrl) URL.revokeObjectURL(current.objectUrl);
  current = { wrap: wrapResult, blob: null, file: null, objectUrl: null };
  const mine = current;

  // The sheet wears the card's palette (css/theme.css turns this into --accent etc.)
  ui.overlay.dataset.palette = pickPalette(wrapResult && wrapResult.mood && wrapResult.mood.color);
  ui.link.textContent = shareUrl(wrapResult);
  ui.img.hidden = true;
  ui.img.removeAttribute("src");
  ui.status.textContent = "";
  // Hide Share when the browser can't share at all (Copy link still works)
  ui.share.hidden = !navigator.share;
  ui.copy.style.gridColumn = navigator.share ? "" : "1 / -1";
  setBusy(true);
  ui.close.focus();

  const key = (wrapResult && wrapResult.id) || JSON.stringify(wrapResult || {}).slice(0, 500);
  if (!blobCache.has(key)) blobCache.set(key, renderPng(wrapResult));

  try {
    const blob = await blobCache.get(key);
    if (current !== mine) return; // a newer openShare() call took over
    mine.blob = blob;
    mine.objectUrl = URL.createObjectURL(blob);
    try { mine.file = new File([blob], fileName(wrapResult), { type: "image/png" }); } catch { mine.file = null; }
    ui.img.src = mine.objectUrl;
    ui.img.alt = `Your Semester Wrapped receipt: ${clean(wrapResult?.persona?.title || "your semester", 60)}`;
    ui.img.hidden = false;
    setBusy(false);
    say("Your receipt is ready.");
  } catch (err) {
    console.error("[share] could not make the card", err);
    blobCache.delete(key);
    if (current !== mine) return;
    setBusy(false);
    ui.download.disabled = true;
    ui.share.disabled = !navigator.share; // can still share the link
    say("We couldn't draw the image, but you can still share your link.");
  }
}

export function closeShare() {
  if (!ui || ui.overlay.hidden) return;
  ui.overlay.hidden = true;
  setBackgroundInert(false);
  if (lastFocus && typeof lastFocus.focus === "function" && document.contains(lastFocus)) lastFocus.focus();
}

// ---------- Button actions ----------
function onDownload() {
  if (!current || !current.objectUrl) return;
  const a = el("a");
  a.href = current.objectUrl;
  a.download = fileName(current.wrap);
  document.body.append(a);
  a.click();
  a.remove();
  say("Image saved. Post it to your story!");
}

async function onShare() {
  if (!current) return;
  const url = shareUrl(current.wrap);
  const text = shareText(current.wrap);
  try {
    // Best case: share the picture itself (phones). Some apps drop `url` when
    // files are attached, so the link is also inside the text.
    if (current.file && navigator.canShare && navigator.canShare({ files: [current.file] })) {
      await navigator.share({ files: [current.file], title: "Semester Wrapped", text: `${text} ${url}` });
    } else if (navigator.share) {
      await navigator.share({ title: "Semester Wrapped", text, url });
    } else {
      await onCopy();
      return;
    }
    say("Shared!");
  } catch (err) {
    if (err && err.name === "AbortError") return; // user closed the share menu: not an error
    console.warn("[share] share failed", err);
    say("Sharing didn't work here. Try Download image or Copy link.");
  }
}

async function onCopy() {
  if (!current) return;
  const url = shareUrl(current.wrap);
  let ok = false;
  try {
    await navigator.clipboard.writeText(url);
    ok = true;
  } catch {
    // Older browsers / non-secure pages: the old textarea trick
    const ta = el("textarea");
    ta.value = url;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;opacity:0";
    ui.sheet.append(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
  }
  if (ok) {
    ui.copy.textContent = "Copied!";
    setTimeout(() => { if (ui) ui.copy.textContent = "Copy link"; }, 1800);
    say("Link copied.");
  } else {
    say("Couldn't copy. Here's your link: " + url);
  }
  ui.copy.focus();
}
