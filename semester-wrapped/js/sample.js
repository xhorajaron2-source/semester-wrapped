// js/sample.js (v3, Agent 4) — the "Try a sample" data.
// Three FICTIONAL students at three FICTIONAL universities, each with a different grade
// system and study style, so every persona path and screen gets exercised:
//   software   — percent grades, no study style        -> persona from grades ("Nerd")
//   philosophy — letter grades A–F, "last-minute"      -> "Procrastinator" + badge "Comeback Kid"
//   nursing    — 1–10 scale, "early"                   -> "Early Bird" + badge "Perfectionist"
// All files are precomputed, so a sample costs ZERO AI calls and works with a plain static
// server. Stats/self/persona in the wrap files are checked by tools/check-samples.py.
// Paths are relative to the PAGE (index.html sits at the site root).

import { buildWrap } from "../shared/wrap-core.mjs";

export const SAMPLES = [
  { key: "software", label: "Software Engineering", image: "assets/samples/software.png" },
  { key: "philosophy", label: "Philosophy", image: "assets/samples/philosophy.png" },
  { key: "nursing", label: "Nursing", image: "assets/samples/nursing.png" },
];

/** Deprecated v2 alias (the software screenshot), kept so older callers don't break. */
export const SAMPLE_IMAGE_URL = SAMPLES[0].image;

/**
 * The sample for `key`, or a random one when `key` is missing/unknown.
 * Returns a copy, so callers can't change the list by accident.
 */
export function pickSample(key) {
  const hit = SAMPLES.find((s) => s.key === key);
  const s = hit || SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
  return { ...s };
}

// An unknown/missing key falls back to the first sample (not random), so the read
// result, the wrap result and the image of one run always belong together.
function keyOrDefault(key) {
  return SAMPLES.some((s) => s.key === key) ? key : SAMPLES[0].key;
}

// Fetch each JSON once and keep the promise, so repeated clicks don't re-download.
const cache = new Map();
function loadJSON(path) {
  if (!cache.has(path)) {
    const p = fetch(path, { cache: "no-cache" }).then((res) => {
      if (!res.ok) throw new Error(`Could not load sample data (${res.status})`);
      return res.json();
    });
    p.catch(() => cache.delete(path)); // a failed load may be retried next time
    cache.set(path, p);
  }
  // Deep copy: the confirm screen edits the object, and those edits must not
  // leak into the next sample run.
  return cache.get(path).then((data) => structuredClone(data));
}

/** @returns {Promise<object>} a fresh ReadResult for the sample's screenshot */
export function loadSampleRead(key) {
  return loadJSON(`data/samples/${keyOrDefault(key)}-read.json`);
}

/**
 * A fresh v3 WrapResult for the sample (id "sample-<key>").
 * The hand-written texts stay, but every play shuffles in NEW awards and a new roast
 * (from shared/wrap-core.mjs), so trying the sample twice doesn't feel like a rerun.
 * @returns {Promise<object>}
 */
export async function loadSampleWrap(key) {
  const k = keyOrDefault(key);
  const [wrap, read] = await Promise.all([loadJSON(`data/samples/${k}-wrap.json`), loadJSON(`data/samples/${k}-read.json`)]);
  try {
    const fresh = buildWrap({ courses: read.courses, absences: read.absences ?? null, term: read.term ?? null, studyStyle: read.studyStyle ?? null });
    // Award 1 = the best course (fresh title); awards 2–3 = a random mix of the hand-written and new ones
    const extra = shuffle([...(wrap.awards || []).slice(1), ...fresh.awards.slice(1)]);
    const awards = [fresh.awards[0]];
    for (const a of extra) if (awards.length < 3 && !awards.some((b) => b.title === a.title || b.course === a.course)) awards.push(a);
    for (const a of extra) if (awards.length < 3 && !awards.some((b) => b.title === a.title)) awards.push(a);
    wrap.awards = awards;
    wrap.roast = Math.random() < 0.3 && wrap.roast ? wrap.roast : fresh.roast;
  } catch { /* the hand-written sample still works on its own */ }
  return wrap;
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
