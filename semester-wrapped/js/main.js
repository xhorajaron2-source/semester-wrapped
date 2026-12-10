/* =====================================================================
   SEMESTER WRAPPED - main.js  (Agent 5; v3 Agent 2)
   The app's state machine:  start → upload → reading → confirm → wrapping → story
                             (any step can end on "error", which always offers a sample)
   Links:  /?w=<id>              opens a saved Wrapped (share links)
           /?sample=1&s=<key>    plays a ready-made sample straight away (#sample works too)
   1. Imports & helpers        5. Reading & confirming
   2. Screens                  6. Wrapping & the story
   3. Sound, haptics, keys     7. Errors
   4. Start screen & upload    8. Background & boot
   ===================================================================== */

/* ---------- 1. Imports & helpers ---------- */
// The API is only ever called through api.js (it switches to mock mode on localhost).
import { readGrades, wrap, getWrap, isMock } from "./api.js";
// The samples never call the API: they use precomputed files (zero AI credits).
import { SAMPLES, pickSample, loadSampleRead, loadSampleWrap } from "./sample.js";
import { mountUpload } from "./upload.js";
import { mountConfirm } from "./confirm.js";
// Each flow screen has its own colour palette (data-palette="lime" etc., see css/theme.css)
import { applyPalette } from "./palettes.js";

// The story, sounds, share card and background are loaded with import() instead:
// if one of them fails to load, the rest of the app still works.
let storyModule = null;
const loadStory = () => (storyModule ??= import("./story.js").catch((err) => {
  storyModule = null; // allow another try later
  throw Object.assign(new Error("story failed to load"), { code: "story_failed", cause: err });
}));
let shareModule = null;
const loadShare = () => (shareModule ??= import("./share.js").catch((err) => {
  shareModule = null;
  throw err;
}));

const $ = (css, root = document) => root.querySelector(css);
const $$ = (css, root = document) => [...root.querySelectorAll(css)];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = matchMedia("(pointer: coarse)").matches;

// Gives up on a promise after `ms`, so a stuck request never leaves you on a spinner forever
const withTimeout = (promise, ms) => Promise.race([
  promise,
  sleep(ms).then(() => { throw Object.assign(new Error("timeout"), { code: "timeout" }); }),
]);

// Loading screens stay up at least this long, so the fun animation is seen and nothing flickers
const MIN_READING_MS = reduceMotion ? 500 : 2200;
const MIN_WRAPPING_MS = reduceMotion ? 500 : 2600;
const REQUEST_TIMEOUT_MS = 60000;

const phone = $("#phone");
const screens = Object.fromEntries($$("#app > .screen").map((el) => [el.dataset.screen, el]));
const ORDER = ["start", "upload", "reading", "confirm", "wrapping", "story", "error"];

const state = {
  screen: null,
  sample: false,   // true while a sample is playing (then nothing calls the API)
  sampleKey: null, // which sample ("software", "philosophy", "nursing")
  image: null,     // the compressed screenshot (kept in memory only, never stored)
  request: null,   // the last WrapRequest, so "Try again" can resend it
  result: null,    // the WrapResult being shown
  run: 0,          // goes up every time a flow starts; old answers that arrive late are ignored
};
let stopTicker = null;
let storyCleanup = null;

/* ---------- 2. Screens ---------- */
function go(name) {
  const previous = state.screen;
  if (previous === name) return;
  stopTicker?.();
  stopTicker = null;

  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  const el = screens[name];
  state.screen = name;
  phone.dataset.screen = name;               // flow.css uses this (hides the slide dots outside the story)
  // The phone takes the screen's palette, so its background and the aurora glow match the screen.
  // The story has no palette of its own here: story.js sets one per slide.
  if (el.dataset.palette) applyPalette(phone, el.dataset.palette);
  $$(":scope > *", el).forEach((child, i) => child.style.setProperty("--i", i)); // staggered entrance

  if (previous) {
    play("page", ORDER.indexOf(name) >= ORDER.indexOf(previous) ? 1 : -1); // whoosh up or down
    buzz(8);
  }
  announce(el.dataset.title);
  if (name !== "story") {
    el.scrollTop = 0;
    // Move keyboard focus to the new heading (not on first load, where it would just be noise)
    if (previous) $("[data-focus]", el)?.focus({ preventScroll: true });
  }
  if (name === "start") leaveHistoryEntry = false;
  else rememberAway();
}

function announce(text) {
  const live = $("#announce");
  live.textContent = "";
  // A tiny delay makes screen readers notice the change even when the text is the same
  setTimeout(() => (live.textContent = text || ""), 60);
}

// Rotates playful status lines on the loading screens
function ticker(el, lines, every = 1700) {
  const order = [lines[0], ...lines.slice(1).sort(() => Math.random() - 0.5)];
  let i = 0;
  el.textContent = order[0];
  const id = setInterval(() => {
    i = (i + 1) % order.length;
    el.classList.remove("swap");
    void el.offsetWidth; // restart the fade-in animation
    el.classList.add("swap");
    el.textContent = order[i];
  }, every);
  return () => clearInterval(id);
}

const READING_LINES = [
  "Squinting at your screenshot…",
  "Decoding the portal's questionable font…",
  "Ignoring your name and ID, as promised…",
  "Counting every hour you sat in class…",
  "Turning letter grades into numbers…",
  "Double-checking that 9 isn't a 4…",
  "Asking the AI to put its glasses on…",
];
const WRAPPING_LINES = [
  "Counting up your hours…",
  "Comparing you with… you…",
  "Choosing your semester persona…",
  "Handing out awards…",
  "Writing a gentle roast (gentle, promise)…",
  "Naming the song of your semester…",
  "Peeking at next semester…",
];

// The phone's back button / browser back: one extra history entry while you're past the start screen,
// so "back" returns to the start instead of leaving the site.
let leaveHistoryEntry = false;
function rememberAway() {
  if (leaveHistoryEntry) return;
  leaveHistoryEntry = true;
  history.pushState({ away: true }, "");
}
addEventListener("popstate", () => {
  leaveHistoryEntry = false;
  if (state.screen !== "start") restart();
});
// Buttons that say "back to start" use the history entry, so it doesn't pile up
function goHome() {
  if (history.state?.away) history.back(); // fires popstate → restart()
  else restart();
}

/* ---------- 3. Sound, haptics, keys ---------- */
// sound.js wires the #sound button and the M key itself; we only play effects.
let sound = null;
import("./sound.js")
  .then((m) => { sound = m.sound; })
  .catch(() => { $("#sound").hidden = true; }); // no sounds: hide the switch rather than show a dead button

function play(name, ...args) {
  try { sound?.play(name, ...args); } catch { /* a missing sound must never break the app */ }
}

// Small vibrations on phones that support them (phones only allow them after a first touch)
function buzz(pattern) {
  const touchedYet = !navigator.userActivation || navigator.userActivation.hasBeenActive;
  if (navigator.vibrate && touchedYet) navigator.vibrate(pattern);
}

// A soft tap sound and buzz for every button on the flow screens (the story makes its own sounds)
$("#app").addEventListener("click", (e) => {
  if (state.screen !== "story" && e.target.closest("button:not(:disabled)")) {
    play("tap");
    buzz(10);
  }
});

// Elements with data-action="home" go back to the start screen
$("#app").addEventListener("click", (e) => {
  if (e.target.closest("[data-action='home']")) goHome();
});

document.addEventListener("keydown", (e) => {
  const typing = e.target.closest?.("input, textarea, select, [contenteditable='true']");
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape" && (state.screen === "upload" || state.screen === "error")) goHome();
});

/* ---------- 4. Start screen & upload ---------- */
const uploader = mountUpload($("#upload-root"), {
  onImage: startReal,
  onSample: startSample,
  // A file pasted or dropped on the start screen: jump to the upload screen to show progress
  onFile: () => state.screen === "start" && go("upload"),
  dropTarget: phone,
  isActive: () => state.screen === "start" || state.screen === "upload",
});

$("#go-upload").addEventListener("click", () => {
  go("upload");
  // On phones, open the picker straight away (one tap fewer). On computers, show the screen
  // first so drag-and-drop and paste are visible.
  if (coarse) uploader.pick();
});
$("#go-sample").addEventListener("click", () => startSample());


/* ---------- 5. Reading & confirming ---------- */
function startReal(dataUrl) {
  state.sample = false;
  state.sampleKey = null;
  readFlow(() => readGrades(dataUrl), dataUrl);
}

// pickSample(key?) gives that sample, or a random one. Accept either the entry or just its key.
function resolveSample(key) {
  const list = Array.isArray(SAMPLES) ? SAMPLES : [];
  let picked = null;
  try { picked = pickSample(key || undefined); } catch { /* fall back below */ }
  if (typeof picked === "string") picked = list.find((s) => s.key === picked) || null;
  return picked || list.find((s) => s.key === key) || list[0] || null;
}

function startSample(key) {
  const s = resolveSample(typeof key === "string" ? key : null); // (a click event is not a key)
  if (!s) return showError(Object.assign(new Error("no samples"), { code: "server_error" }));
  state.sample = true;
  state.sampleKey = s.key;
  state.image = s.image;
  // A sample has nothing to check or edit, so it skips the "Is this right?" screen
  // and goes straight to its ready-made story.
  loadSampleRead(s.key)
    .then((read) => wrapFlow({
      courses: read.courses, absences: read.absences ?? null, term: read.term ?? null, studyStyle: read.studyStyle ?? null,
    }))
    .catch((err) => showError(err));
}

// A failure that comes back instantly would make the loading screen flash: wait a moment first
const settle = (started) => sleep(Math.max(0, (reduceMotion ? 300 : 1200) - (performance.now() - started)));

async function readFlow(getRead, image) {
  const run = ++state.run;
  const started = performance.now();
  state.image = image;
  $("#reading-img").src = image;
  go("reading");
  stopTicker = ticker($("#reading-ticker"), READING_LINES);
  try {
    const [read] = await Promise.all([withTimeout(getRead(), REQUEST_TIMEOUT_MS), sleep(MIN_READING_MS)]);
    if (run !== state.run) return; // you went back meanwhile: ignore this late answer
    if (!read || !Array.isArray(read.courses) || !read.courses.length) {
      throw Object.assign(new Error("no courses"), { code: "not_grades" });
    }
    showConfirm(read);
  } catch (err) {
    await settle(started);
    if (run === state.run) showError(err, { retry: () => readFlow(getRead, image), retryUploads: true });
  }
}

function showConfirm(read) {
  mountConfirm($("#confirm-root"), read, {
    image: state.image,
    sample: state.sample,
    // Practice mode with your own screenshot: start from one empty row and say why
    practice: !state.sample && (read.practice === true || isMock()),
    onConfirm: wrapFlow,
    onRetake: () => {
      go("upload");
      if (coarse) uploader.pick();
    },
  });
  go("confirm");
}

/* ---------- 6. Wrapping & the story ---------- */
async function wrapFlow(request) {
  const run = ++state.run;
  const started = performance.now();
  request = { ...request, sample: state.sample };
  state.request = request;
  go("wrapping");
  stopTicker = ticker($("#wrapping-ticker"), WRAPPING_LINES);
  try {
    // A sample uses its precomputed story: zero AI calls, always. Everything else is built
    // from exactly the rows you confirmed (request.studyStyle included).
    const job = state.sample ? loadSampleWrap(state.sampleKey) : wrap(request);
    const [result] = await Promise.all([
      withTimeout(job, REQUEST_TIMEOUT_MS),
      sleep(MIN_WRAPPING_MS),
      loadStory(), // download the story code while the AI is busy
    ]);
    if (run !== state.run) return;
    if (!result || !result.stats) throw Object.assign(new Error("empty result"), { code: "server_error" });
    await showStory(result);
  } catch (err) {
    await settle(started);
    if (run === state.run) showError(err, { retry: () => wrapFlow(request) });
  }
}

async function showStory(result) {
  state.result = result;
  const { playStory } = await loadStory();
  clearStory();
  go("story"); // show the screen first, so the story can measure its size
  loadShare().catch(() => {}); // get the share card ready before the student reaches the end
  const handle = playStory($("#story-root"), result, {
    onShare: () => share(result),
    onRestart: goHome,
  });
  // playStory may return a cleanup function (or an object with destroy) to stop its timers
  storyCleanup = typeof handle === "function" ? handle : handle?.destroy?.bind(handle) ?? null;
}

function clearStory() {
  try { storyCleanup?.(); } catch { /* ignore */ }
  storyCleanup = null;
  $("#story-root").replaceChildren();
}

async function share(result) {
  try {
    const { openShare } = await loadShare();
    await openShare(result);
  } catch {
    // Fallback if the share card can't load: share or copy the site link at least
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title: "Semester Wrapped", text: "I made my Semester Wrapped. Make yours:", url });
      else await navigator.clipboard.writeText(url);
    } catch { /* the student cancelled: nothing to do */ }
  }
}

// Back to the start screen, forgetting everything from the last run
function restart() {
  state.run++; // any request still in flight is ignored when it lands
  clearStory();
  state.sample = false;
  state.sampleKey = null;
  state.image = state.request = state.result = null;
  $("#reading-img").removeAttribute("src");
  uploader.reset();
  clearLinkParams();
  go("start");
}

// After a shared link (?w= / ?sample=) has been used, "start over" should not replay it on reload
function clearLinkParams() {
  const params = new URLSearchParams(location.search);
  if (!["w", "sample", "s"].some((k) => params.has(k)) && location.hash !== "#sample") return;
  ["w", "sample", "s"].forEach((k) => params.delete(k));
  const query = params.toString(); // keeps ?mock=… for testing
  history.replaceState(history.state, "", location.pathname + (query ? `?${query}` : ""));
}

/* ---------- 7. Errors ---------- */
// Friendly words for every error code from CONTRACT §6, plus a few of our own.
// `upload: true` means the main fix is a different screenshot.
const ERRORS = {
  not_grades: { title: "Hmm, that's not a grade list", text: "We couldn't find courses and grades in that picture. Try a screenshot of the page that lists your courses with their grades.", upload: true },
  too_large: { title: "That image is too big", text: "Try a normal screenshot instead of a photo, or crop it to just your grades.", upload: true },
  bad_request: { title: "That screenshot didn't come through", text: "Something got lost on the way. Try adding it again.", upload: true },
  rate_limited: { title: "Lots of people at once!", text: "Our AI needs a short breather. Wait a minute and try again, or watch a sample right now." },
  ai_unavailable: { title: "Our AI is taking a nap", text: "It can't read screenshots right now. Try again in a bit, or watch a sample in the meantime." },
  timeout: { title: "That took way too long", text: "The AI didn't answer in time. Give it another go, or watch a sample instead." },
  network: { title: "You seem to be offline", text: "Check your connection and try again. The samples work offline too." },
  story_failed: { title: "The story didn't load", text: "Your numbers are fine, the slides just didn't arrive. Try again." },
  server_error: { title: "Something went sideways", text: "That one is on us, not you. Try again, or watch a sample instead." },
  // A share link (/?w=<id>) that points nowhere: offer to make your own instead
  not_found: { title: "We couldn't find that Wrapped", text: "The link may be mistyped, or it was made in practice mode on another device. Make your own in 30 seconds!", home: true },
};

let errorRetry = null;
function showError(err, { retry, retryUploads = false } = {}) {
  console.warn("[Semester Wrapped]", err); // for us when debugging; the student sees friendly words
  let code = err?.code;
  if (!code && (err instanceof TypeError || !navigator.onLine)) code = "network";
  const copy = ERRORS[code] || ERRORS.server_error;

  $("#error-title").textContent = copy.title;
  $("#error-text").textContent = copy.text;

  const retryBtn = $("#error-retry");
  if (copy.home) {
    retryBtn.textContent = "Make my own Wrapped";
    errorRetry = goHome;
  } else if (copy.upload && retryUploads) {
    retryBtn.textContent = "Try another screenshot";
    errorRetry = () => { go("upload"); if (coarse) uploader.pick(); };
  } else {
    retryBtn.textContent = "Try again";
    errorRetry = retry || null;
  }
  retryBtn.hidden = !errorRetry;
  go("error");
}
$("#error-retry").addEventListener("click", () => errorRetry?.());
$("#error-sample").addEventListener("click", () => startSample());

/* ---------- 8. Background & boot ---------- */
// The aurora glow takes its palette from the screen you're on. During the story we answer null,
// so the story's own source (added by story.js, slide by slide) decides instead.
const getPaletteAt = () => {
  if (state.screen === "story") return null;
  return screens[state.screen]?.dataset.palette || "lime";
};

import("./background.js")
  .then((m) => m.startBackground($("#bg"), phone, getPaletteAt))
  .catch(() => { $("#bg").hidden = true; });

go("start");

const params = new URLSearchParams(location.search);
const sharedId = params.get("w");

if (sharedId) {
  // A share link: /?w=<id> opens that saved Wrapped
  openSaved(sharedId);
} else if (params.has("sample") || location.hash === "#sample") {
  // Handy for judges and agents: /?sample=1&s=<key> (or #sample) plays a sample straight away
  // (it skips the "Is this right?" check and goes straight to the story, still with zero API calls)
  const s = resolveSample(params.get("s"));
  if (s) {
    state.sample = true;
    state.sampleKey = s.key;
    state.image = s.image;
    loadSampleRead(s.key)
      .then((read) => wrapFlow({
        courses: read.courses, absences: read.absences ?? null, term: read.term ?? null, studyStyle: read.studyStyle ?? null,
      }))
      .catch((err) => showError(err));
  }
}

async function openSaved(id) {
  const run = ++state.run;
  const started = performance.now();
  state.sample = false;
  $("#wrapping-title").textContent = "Opening a Wrapped";
  go("wrapping");
  stopTicker = ticker($("#wrapping-ticker"), ["Unwrapping it…", "Dusting off the numbers…", "Cueing the music…"]);
  try {
    const [result] = await Promise.all([
      withTimeout(getWrap(id), REQUEST_TIMEOUT_MS),
      sleep(reduceMotion ? 300 : 900),
      loadStory(),
    ]);
    if (run !== state.run) return;
    if (!result || !result.stats) throw Object.assign(new Error("empty result"), { code: "not_found" });
    await showStory(result);
  } catch (err) {
    await settle(started);
    if (run === state.run) showError(err, { retry: () => openSaved(id) });
  } finally {
    $("#wrapping-title").textContent = "Wrapping your semester";
  }
}
