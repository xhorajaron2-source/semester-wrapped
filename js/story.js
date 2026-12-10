/* =====================================================================
   SEMESTER WRAPPED - story.js  (v3, Agent 3; look from v2 "Aurora")
   Turns one WrapResult (CHANGES-v3 §4) into the Wrapped story (DESIGN §5):

    1 Cover            2 Hours in class    3 Quiz             4 Your top courses
    5 Course cards     6 Personality card  7 You vs You       8 Awards
    9 Roast + song    10 Prediction       11 Receipt + share

   No comparisons with other students anywhere: slide 7 compares you with yourself.

   Usage:  const story = playStory(container, wrapResult, { onShare, onRestart });
           story.goTo(0); story.paletteAt(y); story.destroy();

   Every slide has its own colour palette (data-palette="lime" etc., see
   css/theme.css). The phone (#phone) always carries the palette of the slide
   you're on, so its background and the aurora glow (js/background.js) follow.

   SAFETY: every piece of text from the API goes into the page with
   textContent (through the h() helper below), never innerHTML, so a sneaky
   course name like "<img onerror=...>" just shows up as plain text.

   Sections of this file:
     1. Helpers          5. Moving between slides (dots, keyboard, count-ups)
     2. Cleaning data    6. The slides themselves
     3. Cover tiles      7. Feedback (confetti)
     4. playStory
   ===================================================================== */

import { sound, songSeconds } from "./sound.js";
import { startBackground } from "./background.js";
import { PALETTES, ORDER, applyPalette } from "./palettes.js";

// Field emoji come from the shared core (CHANGES-v3 §1/§5). If it can't be loaded, the same
// list is used from here, so the story never breaks because of it.
const FIELD_EMOJI = {
  "Mathematics": "📐", "Computer Science": "💻", "Engineering": "⚙️", "Physics": "🔭", "Chemistry": "🧪",
  "Biology": "🧬", "Medicine & Health": "🩺", "Psychology": "🧠", "Philosophy": "🏛️", "History": "📜",
  "Literature & Languages": "📚", "Law": "⚖️", "Business & Economics": "📈", "Social Sciences": "🌍",
  "Education": "🍎", "Arts & Design": "🎨", "Music": "🎵", "Sports": "⚽", "Other": "✨",
};
let fieldEmoji = (name) => FIELD_EMOJI[name] || "✨";
const core = await import("../shared/wrap-core.mjs").catch(() => null);
if (typeof core?.fieldEmoji === "function") {
  fieldEmoji = (name) => { try { return core.fieldEmoji(name) || "✨"; } catch { return "✨"; } };
}

const SECRET = ["That's every course.", "Good luck next semester ✨"]; // the little note under the course cards
const ROLL_SECONDS = 1.6;   // how long the drumroll lasts before the persona card flips
const MAX_TILT = 8;         // degrees the persona card leans towards your finger / phone tilt

/* ---------- 1. Helpers ---------- */

// Builds an element. Strings become text nodes (safe), never HTML.
//   h("p", { class: "t-body" }, "Hello ", h("b", {}, name))
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key === "vars") Object.entries(value).forEach(([name, v]) => el.style.setProperty(name, v)); // CSS variables
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child)); // append(string) = a text node
  }
  return el;
}

// 1340 -> "1,340", 97.81 -> "97.8"
const fmt = (value, decimals = Number.isInteger(value) ? 0 : 1) =>
  typeof value === "number"
    ? value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : String(value);
const shuffle = (list) => list.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map((pair) => pair[1]);
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;

// A number that counts up from 0 when its slide appears (the value lives on the element, not in a global)
const counter = (value, decimals) =>
  h("span", { class: "count-up", dataset: { count: value, decimals: decimals ?? (Number.isInteger(value) ? 0 : 1) } }, "0");

/* ---------- 2. Cleaning data ---------- */
// The API is ours, but AI text and user edits can still be odd: missing fields, huge strings,
// numbers as strings. Everything is checked here once, so the slides can trust it.

// Text: trimmed, single-spaced, cut to a maximum length (counting emoji as one character)
function text(value, max = 200) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const clean = String(value).replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const chars = Array.from(clean);
  return chars.length > max ? chars.slice(0, max - 1).join("").trimEnd() + "…" : clean;
}
function num(value, min = -Infinity, max = Infinity) {
  if (value == null || value === "") return null;
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}
const round1 = (n) => Math.round(n * 10) / 10;

function normalize(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const s = r.stats && typeof r.stats === "object" ? r.stats : {};

  const courses = (Array.isArray(r.courses) ? r.courses : [])
    .map((c) => {
      const field = text(c?.field, 32);
      return {
        name: text(c?.name, 60),
        grade: num(c?.grade, 0, 100),
        hours: num(c?.hours, 0, 2000),
        field,
        emoji: text(c?.emoji, 8) || (field ? fieldEmoji(field) : null),
        blurb: text(c?.blurb, 200),
      };
    })
    .filter((c) => c.name && c.grade != null)
    .slice(0, 15);
  const ranked = [...courses].sort((a, b) => b.grade - a.grade); // best grade first

  const average = num(s.average, 0, 100) ??
    (courses.length ? round1(courses.reduce((t, c) => t + c.grade, 0) / courses.length) : null);
  const hours = num(s.hours, 0, 20000);
  const topName = text(s.top?.name, 60);
  const top = topName && num(s.top?.grade, 0, 100) != null
    ? { name: topName, grade: num(s.top.grade, 0, 100) }
    : ranked[0] || null;

  // Personality: ONE simple word ("Nerd", "Comeback Kid"), its emoji, a kind line, maybe a badge
  const p = r.persona && typeof r.persona === "object" ? r.persona : {};
  const word = text(p.word, 24) || text(p.title, 40)?.replace(/^the\s+/i, "") || "Dreamer";
  const b = p.badge && typeof p.badge === "object" ? p.badge : null;
  const persona = {
    word,
    title: text(p.title, 40) || `The ${word}`,
    emoji: text(p.emoji, 8) || "✨",
    line: text(p.line, 200) || "You showed up, figured it out, and made this semester yours.",
    badge: b && text(b.word, 24) ? { word: text(b.word, 24), emoji: text(b.emoji, 8) || "✨" } : null,
  };

  const awards = (Array.isArray(r.awards) ? r.awards : [])
    .map((a) => ({ title: text(a?.title, 70), course: text(a?.course, 60), line: text(a?.line, 140), emoji: text(a?.emoji, 8) || "🏆" }))
    .filter((a) => a.title)
    .slice(0, 3);

  const mood = r.mood && typeof r.mood === "object" ? r.mood : {};
  return {
    id: (text(r.id, 40) || "").replace(/[^\w-]/g, ""),
    year: text(r.year, 8) || String(new Date().getFullYear()),
    term: text(r.term, 40), // same limit as the server (wrap-core LIMITS.term); the cover shrinks long ones to fit
    average,
    hours: hours > 0 ? Math.round(hours) : null,
    hoursEstimated: s.hoursEstimated === true,
    attendance: num(s.attendance, 0, 100) != null ? round1(num(s.attendance, 0, 100)) : null,
    courseCount: num(s.courseCount, 0) || courses.length,
    top,
    courses,
    ranked,
    persona,
    self: selfData(r.self, ranked, average),
    awards,
    roast: text(r.roast, 220),
    funFacts: (Array.isArray(r.funFacts) ? r.funFacts : []).map((f) => text(f, 160)).filter(Boolean).slice(0, 3),
    prediction: text(r.prediction, 220) || "Next semester: same brilliance, slightly more sleep. Probably.",
    songTitle: text(mood.song, 70),
    // Only a plain #rrggbb colour is used (it goes into CSS, so nothing else is allowed through)
    moodColor: /^#[0-9a-f]{6}$/i.test(mood.color || "") ? mood.color : null,
  };
}

// "You vs You" (CHANGES-v3 §3): taken from wrapResult.self; anything missing is worked out
// from your own courses, so the slide still works with older or partial results.
function selfData(raw, ranked, average) {
  const s = raw && typeof raw === "object" ? raw : {};
  if (ranked.length < 2) return null;
  const spread = ranked[0].grade - ranked[ranked.length - 1].grade;
  const counts = new Map();
  ranked.forEach((c) => { if (c.field) counts.set(c.field, (counts.get(c.field) || 0) + 1); });
  const [topFieldLocal, topCountLocal] = [...counts].sort((a, b) => b[1] - a[1])[0] || [null, 0];
  const fieldCounts = Array.isArray(s.fieldCounts)
    ? s.fieldCounts.map((f) => ({ field: text(f?.field, 32), count: num(f?.count, 0) })).filter((f) => f.field && f.count)
    : [];
  const topField = text(s.topField, 32) || topFieldLocal;
  return {
    gap: round1(num(s.gap, 0, 100) ?? spread),
    aboveAverage: Math.round(num(s.aboveAverage, 0, 15) ?? ranked.filter((c) => average != null && c.grade > average).length),
    consistency: ["steady", "balanced", "spiky"].includes(s.consistency) ? s.consistency
      : spread <= 8 ? "steady" : spread <= 18 ? "balanced" : "spiky",
    fieldsCount: Math.round(num(s.fieldsCount, 0, 20) ?? counts.size),
    topField,
    topFieldCount: fieldCounts.find((f) => f.field === topField)?.count ?? (topField === topFieldLocal ? topCountLocal : null),
  };
}

/* ---------- 3. Colours ---------- */
// Plain #hex check and fallback colours (used by the confetti on the last slide).

const HEX = /^#[0-9a-f]{3,8}$/i;
const FALLBACK_BLOBS = ["#7B61FF", "#3FE0C5", "#FFD45C", "#FF5E7E"];


/* ---------- 4. playStory ---------- */

let active = null; // the story on screen right now (a new playStory replaces it)

// Preferred palette per slide (DESIGN §5). Skipped slides can make two neighbours equal;
// that's fixed in playStory so neighbouring slides always differ.
const PREFERRED = {
  cover: "lime", hours: "lavender", quiz: "coral", top: "mint", deck: "gold", persona: "lavender",
  self: "sky", awards: "coral", roast: "lime", prediction: "mint", receipt: "gold",
};

export function playStory(container, wrapResult, { onShare, onRestart } = {}) {
  if (active) active.destroy();
  const data = normalize(wrapResult);
  const timers = new Set();
  const cleanups = [];  // things slides started that must stop when the story goes away
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  const buzz = (pattern) => {
    // Small vibrations on phones that support them; phones only allow them after the first touch
    const touchedYet = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    if (navigator.vibrate && touchedYet) { try { navigator.vibrate(pattern); } catch { /* ignore */ } }
  };

  // Everything the slides need to talk to the story (moving on, sounds, live announcements)
  const ctx = {
    data, later, buzz, onShare, onRestart,
    goNext: () => goTo(current + 1),
    say: (msg) => (live.textContent = msg),
    onCleanup: (fn) => cleanups.push(fn),
  };

  // The scrolling box that holds all slides, plus a hidden line that screen readers read aloud
  const scroller = h("div", { class: "story", tabindex: "-1", "aria-label": `Your ${data.term || "semester"} Wrapped` });
  const live = h("p", { class: "sr-only", "aria-live": "polite" });
  container.replaceChildren(scroller, live);
  container.classList.add("story-root");

  // Build the slides that have something to show (a slide with no data is skipped, never empty)
  const slides = [
    ["cover", coverSlide], ["hours", hoursSlide], ["quiz", quizSlide], ["top", topSlide],
    ["deck", deckSlide], ["persona", personaSlide], ["self", selfSlide], ["awards", awardsSlide],
    ["roast", roastSlide], ["receipt", receiptSlide],
  ].map(([kind, make]) => {
    const slide = make(ctx);
    if (slide) slide.palette = PREFERRED[kind];
    return slide;
  }).filter(Boolean);

  // Neighbours must differ: if a skipped slide made two the same, take the first palette
  // in ORDER that matches neither the slide before nor the slide after.
  slides.forEach((slide, i) => {
    const before = slides[i - 1]?.palette;
    const after = slides[i + 1]?.palette;
    if (slide.palette === before) slide.palette = ORDER.find((name) => name !== before && name !== after) || slide.palette;
  });

  slides.forEach((slide) => {
    slide.el.classList.add("slide");
    applyPalette(slide.el, slide.palette);
    [...slide.el.children].forEach((child, k) => child.style.setProperty("--i", k)); // pieces rise in one after another
    scroller.append(slide.el);
  });

  /* ---------- 5. Moving between slides ---------- */
  let current = 0;
  let previous = -1; // the slide you were on before, to know which way you swiped
  const phone = document.getElementById("phone") || container.closest(".phone");
  if (phone) applyPalette(phone, slides[0].palette);

  // Side dots: the page's nav#dots if there is one, otherwise our own
  const pageDots = document.getElementById("dots");
  const dots = pageDots || container.appendChild(h("nav", { class: "dots", "aria-label": "Slides" }));
  dots.replaceChildren(...slides.map((slide, i) =>
    h("button", { type: "button", "aria-label": `Slide ${i + 1}: ${slide.label}`, dataset: { i } })));
  dots.hidden = false;
  const onDotClick = (e) => {
    const dot = e.target.closest("button[data-i]");
    if (dot) goTo(Number(dot.dataset.i));
  };
  dots.addEventListener("click", onDotClick);

  function goTo(index) {
    const target = slides[Math.max(0, Math.min(index, slides.length - 1))];
    // scrollTo on our own box (not scrollIntoView, which could also shift the page around it)
    scroller.scrollTo({ top: target.el.offsetTop, behavior: reduceMotion() ? "auto" : "smooth" });
  }

  // When a slide is mostly on screen: reveal it, update the dots and palette, start what happens on it
  const watcher = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const index = slides.findIndex((s) => s.el === entry.target);
      if (index < 0) return;
      current = index;
      if (previous !== -1 && current !== previous) {
        sound.play("page", current > previous ? 1 : -1); // a whoosh in the direction you swiped
        buzz(8);
      }
      previous = current;
      slides.forEach((s, i) => s.el.classList.toggle("active", i === current));
      [...dots.children].forEach((dot, i) => dot.setAttribute("aria-current", String(i === current)));
      if (phone) applyPalette(phone, slides[current].palette);
      background?.redraw();
      entry.target.querySelectorAll("[data-count]").forEach(countUp);
      live.textContent = `Slide ${current + 1} of ${slides.length}: ${slides[current].label}`;
      slides[current].enter?.();
    });
  }, { root: scroller, threshold: 0.6 });
  slides.forEach((s) => watcher.observe(s.el));

  // Keyboard: up/down move between slides, Home/End jump to the first/last,
  // left/right throw a course card (M for sound lives in sound.js)
  const onKey = (e) => {
    if (!scroller.isConnected || !scroller.clientHeight) return; // the story isn't on screen
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (document.querySelector('[aria-modal="true"], dialog[open], .ss-overlay:not([hidden])')) return; // share sheet open
    const step = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      goTo(current + step);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      goTo(e.key === "Home" ? 0 : slides.length - 1);
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && slides[current].onArrow) {
      e.preventDefault();
      slides[current].onArrow(e.key === "ArrowRight" ? 1 : -1);
    }
  };
  document.addEventListener("keydown", onKey);

  // Hide the side dots whenever the story itself is hidden (e.g. main.js shows another screen)
  const sizeWatcher = new ResizeObserver(() => { dots.hidden = !scroller.clientHeight; });
  sizeWatcher.observe(scroller);

  // Aurora background: tell it which palette is at a given height of the phone. Returns null
  // while the story is hidden, so the background falls back to main.js's source for other screens.
  function paletteAt(y) {
    const height = scroller.clientHeight;
    if (!scroller.isConnected || !height) return null;
    const index = Math.min(Math.floor((scroller.scrollTop + y) / height), slides.length - 1);
    return slides[Math.max(0, index)].palette;
  }
  const canvas = document.getElementById("bg");
  const background = canvas && phone ? startBackground(canvas, phone, paletteAt) : null;

  // Start at the top, and put keyboard focus in the story so the arrow keys work straight away
  scroller.scrollTop = 0;
  scroller.focus({ preventScroll: true });
  sound.attachButton?.(document.getElementById("sound")); // harmless if already attached

  const controller = {
    goTo,
    paletteAt,
    colorAt: paletteAt, // old name, kept so nothing that used v1 breaks
    get current() { return current; },
    get slideCount() { return slides.length; },
    destroy() {
      watcher.disconnect();
      sizeWatcher.disconnect();
      document.removeEventListener("keydown", onKey);
      dots.removeEventListener("click", onDotClick);
      timers.forEach(clearTimeout);
      cleanups.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
      background?.remove();
      if (pageDots) { pageDots.replaceChildren(); pageDots.hidden = true; }
      container.replaceChildren();
      if (active === controller) active = null;
    },
  };
  active = controller;
  return controller;
}

// Counts a number up from 0 to its value, ticking like a counter as it goes,
// then gives the giant number one soft glow pulse
function countUp(el) {
  const end = Number(el.dataset.count);
  const decimals = Number(el.dataset.decimals) || 0;
  if (!Number.isFinite(end)) return;
  cancelAnimationFrame(el._frame); // arriving again restarts the count
  const giant = el.closest(".s-giant");
  giant?.classList.remove("pulse");
  const start = performance.now();
  let clicks = 0;
  const tick = (now) => {
    const progress = reduceMotion() ? 1 : Math.min((now - start) / 1400, 1);
    const eased = 1 - (1 - progress) ** 3; // fast at first, then slows down
    el.textContent = fmt(end * eased, decimals);
    if (Math.floor(eased * 30) > clicks) { // 30 clicks along the way, close together at first, then further apart
      clicks = Math.floor(eased * 30);
      sound.play("tick", eased);
    }
    if (progress < 1) el._frame = requestAnimationFrame(tick);
    else if (giant && !reduceMotion()) { void giant.offsetWidth; giant.classList.add("pulse"); }
  };
  el._frame = requestAnimationFrame(tick);
}

/* ---------- 6. The slides ----------
   Each builder returns { el, label, enter?, onArrow? } or null to skip the slide.
   label = what screen readers hear ("Slide 2 of 11: Hours in class"). */

const label = (str) => h("p", { class: "t-label s-label" }, str);

// 1. Cover: "Semester Wrapped / Fall 2026"
function coverSlide({ data, goNext }) {
  const term = data.term || data.year;
  const title = h("h1", { class: "t-giant glow s-cover-term" }, term);
  const el = h("section", { class: "s-cover" },
    label("Semester Wrapped"),
    title,
    h("p", { class: "t-body s-lead" },
      h("b", {}, plural(data.courseCount, "course")), ". One semester. Let's see what you really did."),
    h("button", { class: "btn-primary s-start", type: "button", onclick: () => { sound.play("tap"); goNext(); } }, "Start"),
    h("p", { class: "s-hint" }, "Swipe up to continue ", h("span", { class: "bounce", "aria-hidden": "true" }, "↓")));

  // Terms come in every length ("Fall 2026", "SPRING SEMESTER 2026"), so after the font has loaded
  // the title is measured and shrunk if it would stick out of the slide.
  const fit = () => {
    title.style.fontSize = "";
    const range = document.createRange();
    range.selectNodeContents(title);
    const textWidth = range.getBoundingClientRect().width;
    const room = title.clientWidth;
    if (textWidth > room && room > 0) title.style.fontSize = `${parseFloat(getComputedStyle(title).fontSize) * (room / textWidth) * 0.98}px`;
  };
  const fitSoon = () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(fit));
  fitSoon();
  return { el, label: `Your ${term} Wrapped`, enter: fitSoon };
}

// 2. Hours in class (or attendance, or average, depending on what we know) + a fun fact
function hoursSlide({ data }) {
  const fact = data.funFacts[0] ? h("p", { class: "t-body s-fact" }, data.funFacts[0]) : null;

  if (data.hours) {
    // Attendance = (hours − absences) / hours, so the missed hours can be worked out back from it
    const absences = data.attendance != null
      ? Math.min(data.hours, Math.max(0, Math.round(data.hours * (1 - data.attendance / 100)))) : null;
    const about = data.hoursEstimated; // no hours on the screenshot: 32 per course was assumed
    let sentence;
    if (data.attendance != null && absences != null) {
      sentence = absences === 0
        ? ["You showed up ", h("b", {}, `${fmt(data.attendance)}%`), " of the time. ", h("b", {}, "Not a single hour"), " missed."]
        : ["You showed up ", h("b", {}, `${fmt(data.attendance)}%`), " of the time — ", h("b", {}, `${about ? "about " : ""}${plural(absences, "hour")}`), " missed."];
    } else {
      sentence = [about ? "Roughly " : "That's ", h("b", {}, `${fmt(round1(data.hours / 24))} full days`), " of classes, notes and (probably) snacks."];
    }
    return {
      el: h("section", { class: "s-hours" },
        label(about ? "Hours in class (about)" : "Hours in class"),
        h("p", { class: "t-giant glow s-giant" }, about ? h("small", {}, "~") : null, counter(data.hours)),
        h("p", { class: "t-body s-lead" }, sentence),
        dotMatrix(data.hours - (absences || 0), absences),
        fact),
      label: about ? "About how many hours you spent in class" : "Hours in class",
    };
  }
  if (data.attendance != null) {
    return {
      el: h("section", { class: "s-hours" },
        label("Attendance"),
        h("p", { class: "t-giant glow s-giant" }, counter(data.attendance), h("small", {}, "%")),
        h("p", { class: "t-body s-lead" }, "You showed up for ", h("b", {}, `${fmt(data.attendance)}%`), " of your classes."),
        fact),
      label: "Attendance",
    };
  }
  if (data.average == null) return null;
  return {
    el: h("section", { class: "s-hours" },
      label("Average grade"),
      h("p", { class: "t-giant glow s-giant" }, counter(data.average), h("small", {}, "%")),
      h("p", { class: "t-body s-lead" }, "Across ", h("b", {}, plural(data.courseCount, "course")), ", and ", h("b", {}, "every point"), " was earned."),
      fact),
    label: "Average grade",
  };
}

// A dot-matrix of small rounded squares: one per hour in class (or per few hours on long semesters),
// missed hours as outlined squares spread evenly through it.
function dotMatrix(hours, absences) {
  const missedHours = absences || 0;
  const perSquare = Math.max(1, Math.ceil((hours + missedHours) / 120));
  const missed = Math.ceil(missedHours / perSquare);
  const total = Math.round(hours / perSquare) + missed;
  const missAt = new Set(Array.from({ length: missed }, (_, k) => Math.round(((k + 1) * total) / (missed + 1))));
  const grid = h("div", { class: "s-matrix", "aria-hidden": "true" },
    Array.from({ length: total }, (_, i) => h("i", { class: missAt.has(i) ? "miss" : null, vars: { "--d": i } })));
  const key = h("p", { class: "s-key", "aria-hidden": "true" },
    h("i"), perSquare === 1 ? " 1 hour in class" : ` ${perSquare} hours in class`,
    missed ? [h("i", { class: "miss" }), " Missed"] : null);
  return [grid, key];
}

// 3. Pop quiz: which course gave you your best grade?
function quizSlide({ data, buzz }) {
  if (data.ranked.length < 2) return null; // with one course the quiz would be too easy
  const best = data.ranked[0].grade;
  const isTop = (course) => course.grade === best; // ties: every top course counts as right
  const others = shuffle(data.courses.filter((c) => c !== data.ranked[0])).slice(0, 4);
  const options = shuffle([data.ranked[0], ...others]);

  const result = h("p", { class: "t-body s-result", "aria-live": "polite" }, "Tap your guess.");
  const buttons = options.map((course) => h("button", {
    type: "button",
    onclick: (e) => answer(e.currentTarget, course),
  }, h("span", {}, course.name)));
  const quiz = h("div", { class: "s-quiz" }, buttons);

  // Mark the answers, show the top grade, and celebrate if you guessed right
  function answer(pick, course) {
    const right = isTop(course);
    buttons.forEach((b, i) => {
      b.disabled = true;
      b.classList.toggle("right", isTop(options[i]));
    });
    pick.classList.toggle("wrong", !right);
    const top = right ? course : data.ranked[0];
    result.replaceChildren(right ? "You know yourself. " : "Plot twist! ", h("b", {}, `${top.name}: ${fmt(top.grade)}%`));
    result.classList.add("answer");
    if (right) {
      confetti(pick);
      sound.play("right");
      buzz(40);
    } else {
      sound.play("wrong");
      buzz([30, 60, 30]);
    }
  }

  return {
    el: h("section", { class: "s-quiz-slide" },
      label("Pop quiz"),
      h("h2", { class: "t-title s-title" }, "Which course gave you your best grade?"),
      quiz,
      result),
    label: "Quiz: which course gave you your best grade?",
  };
}

// 4. Your top courses: a clean ranked list (no icons, just rank, name and grade)
function topSlide({ data }) {
  if (!data.ranked.length) return null;
  const list = data.ranked.slice(0, 5);
  const rows = list.map((course, i) => h("li", { class: "s-row", vars: { "--k": i } },
    h("span", { class: "s-rank" }, String(i + 1)),
    h("span", { class: "s-name" }, course.name),
    h("span", { class: "s-grade" }, `${fmt(course.grade)}%`)));
  return {
    el: h("section", { class: "s-top" },
      label(list.length === 1 ? "Your top course" : "Your top courses"),
      h("ol", { class: "s-list", "aria-label": "Your courses ranked by grade" }, rows)),
    label: "Your top courses",
  };
}

// 5. Your courses: a stack of glass cards, swipe the top one away to see the next.
// Hidden under the deck is a secret message in binary, only for people who swipe every card.
function deckSlide({ data, buzz, later, goNext }) {
  if (!data.courses.length) return null;
  const n = data.courses.length;
  const cards = data.courses.map((course, i) => h("article", { class: "s-card" },
    h("div", { class: "s-card-head" },
      h("p", { class: "s-card-count" }, `${i + 1} of ${n}`, h("br"), course.field || "Course")),
    h("h3", { class: "s-card-name" }, course.name),
    h("p", { class: "s-card-stats" },
      h("b", {}, `${fmt(course.grade)}%`), " grade",
      course.hours ? [h("span", { class: "dot", "aria-hidden": "true" }, " · "), h("b", {}, `${fmt(course.hours)} h`), " in class"] : null),
    course.blurb ? h("p", { class: "s-card-about" }, course.blurb) : null));

  // A small note that only shows once every card has been swiped away.
  const secret = h("div", { class: "s-secret" }, SECRET.map((line) => h("span", {}, line)));
  const deck = h("div", { class: "s-cards" }, secret, cards);
  const note = h("p", { class: "t-body s-deck-note" }, "Swipe the top card away to see the next course.");

  let topCard = 0;      // which card is on top of the deck
  let drag = null;      // the card you're dragging right now
  let deckDone = false; // true once every card has been swiped away

  function layoutCards() {
    cards.forEach((card, i) => {
      const depth = i - topCard; // 0 = on top, 1 = just behind it, ... (behind = higher up and to the right)
      card.style.zIndex = cards.length - i;
      card.classList.toggle("on", depth === 0);
      card.classList.toggle("gone", depth < 0);
      card.setAttribute("aria-hidden", String(depth !== 0));
      if (depth >= 0) card.style.transform = `translate(${Math.min(depth, 3) * 10}px, ${Math.min(depth, 3) * -14}px) scale(${1 - Math.min(depth, 3) * 0.03})`;
    });
  }

  function swipeCard(x, y = 0) {
    if (topCard >= cards.length) return;
    const card = cards[topCard];
    sound.play("card");
    buzz(15);
    const length = Math.hypot(x, y) || 1; // throw it far away in the direction you dragged
    card.style.transform = `translate(${(x / length) * 600}px, ${(y / length) * 600}px) rotate(${(x / length) * 18}deg)`;
    topCard++;
    layoutCards();
    if (topCard === cards.length) finishDeck();
  }

  // The last card is gone: the hidden code is uncovered, quietly, and the story moves straight on.
  // Only people curious about the binary scroll back up to look at it; it stays where it is.
  function finishDeck() {
    deckDone = true;
    deck.classList.add("done");
    note.style.visibility = "hidden"; // keeps its space, so nothing jumps
    later(goNext, 450);
  }

  // The top card wiggles once when you arrive, to show that it can be swiped
  function showSwipeHint() {
    deck.classList.remove("hint");
    void deck.offsetWidth; // makes the browser notice the removal, so the wiggle can play again
    deck.classList.add("hint");
  }
  deck.addEventListener("animationend", (e) => { if (e.animationName === "wiggle") deck.classList.remove("hint"); });

  deck.addEventListener("pointerdown", (e) => {
    const card = e.target.closest(".s-card.on");
    if (!card) return;
    deck.classList.remove("hint"); // stop the wiggle as soon as you grab the card
    drag = { card, startX: e.clientX, startY: e.clientY, x: 0, y: 0 };
    card.setPointerCapture(e.pointerId);
    card.style.transition = "none"; // follow the finger exactly while dragging
  });
  deck.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.x = e.clientX - drag.startX;
    drag.y = e.clientY - drag.startY;
    drag.card.style.transform = `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`;
  });
  const endDrag = () => {
    if (!drag) return;
    const { card, x, y } = drag;
    drag = null;
    card.style.transition = "";
    if (Math.hypot(x, y) > 70) swipeCard(x, y);
    else layoutCards(); // not far enough, so it snaps back
  };
  deck.addEventListener("pointerup", endDrag);
  deck.addEventListener("pointercancel", endDrag);
  layoutCards();

  return {
    el: h("section", { class: "s-deck", "aria-label": "Your courses" }, label("Course by course"), deck, note),
    label: "Your courses",
    // Every time you arrive: a fresh deck, unless you already found the hidden code
    enter() {
      if (deckDone) return;
      topCard = 0;
      layoutCards();
      showSwipeHint();
    },
    onArrow: (direction) => swipeCard(direction),
  };
}

// 6. Personality: a drumroll, then a holographic trading card flips in.
// The card: big emoji, the ONE word huge, a kind line, and a small badge chip if there is one.
function personaSlide({ data, later, buzz, say, onCleanup }) {
  const { persona } = data;
  // Each word on its own line ("Comeback / Kid"), then the font is fitted to the widest one
  const word = h("h2", { class: `s-persona-word${persona.word.includes(" ") ? " multi" : ""}` },
    persona.word.split(" ").filter(Boolean).map((part) => h("span", {}, part)));
  const lineClass = persona.line.length > 110 ? " long" : "";
  const front = h("div", { class: "s-face s-front" },
    h("span", { class: "s-sheen", "aria-hidden": "true" }),
    h("span", { class: "s-vertical", "aria-hidden": "true" }, `SEMESTER WRAPPED · ${data.year}`),
    h("span", { class: "s-emoji", "aria-hidden": "true" }, persona.emoji),
    h("p", { class: "s-persona-the" }, "The"),
    word,
    h("p", { class: `s-persona-line${lineClass}` }, persona.line),
    persona.badge
      ? h("p", { class: "s-badge" }, "with a touch of ",
        h("span", { "aria-hidden": "true" }, persona.badge.emoji), " ", h("b", {}, persona.badge.word))
      : null);
  const back = h("div", { class: "s-face s-back", "aria-hidden": "true" },
    h("span", { class: "s-sheen" }),
    h("img", { class: "s-back-mark", src: "assets/mark.svg", alt: "", width: "64", height: "64" }),
    h("span", { class: "s-back-q" }, "?"));
  const card = h("div", { class: "s-holo" }, front, back);
  const tilt = h("div", { class: "s-tilt" }, card);
  const el = h("section", { class: "s-persona" }, label("Your semester personality is…"), tilt);
  let revealed = false;

  // "Nerd" can be enormous, "Procrastinator" has to shrink: fit the widest word to the card.
  // offsetWidth ignores the card's 3D flip, so this measures correctly even mid-turn.
  const fitWord = () => {
    word.style.fontSize = "";
    const room = word.clientWidth;
    const widest = Math.max(0, ...[...word.children].map((part) => part.offsetWidth));
    if (!room || !widest) return;
    const max = parseFloat(getComputedStyle(word).fontSize);
    word.style.fontSize = `${Math.min(max, (max * room) / widest * 0.98).toFixed(1)}px`;
  };
  const fitSoon = () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(fitWord));
  fitSoon();
  const resizer = new ResizeObserver(() => requestAnimationFrame(fitWord));
  resizer.observe(front);
  onCleanup(() => resizer.disconnect());

  // Tilt: the card leans towards your pointer, or follows the phone's tilt (max 8°)
  const setTilt = (rx, ry) => {
    card.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    card.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
    card.style.setProperty("--sx", `${(50 + ry * 5).toFixed(1)}%`);
  };
  tilt.addEventListener("pointermove", (e) => {
    if (reduceMotion() || !revealed) return;
    const box = tilt.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    setTilt(-y * 2 * MAX_TILT, x * 2 * MAX_TILT);
  });
  tilt.addEventListener("pointerleave", () => setTilt(0, 0));
  const onOrient = (e) => {
    if (reduceMotion() || !revealed || e.beta == null || e.gamma == null || !el.classList.contains("active")) return;
    const clamp = (v) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));
    setTilt(clamp((e.beta - 45) / 4), clamp(e.gamma / 4)); // holding the phone at ~45° = flat card
  };
  window.addEventListener("deviceorientation", onOrient);
  onCleanup(() => window.removeEventListener("deviceorientation", onOrient));

  return {
    el,
    label: "Your semester personality",
    enter() {
      fitSoon();
      if (revealed) return;
      el.classList.add("rolling");
      sound.play("drumroll", ROLL_SECONDS);
      later(() => {
        revealed = true;
        el.classList.remove("rolling");
        el.classList.add("revealed");
        later(() => el.classList.add("settled"), 950); // after the flip, the tilt follows quickly again
        confetti(card);
        buzz([20, 40, 60]);
        say(`Your semester personality: ${persona.title}. ${persona.line}${persona.badge ? ` With a touch of ${persona.badge.word}.` : ""}`);
      }, reduceMotion() ? 0 : ROLL_SECONDS * 1000);
    },
  };
}

// 7. You vs You: the only comparison is with yourself (best vs lowest, your own average,
// how steady you were, your home field). Skipped with fewer than two courses.
const CONSISTENCY = {
  steady: ["🧘", "Steady", "your grades stayed close together all semester."],
  balanced: ["🌗", "Balanced", "a few highs, a few dips, all handled."],
  spiky: ["🎢", "Spiky", "big highs that show what you can really do."],
};
function selfSlide({ data }) {
  const s = data.self;
  if (!s) return null;
  const facts = [];
  if (s.aboveAverage > 0 && s.gap > 0) {
    facts.push(["📈", [h("b", {}, `${s.aboveAverage} of ${data.courses.length}`), " courses above your own average"]]);
  }
  const [cEmoji, cWord, cLine] = CONSISTENCY[s.consistency];
  facts.push([cEmoji, [h("b", {}, cWord), `: ${cLine}`]]);
  if (s.topField && s.topField !== "Other") {
    facts.push([fieldEmoji(s.topField), s.fieldsCount >= 3
      ? [h("b", {}, `${s.fieldsCount} fields`), " explored, mostly ", h("b", {}, s.topField)]
      : s.topFieldCount && s.topFieldCount > 1
        ? ["Home turf: ", h("b", {}, s.topField), ` (${s.topFieldCount} of ${data.courses.length} courses)`]
        : ["Home turf: ", h("b", {}, s.topField)]]);
  }

  const headline = s.gap > 0
    ? [h("p", { class: "t-giant glow s-giant" }, h("small", {}, "+"), counter(s.gap)),
      h("p", { class: "t-body s-lead" }, "Your best course beat your lowest by ", h("b", {}, plural(s.gap, "point")), ".")]
    : [h("p", { class: "t-giant glow s-giant" }, h("small", {}, "±"), "0"),
      h("p", { class: "t-body s-lead" }, "Every course landed on ", h("b", {}, "the same grade"), ". Perfectly even.")];

  return {
    el: h("section", { class: "s-self" },
      label("You vs You"),
      headline,
      h("ul", { class: "s-facts" }, facts.map(([emoji, body], k) =>
        h("li", { vars: { "--k": k } }, h("span", { class: "s-fact-emoji", "aria-hidden": "true" }, emoji), h("span", {}, body))))),
    label: "You versus you",
  };
}

// 8. Awards: up to three, one per tap, each a glass card with its own emoji and a fanfare
function awardsSlide({ data, buzz, say, goNext }) {
  const { awards } = data;
  if (!awards.length) return null;
  let opened = 0;

  const closed = h("div", { class: "s-award s-award-closed" },
    h("p", { class: "s-medal gift", "aria-hidden": "true" }, "🎁"),
    h("p", { class: "s-award-wait" }, awards.length === 1 ? "1 award is waiting for you" : `${awards.length} awards are waiting for you`));
  // Unopened awards stay in the layout but invisible, so the stage is always as tall as the
  // tallest award and nothing jumps when you open the next one
  const cards = awards.map((award, i) => h("article", { class: "s-award off", "aria-hidden": "true" },
    h("p", { class: "s-medal", "aria-hidden": "true" }, award.emoji),
    h("p", { class: "s-award-num" }, `Award ${i + 1} of ${awards.length}`),
    h("h3", { class: "s-award-title" }, award.title),
    award.course ? h("p", { class: "s-award-course" }, "for ", h("b", {}, award.course)) : null,
    award.line ? h("p", { class: "s-award-line" }, award.line) : null));
  const stage = h("div", { class: "s-award-stage" }, closed, cards);
  const pips = h("p", { class: "s-pips", "aria-hidden": "true" }, awards.map(() => h("i")));
  const button = h("button", { class: "btn-primary s-award-btn", type: "button", onclick: next }, "Open your first award");

  function next() {
    if (opened >= awards.length) return goNext();
    closed.classList.add("off");
    cards.forEach((card, i) => {
      card.classList.toggle("off", i !== opened);
      card.classList.remove("pop");
      card.setAttribute("aria-hidden", String(i !== opened));
    });
    void cards[opened].offsetWidth; // lets the "pop" animation play again
    cards[opened].classList.add("pop");
    pips.children[opened].classList.add("on");
    const award = awards[opened];
    opened++;
    sound.play("fanfare");
    buzz(30);
    confetti(stage);
    say(`Award ${opened}: ${award.title}. ${award.course || ""} ${award.line || ""}`);
    button.textContent = opened < awards.length ? "Next award" : "Keep going ↓";
  }

  return {
    el: h("section", { class: "s-awards" }, label("Your awards"), stage, pips, button),
    label: "Your awards",
  };
}

// Next semester's challenge, worked out only from YOUR grades (no guessing about the future):
// lift your lowest course up to your own average, or keep the streak if everything is already high.
function challengeText(data) {
  const ranked = data.ranked;
  if (!ranked.length) return null;
  const low = ranked[ranked.length - 1];
  const avg = data.average;
  if (ranked.length < 2 || avg == null || avg - low.grade < 3) {
    return [`Keep your `, h("b", {}, `${fmt(avg ?? low.grade)}% average`), ` going. You know how.`];
  }
  if (low.grade >= 90) return [`Keep `, h("b", {}, "every course above 90"), ` again. You already did it once.`];
  const target = Math.min(100, Math.ceil(avg));
  return [`Take `, h("b", {}, low.name), ` from ${fmt(low.grade)} up to `, h("b", {}, `${target}`), `, your own average.`];
}

// 9. Wrapping up: a gentle roast, your grade song, and next semester's challenge, all on one slide.
// Everything here comes from your own courses: the song's notes ARE your grades.
function roastSlide({ data, later }) {
  const grades = data.courses.map((c) => c.grade).filter((g) => Number.isFinite(g));
  const challenge = challengeText(data);
  if (!data.roast && !grades.length) return null;

  let song = null;
  if (grades.length) {
    const seconds = songSeconds(grades);
    const play = h("button", { class: "s-play", type: "button", "aria-label": "Play your grade song", "aria-pressed": "false" });
    const bar = h("i");
    song = h("div", { class: "s-song" },
      h("div", { class: "s-song-art", "aria-hidden": "true", vars: data.moodColor ? { "--mood": data.moodColor } : null }, "♪"),
      h("div", { class: "s-song-info" },
        h("p", { class: "s-song-label" }, "Your grade song"),
        h("p", { class: "s-song-title" }, `${grades.length} ${grades.length === 1 ? "course" : "courses"}, ${grades.length} notes`),
        h("p", { class: "s-song-how" }, "Higher grade, higher note. Nobody else has this song."),
        h("div", { class: "s-progress", "aria-hidden": "true" }, bar)),
      play);
    song.style.setProperty("--song-s", `${seconds}s`);
    play.addEventListener("click", () => {
      if (song.classList.contains("playing")) return;
      sound.play("song", grades);
      song.classList.add("playing");
      play.setAttribute("aria-pressed", "true");
      later(() => { song.classList.remove("playing"); play.setAttribute("aria-pressed", "false"); }, seconds * 1000);
    });
  }
  return {
    el: h("section", { class: "s-roast-slide" },
      data.roast ? label("A gentle roast") : null,
      data.roast ? h("blockquote", { class: "s-roast" }, data.roast) : null,
      song,
      challenge ? h("div", { class: "s-challenge" },
        h("p", { class: "s-song-label" }, "Next semester's challenge"),
        h("p", { class: "s-challenge-text" }, challenge)) : null),
    label: "A gentle roast, your grade song and next semester's challenge",
  };
}

// 11. The receipt, printed on white paper, plus Share and Make another
function receiptSlide({ data, onShare, onRestart }) {
  const rows = [
    ["Courses", fmt(data.courseCount)],
    data.hours ? ["Hours", `${data.hoursEstimated ? "about " : ""}${fmt(data.hours)}`] : null,
    data.attendance != null ? ["Attendance", `${fmt(data.attendance)}%`] : null,
    data.average != null ? ["Average", `${fmt(data.average)}%`] : null,
    ["Persona", `${data.persona.emoji} ${data.persona.word}`],
    data.top ? ["Best course", `${data.top.name} ${fmt(data.top.grade)}%`] : null,
  ].filter(Boolean);

  const shareBtn = h("button", { class: "btn-primary", type: "button" }, "Share");
  shareBtn.addEventListener("click", () => {
    sound.play("tap");
    try { onShare?.(); } catch (err) { console.error("[story] onShare failed", err); }
  });
  const againBtn = h("button", { class: "btn-secondary", type: "button" }, "Make another");
  againBtn.addEventListener("click", () => {
    sound.play("tap");
    try { onRestart?.(); } catch (err) { console.error("[story] onRestart failed", err); }
  });

  const receipt = h("article", { class: "s-receipt" },
    h("header", {},
      h("img", { class: "s-mark", src: "assets/mark.svg", alt: "", width: "26", height: "26" }),
      h("span", {}, "SEMESTER WRAPPED"),
      h("span", {}, data.year)),
    h("h3", {}, `${data.term || data.year} recap`),
    h("ol", {},
      h("li", {}, h("b", {}, "Your grades")),
      data.ranked.slice(0, 8).map((course, i) =>
        h("li", {}, h("span", {}, `${i + 1} ${course.name}`), h("span", {}, `${fmt(course.grade)}%`)))),
    h("dl", {}, rows.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
    h("div", { class: "s-barcode", "aria-hidden": "true", vars: { "--bars": barcode(data) } }),
    h("footer", {}, h("span", {}, "Thank you for studying"),
      data.id ? h("span", {}, String(data.id).startsWith("sample-") ? "#SAMPLE" : `#${data.id}`) : null));

  return {
    el: h("section", { class: "s-finale" },
      h("div", { class: "s-printer" }, receipt),
      h("div", { class: "s-actions" }, shareBtn, againBtn),
      h("p", { class: "t-body s-small s-finale-note" }, "Share saves this receipt as an image for your story or group chat.")),
    label: "Your receipt",
    enter: () => sound.play("print"),
  };
}

// Receipt barcode: worked out from your own numbers, so every recap gets a different one.
// Built only from digits, so it is safe to put into a CSS variable.
function barcode(data) {
  const digits = `${data.year}${data.hours || data.courseCount}${data.ranked.map((c) => Math.round(c.grade)).join("")}`
    .replace(/\D/g, "").slice(0, 40).split("").map(Number);
  let x = 0;
  const stops = digits.map((digit, i) => {
    const bar = 1 + (digit % 4);       // a dark bar 1 to 4 pixels wide...
    const gap = 1 + ((digit + i) % 3); // ...then a gap 1 to 3 pixels wide
    const stop = `#0F1112 ${x}px ${x + bar}px, #0000 ${x + bar}px ${x + bar + gap}px`;
    x += bar + gap;
    return stop;
  });
  return `repeating-linear-gradient(90deg, ${stops.join(", ") || "#0F1112 0 2px, #0000 2px 4px"})`;
}

/* ---------- 7. Feedback ---------- */
// Confetti in the current slide's blob colours flies up from an element, then falls
function confetti(from) {
  if (reduceMotion() || !from?.isConnected) return;
  const box = from.getBoundingClientRect();
  const style = getComputedStyle(from);
  const colors = ["--accent", "--blob1", "--blob2", "--blob3", "--blob4"]
    .map((name) => style.getPropertyValue(name).trim())
    .filter((c) => HEX.test(c));
  if (!colors.length) colors.push(...FALLBACK_BLOBS);
  for (let i = 0; i < 36; i++) {
    const piece = document.createElement("i");
    piece.className = "confetti";
    piece.style.cssText = `left: ${box.left + box.width / 2}px; top: ${box.top + box.height / 3}px;
      --x: ${(Math.random() - 0.5) * 320}px; --y: ${-60 - Math.random() * 240}px; --r: ${Math.random() * 900}deg;
      background: ${colors[i % colors.length]}`;
    piece.addEventListener("animationend", () => piece.remove());
    document.body.append(piece);
  }
}
