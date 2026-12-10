/* =====================================================================
   SEMESTER WRAPPED - background.js  (v3 "Playground")
   A colourful, playful background on canvas#bg, BEHIND the content
   (theme.css: canvas z-index 0, #app z-index 1). Four layers:

     1. Gradient wash  - two big soft colour fields that slowly turn
     2. Shapes         - rings, triangles, plus signs, squiggles, sparkles, pills
                         that float and spin; they dodge your finger
     3. Bubbles        - rise from the bottom; touch one and it pops,
                         tap anywhere and a handful of new bubbles bursts out
     4. Waves          - three layered waves at the bottom (and a thin one at the top)
                         that bulge up where your finger is
     5. Two worlds     - UNDER THE SEA (fish that swim by and dart away from your
                         finger) or UP IN THE SKY (puffy clouds that drift and change
                         shape). Each palette belongs to one world, so swiping to the
                         next slide glides from sea to sky and back.

   Colours come from the current palette (js/palettes.js) and crossfade
   when the palette changes, so every slide gets its own look.

   Usage (unchanged from v2, so main.js and story.js need no changes):
     const bg = startBackground(canvas, phoneEl, (y) => "lime" | "coral" | ... | null);
     bg.remove();   // stop using this palette source (falls back to the previous one)
     bg.redraw();   // ask for a fresh frame (only needed with reduced motion)
     bg.stop();     // switch the whole background off
     setPaletteNow("mint"); // jump straight to a palette, no fade

   Cheap enough for old phones: at most 30 frames per second, a capped pixel
   ratio, ~40 small things to draw, and nothing at all while the tab is hidden.
   With "reduce motion" switched on it draws one still frame per palette change
   and ignores the finger.
   ===================================================================== */

import { PALETTES } from "./palettes.js";

const FRAME_MS = 1000 / 30; // 30 fps cap
const FADE_MS = 700;        // palette crossfade, same as --t-palette in theme.css
const MAX_DPR = 1.5;        // sharper than 1x, cheaper than 3x
const TAU = Math.PI * 2;

const running = new WeakMap(); // canvas -> its background, so each canvas only ever has one loop
const all = new Set();         // every live background, for setPaletteNow()

/** Start (or reuse) the background on a canvas and add a palette source. */
export function startBackground(canvas, phoneEl, getPaletteAt) {
  const noop = { stop() {}, remove() {}, redraw() {} };
  if (!canvas || !phoneEl || !canvas.getContext) return noop;
  let bg = running.get(canvas);
  if (!bg) {
    bg = createBackground(canvas, phoneEl);
    if (!bg) return noop; // no 2D canvas support: the plain --bg colour is shown instead
    running.set(canvas, bg);
    all.add(bg);
  }
  if (typeof getPaletteAt === "function") bg.addSource(getPaletteAt);
  bg.redraw();
  return {
    stop: () => { bg.stop(); running.delete(canvas); all.delete(bg); },
    remove: () => { bg.removeSource(getPaletteAt); bg.redraw(); },
    redraw: () => bg.redraw(),
  };
}

/** Jump every running background straight to a palette (no fade). The name also
 *  becomes the fallback used when no source has an answer. */
export function setPaletteNow(name) {
  if (!PALETTES[name]) return;
  for (const bg of all) bg.setNow(name);
}

/* ---------- Colour helpers ---------- */
function rgb(hex) { // "#CFF56A" -> [207, 245, 106]
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
// Per palette: its 4 blob colours plus the accent, as [r, g, b]
const COLORS = {};
for (const [name, p] of Object.entries(PALETTES)) COLORS[name] = [...p.blobs, p.accent].map(rgb);
const mix = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => t * t * (3 - 2 * t);
const mixColor = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

// A tiny seeded random generator, so the layout is the same on every visit
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- The layers' settings ---------- */
const SHAPE_KINDS = ["ring", "triangle", "plus", "squiggle", "sparkle", "pill", "ring", "dots"];

// Two "worlds" that take turns as you swipe: UNDER THE SEA (fish swim by) and UP IN THE SKY
// (clouds drift by). Neighbouring slides have different palettes, so the world keeps changing.
const WORLD = { lime: "sky", coral: "sky", gold: "sky", lavender: "sea", mint: "sea", sky: "sea" };
// Colour index: 0–3 = palette blobs, 4 = accent. Blob 3 is often near-white, so it's used sparingly.
const WAVES = [ // bottom waves, back to front
  // kept low and see-through so buttons and small text at the bottom stay readable
  { base: 0.915, amp: 10, len: 0.95, speed: 0.35, c: 2, a: 0.30, ph: 0.0 },
  { base: 0.945, amp: 8, len: 0.70, speed: -0.5, c: 1, a: 0.34, ph: 2.1 },
  { base: 0.972, amp: 6, len: 0.55, speed: 0.65, c: 0, a: 0.40, ph: 4.0 },
];

function createBackground(canvas, phone) {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return null;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let sources = [];      // palette getters, newest first
  let fallback = null;   // set by setPaletteNow
  let width = 0, height = 0, dpr = 1;
  let frame = 0, last = 0, stopped = false;
  const startTime = performance.now();
  let prevSeconds = 0;

  // Finger / mouse, in phone pixels. "power" fades in when it moves and out when it leaves.
  const pointer = { x: -999, y: -999, power: 0, target: 0 };

  // ---- Palette crossfade (one band for the whole phone) ----
  const band = { name: null, from: null, to: null, start: 0 };
  function colorsNow(now) {
    if (!band.to) return COLORS.lime;
    const t = Math.min(1, (now - band.start) / FADE_MS);
    if (t >= 1 || !band.from) return band.to;
    const k = easeInOut(t);
    return band.to.map((c, i) => c.map((v, j) => mix(band.from[i][j], v, k)));
  }
  function setBand(name, now, instant) {
    if (band.name === name) return false;
    band.from = instant || !band.to ? null : colorsNow(now);
    band.to = COLORS[name];
    band.name = name;
    band.start = now;
    return true;
  }
  function paletteAt(y) {
    for (const source of sources) {
      try {
        const name = source(y);
        if (PALETTES[name]) return name;
      } catch { /* a broken source must not break the background */ }
    }
    if (fallback) return fallback;
    return PALETTES[phone.dataset.palette] ? phone.dataset.palette : "lime";
  }
  function update(now, instant) {
    if (!height) return false;
    return setBand(paletteAt(height * 0.5), now, instant);
  }

  // ---- Shapes: placed once (seeded), mostly near the edges so text stays easy to read ----
  const rand = seeded(20261210);
  const shapes = SHAPE_KINDS.concat(SHAPE_KINDS.slice(0, 3)).map((kind, i) => {
    const left = i % 2 === 0;
    return {
      kind,
      // hug the left and right edges (the text lives in the middle), spread from top to above the waves
      // (slides keep 34px of padding, so shapes stay in the outer ~20px and never touch text)
      fx: left ? 0.015 + rand() * 0.025 : 0.96 + rand() * 0.025,
      fy: 0.07 + (i / 11) * 0.78 + rand() * 0.04,
      size: 8 + rand() * 7,
      c: i % 5 === 3 ? 4 : i % 3,
      spin: (rand() - 0.5) * 0.6,       // turns per ~10 s
      drift: 3 + rand() * 4,            // px of floating
      period: 7 + rand() * 9,           // s
      ph: rand() * TAU,
      ox: 0, oy: 0,                     // push from the finger (springs back)
    };
  });

  // ---- The world: 1 = under the sea, 0 = up in the sky. It glides between the two. ----
  let sea = 0;
  const seaTarget = () => (WORLD[band.name] === "sea" ? 1 : 0);

  // Fish: swim across, bob up and down, and dart away from your finger
  const fish = Array.from({ length: 5 }, (_, i) => ({
    fy: 0.2 + i * 0.14 + rand() * 0.05,
    x: rand(),               // fraction of width (converted on first use)
    speed: 16 + rand() * 22, // px per second
    dir: i % 2 ? -1 : 1,
    size: 13 + rand() * 9,
    c: [0, 1, 2, 4, 0][i],
    ph: rand() * TAU,
    boost: 0,
    px: null,
  }));
  // Clouds: puffy groups of circles that drift sideways and slowly change shape
  const clouds = Array.from({ length: 4 }, (_, i) => ({
    fy: 0.07 + i * 0.1 + rand() * 0.04,
    x: rand(),
    speed: 5 + rand() * 8,
    scale: 26 + rand() * 22,
    ph: rand() * TAU,
    px: null,
    puffs: [[0, 0, 1], [0.9, 0.15, 0.75], [-0.85, 0.2, 0.7], [0.35, -0.45, 0.8], [-0.35, -0.35, 0.65]],
  }));

  // ---- Bubbles ----
  const bubbles = [];
  const pops = []; // little rings that grow and fade when a bubble pops
  function newBubble(x, y, burst) {
    return {
      x: x ?? rand() * width,
      y: y ?? height + 10 + rand() * height * 0.4,
      r: burst ? 4 + rand() * 7 : 5 + rand() * 11,
      vy: burst ? -(50 + rand() * 60) : -(12 + rand() * 20),
      vx: burst ? (rand() - 0.5) * 90 : 0,
      sway: 6 + rand() * 12,
      period: 3 + rand() * 4,
      ph: rand() * TAU,
      c: Math.floor(rand() * 5),
      burst: !!burst,
    };
  }
  function fillBubbles() {
    bubbles.length = 0;
    const count = Math.round(Math.min(22, Math.max(10, (width * height) / 16000)));
    for (let i = 0; i < count; i++) {
      const b = newBubble();
      b.y = rand() * height; // start spread over the whole phone, not all at the bottom
      bubbles.push(b);
    }
  }

  function resize() {
    width = phone.clientWidth;
    height = phone.clientHeight;
    dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (!bubbles.length || bubbles.length < 5) fillBubbles();
    if (still()) drawStill(true);
  }

  /* ---------- Drawing ---------- */
  function wash(colors, s) {
    // Two big diagonal colour fields that slowly turn around the middle of the phone
    const angle = s * 0.05;
    const cx = width / 2, cy = height / 2, R = Math.hypot(width, height) / 2;
    const dx = Math.cos(angle) * R, dy = Math.sin(angle) * R;
    let g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    g.addColorStop(0, rgba(colors[0], 0.34));
    g.addColorStop(0.5, rgba(colors[1], 0.06));
    g.addColorStop(1, rgba(colors[2], 0.30));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    // A soft spotlight that wanders around the top
    const sx = width * (0.5 + 0.35 * Math.sin(s * 0.13)), sy = height * (0.12 + 0.06 * Math.cos(s * 0.17));
    g = ctx.createRadialGradient(sx, sy, 0, sx, sy, width * 0.75);
    g.addColorStop(0, rgba(colors[4], 0.30));
    g.addColorStop(1, rgba(colors[4], 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  function drawShape(sh, colors, s) {
    const x = sh.fx * width + Math.sin(s / sh.period * TAU + sh.ph) * sh.drift + sh.ox;
    const y = sh.fy * height + Math.cos(s / (sh.period * 1.3) * TAU + sh.ph) * sh.drift + sh.oy;
    const z = sh.size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sh.ph + s * sh.spin * TAU / 10);
    ctx.strokeStyle = rgba(colors[sh.c], 0.7);
    ctx.fillStyle = rgba(colors[sh.c], 0.7);
    ctx.lineWidth = Math.max(2.5, z * 0.2);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    switch (sh.kind) {
      case "ring": ctx.arc(0, 0, z * 0.6, 0, TAU); ctx.stroke(); break;
      case "triangle":
        for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * TAU / 3; ctx.lineTo(Math.cos(a) * z * 0.7, Math.sin(a) * z * 0.7); }
        ctx.closePath(); ctx.stroke(); break;
      case "plus": ctx.moveTo(-z * 0.55, 0); ctx.lineTo(z * 0.55, 0); ctx.moveTo(0, -z * 0.55); ctx.lineTo(0, z * 0.55); ctx.stroke(); break;
      case "squiggle":
        ctx.moveTo(-z, 0);
        for (let k = 1; k <= 4; k++) ctx.quadraticCurveTo(-z + (k - 0.5) * z / 2, (k % 2 ? -1 : 1) * z * 0.45, -z + k * z / 2, 0);
        ctx.stroke(); break;
      case "sparkle": { // a 4-point star
        const o = z * 0.75, i = z * 0.2;
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k % 2 ? i : o; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        ctx.closePath(); ctx.fill(); break;
      }
      case "pill": ctx.moveTo(-z * 0.6, 0); ctx.lineTo(z * 0.6, 0); ctx.lineWidth = z * 0.45; ctx.stroke(); break;
      case "dots":
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { ctx.moveTo(a * z * 0.4 + 2.2, b * z * 0.4); ctx.arc(a * z * 0.4, b * z * 0.4, 2.2, 0, TAU); }
        ctx.fill(); break;
    }
    ctx.restore();
  }

  // Things that float across the text (bubbles, fish) get fainter in the middle of the
  // phone, where the words are, and stay bright near the edges: fun, but always readable.
  function calm(x) {
    const edge = Math.min(x, width - x) / Math.max(1, width); // 0 at the edge, 0.5 in the middle
    return edge < 0.06 ? 1 : edge > 0.16 ? 0.4 : 1 - ((edge - 0.06) / 0.1) * 0.6;
  }

  function drawBubble(b, colors) {
    const c = colors[b.c];
    ctx.save();
    ctx.globalAlpha = b.burst ? 1 : calm(b.x);
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, TAU);
    ctx.fillStyle = rgba(c, 0.16);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(c, 0.6);
    ctx.stroke();
    // the shiny highlight that makes it look like a bubble
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.62, Math.PI * 1.1, Math.PI * 1.45);
    ctx.strokeStyle = "rgba(255,255,255,.7)";
    ctx.lineWidth = Math.max(1.2, b.r * 0.16);
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  }

  function drawFish(f, colors, s, alpha) {
    if (f.px == null) f.px = f.x * width;
    const z = f.size;
    const y = f.fy * height + Math.sin(s * 1.6 + f.ph) * 6;
    const wag = Math.sin(s * (8 + f.boost * 10) + f.ph) * 0.35; // tail wags faster when it's in a hurry
    const c = colors[f.c];
    ctx.save();
    ctx.translate(f.px, y);
    ctx.scale(f.dir, 1); // face the way it swims
    ctx.globalAlpha = alpha * calm(f.px);
    // tail
    ctx.beginPath();
    ctx.moveTo(-z * 0.75, 0);
    ctx.lineTo(-z * 1.25, -z * 0.42 + wag * z * 0.3);
    ctx.lineTo(-z * 1.25, z * 0.42 + wag * z * 0.3);
    ctx.closePath();
    ctx.fillStyle = rgba(c, 0.85);
    ctx.fill();
    // body with a light belly
    const g = ctx.createLinearGradient(0, -z * 0.5, 0, z * 0.5);
    g.addColorStop(0, rgba(c, 0.95));
    g.addColorStop(1, rgba([255, 255, 255], 0.75));
    ctx.beginPath();
    ctx.ellipse(0, 0, z * 0.85, z * 0.5, 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    // top fin
    ctx.beginPath();
    ctx.moveTo(-z * 0.25, -z * 0.42);
    ctx.quadraticCurveTo(0, -z * 0.85, z * 0.25, -z * 0.45);
    ctx.fillStyle = rgba(c, 0.85);
    ctx.fill();
    // eye
    ctx.beginPath(); ctx.arc(z * 0.45, -z * 0.1, z * 0.14, 0, TAU); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.beginPath(); ctx.arc(z * 0.49, -z * 0.1, z * 0.07, 0, TAU); ctx.fillStyle = "#0F1112"; ctx.fill();
    ctx.restore();
  }

  function drawCloud(cl, colors, s, alpha) {
    if (cl.px == null) cl.px = cl.x * width;
    const y = cl.fy * height + Math.sin(s * 0.3 + cl.ph) * 4;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = rgba(mixColor(colors[3], [255, 255, 255], 0.6), 0.22);
    ctx.beginPath();
    for (const [dx, dy, r] of cl.puffs) {
      // each puff slowly grows and shrinks a little, so the cloud changes shape
      const rr = cl.scale * r * 0.55 * (1 + 0.12 * Math.sin(s * 0.5 + cl.ph + dx * 3));
      ctx.moveTo(cl.px + dx * cl.scale * 0.7 + rr, y + dy * cl.scale * 0.5);
      ctx.arc(cl.px + dx * cl.scale * 0.7, y + dy * cl.scale * 0.5, rr, 0, TAU);
    }
    ctx.fill();
    ctx.restore();
  }

  // Height of a wave at x (with a bulge where the finger is)
  function waveY(w, x, s) {
    const base = w.base * height;
    let y = base
      + Math.sin((x / (w.len * width)) * TAU + s * w.speed * TAU / 4 + w.ph) * w.amp
      + Math.sin((x / (w.len * width * 0.45)) * TAU - s * w.speed * 0.7 + w.ph) * w.amp * 0.35;
    if (pointer.power > 0.01) {
      const d = (x - pointer.x) / 70;
      const near = Math.max(0, 1 - Math.abs(pointer.y - base) / (height * 0.35)); // stronger when the finger is close
      y -= Math.exp(-d * d) * 26 * pointer.power * near;
    }
    return y;
  }
  function drawWave(w, colors, s) {
    const c = colors[w.c];
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width + 8; x += 8) ctx.lineTo(x, waveY(w, x, s));
    ctx.lineTo(width, height);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, w.base * height - w.amp, 0, height);
    g.addColorStop(0, rgba(c, w.a));
    g.addColorStop(1, rgba(c, Math.min(1, w.a + 0.15)));
    ctx.fillStyle = g;
    ctx.fill();
  }
  function drawTopWave(colors, s) { // a thin, quiet wave along the top edge
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= width + 8; x += 8) {
      ctx.lineTo(x, height * 0.035 + Math.sin(x / width * TAU * 1.2 + s * 0.4) * 7 + Math.sin(x / width * TAU * 2.7 - s * 0.3) * 3);
    }
    ctx.lineTo(width, 0);
    ctx.closePath();
    ctx.fillStyle = rgba(colors[1], 0.35);
    ctx.fill();
  }

  /* ---------- Moving things ---------- */
  function step(dt, s) {
    // the finger's influence eases in and out
    pointer.power += (pointer.target - pointer.power) * Math.min(1, dt * 6);
    // glide between the sky and the sea (about one second)
    sea += (seaTarget() - sea) * Math.min(1, dt * 2.5);

    for (const f of fish) {
      if (f.px == null) f.px = f.x * width;
      const fy = f.fy * height;
      // scared by the finger: turn away and swim fast for a moment
      if (pointer.power > 0.5 && Math.hypot(f.px - pointer.x, fy - pointer.y) < 80) {
        f.dir = f.px < pointer.x ? -1 : 1;
        f.boost = 1;
      }
      f.boost = Math.max(0, f.boost - dt * 0.8);
      f.px += f.dir * f.speed * (1 + f.boost * 4) * dt;
      // swim off one side, come back on the other
      if (f.px > width + 40) f.px = -40;
      if (f.px < -40) f.px = width + 40;
    }
    for (const cl of clouds) {
      if (cl.px == null) cl.px = cl.x * width;
      cl.px += cl.speed * dt;
      if (cl.px - cl.scale * 1.4 > width) cl.px = -cl.scale * 1.4;
    }

    for (const sh of shapes) {
      // shapes slide away from the finger and spring back home
      let tx = 0, ty = 0;
      if (pointer.power > 0.01) {
        const hx = sh.fx * width, hy = sh.fy * height;
        const dx = hx - pointer.x, dy = hy - pointer.y, d = Math.hypot(dx, dy);
        if (d < 110 && d > 0.1) { const push = (1 - d / 110) * 40 * pointer.power; tx = dx / d * push; ty = dy / d * push; }
      }
      sh.ox += (tx - sh.ox) * Math.min(1, dt * 5);
      sh.oy += (ty - sh.oy) * Math.min(1, dt * 5);
    }

    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.y += b.vy * dt;
      b.x += b.vx * dt + Math.cos(s / b.period * TAU + b.ph) * b.sway * dt;
      if (b.burst) { b.vx *= 1 - Math.min(1, dt * 1.5); b.vy = Math.min(-15, b.vy * (1 - Math.min(1, dt * 0.8))); }
      // touch a bubble and it pops
      if (pointer.power > 0.5 && Math.hypot(b.x - pointer.x, b.y - pointer.y) < b.r + 14) {
        pops.push({ x: b.x, y: b.y, r: b.r, c: b.c, t: 0 });
        bubbles[i] = newBubble();
        continue;
      }
      if (b.y < -b.r - 10) {
        if (b.burst) bubbles.splice(i, 1); else bubbles[i] = newBubble();
      }
    }
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 0.35) pops.splice(i, 1); }
  }

  function paint(now, s) {
    const colors = colorsNow(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    wash(colors, s);
    if (sea < 0.99) for (const cl of clouds) drawCloud(cl, colors, s, 1 - sea);
    drawTopWave(colors, s);
    if (sea > 0.01) for (const f of fish) drawFish(f, colors, s, 0.5 * sea); // soft, so text on top stays easy to read
    for (const sh of shapes) drawShape(sh, colors, s);
    for (const b of bubbles) drawBubble(b, colors);
    for (const p of pops) { // pop: a ring that grows and fades, plus 6 tiny drops
      const k = p.t / 0.35, c = colors[p.c];
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + k), 0, TAU);
      ctx.strokeStyle = rgba(c, 0.8 * (1 - k)); ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = rgba(c, 0.9 * (1 - k));
      for (let j = 0; j < 6; j++) {
        const a = j * TAU / 6, d = p.r * (1.2 + k * 1.4);
        ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1.8, 0, TAU); ctx.fill();
      }
    }
    for (const w of WAVES) drawWave(w, colors, s);
  }

  /* ---------- Animated mode ---------- */
  function loop(now) {
    frame = 0;
    if (stopped || still() || document.hidden) return;
    frame = requestAnimationFrame(loop);
    if (now - last < FRAME_MS - 1) return; // 30 fps cap
    last = now;
    if (!height) return; // phone not laid out yet: try again next frame
    const s = (now - startTime) / 1000;
    const dt = Math.min(0.1, Math.max(0, s - prevSeconds)); // no big jumps after a pause
    prevSeconds = s;
    update(now, false);
    step(dt, s);
    paint(now, s);
  }
  function play() {
    if (!frame && !stopped && !still() && !document.hidden) {
      prevSeconds = (performance.now() - startTime) / 1000;
      frame = requestAnimationFrame(loop);
    }
  }

  /* ---------- Reduced motion: one still frame, only when the palette changes ---------- */
  function still() { return motion.matches; }
  function drawStill(force) {
    if (stopped || !height) return;
    const now = performance.now();
    if (update(now, true) || force) { sea = seaTarget(); paint(now, 0); }
  }

  /* ---------- Finger / mouse (listening on the phone; the canvas itself ignores clicks) ---------- */
  function where(e) {
    const r = phone.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
  }
  const onMove = (e) => { if (still()) return; where(e); pointer.target = 1; };
  const onLeave = () => { pointer.target = 0; };
  const onDown = (e) => {
    if (still()) return;
    where(e);
    pointer.target = 1;
    // a tap blows out a little burst of new bubbles (a few at most, so it never gets heavy)
    const extra = bubbles.filter((b) => b.burst).length;
    for (let i = 0; i < Math.min(6, 18 - extra); i++) bubbles.push(newBubble(pointer.x, pointer.y, true));
  };
  const onUp = (e) => { if (e.pointerType !== "mouse") pointer.target = 0; }; // on phones the "finger" lifts
  phone.addEventListener("pointermove", onMove, { passive: true });
  phone.addEventListener("pointerdown", onDown, { passive: true });
  phone.addEventListener("pointerup", onUp, { passive: true });
  phone.addEventListener("pointercancel", onLeave, { passive: true });
  phone.addEventListener("pointerleave", onLeave, { passive: true });

  // Wake-up calls for the still mode: scrolling the story, or someone changing
  // the phone's data-palette. Scroll events don't bubble, so listen in "capture".
  const onScroll = () => { if (still()) drawStill(false); };
  phone.addEventListener("scroll", onScroll, { passive: true, capture: true });
  const paletteWatcher = new MutationObserver(() => { if (still()) drawStill(false); });
  paletteWatcher.observe(phone, { attributes: true, attributeFilter: ["data-palette"] });

  const onVisibility = () => { if (!document.hidden) play(); };
  document.addEventListener("visibilitychange", onVisibility);

  const onMotionChange = () => { if (still()) { cancelAnimationFrame(frame); frame = 0; drawStill(true); } else play(); };
  motion.addEventListener?.("change", onMotionChange);

  const sizeWatcher = new ResizeObserver(resize);
  sizeWatcher.observe(phone);
  canvas.hidden = false;
  resize();
  play();

  return {
    addSource(fn) { sources = [fn, ...sources.filter((s) => s !== fn)]; },
    removeSource(fn) { sources = sources.filter((s) => s !== fn); },
    redraw() { if (still()) drawStill(false); else play(); },
    setNow(name) {
      fallback = name;
      setBand(name, performance.now(), true);
      sea = seaTarget();
      if (still()) paint(performance.now(), 0);
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      sizeWatcher.disconnect();
      paletteWatcher.disconnect();
      phone.removeEventListener("pointermove", onMove);
      phone.removeEventListener("pointerdown", onDown);
      phone.removeEventListener("pointerup", onUp);
      phone.removeEventListener("pointercancel", onLeave);
      phone.removeEventListener("pointerleave", onLeave);
      phone.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener?.("change", onMotionChange);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
