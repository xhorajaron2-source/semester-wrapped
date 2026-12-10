// netlify/functions/wrap.mjs — POST /api/wrap (v3)
//
// Turns a checked list of courses (WrapRequest) into the full story data
// (WrapResult, see CHANGES-v3.md §4). Steps:
//   1. rate-limit + read + validate the request (shared/wrap-core.mjs)
//   2. no cache: every run is a fresh Wrapped (new awards, roast and lines)
//   3. numbers, "You vs You" and the persona are computed in CODE
//   4. the AI writes only the short sentences for that persona; anything
//      missing, too long or unkind is replaced by a deterministic fallback,
//      so this endpoint never fails because of the AI or the database
//   5. save the result by id (so share links /?w=<id> work) and in the cache
// No comparison with other students anywhere.

import { randomBytes } from "node:crypto";
import { json, readJsonBody, rateLimit, errorResponse } from "./lib/guard.mjs";
import { askJSON, aiAvailable } from "./lib/ai.mjs";
import { saveWrap } from "./lib/db.mjs";
import { WRAP_SYSTEM, buildWrapPrompt } from "./lib/prompts.mjs";
import {
  LIMITS, validateRequest, computeStats, computeSelf, pickPersona,
  fallbackTexts, assembleWrap, clip,
} from "../../shared/wrap-core.mjs";

export const config = { path: "/api/wrap" };

export default async (req, context) => {
  try {
    if (req.method !== "POST") {
      return json(405, { error: "bad_request", message: "Use POST to make your Wrapped." }, { allow: "POST" });
    }

    // 1a. Rate limit: 6 wraps per minute per IP protects our AI credits.
    if (!rateLimit(req, context, { key: "wrap", perMinute: 6 })) {
      return json(429, { error: "rate_limited", message: "Whoa, that's a lot of Wrappeds! Wait a minute and try again." }, { "retry-after": "60" });
    }

    // 1b. Read the body (guard throws a GuardError for bad/too-large JSON).
    const body = await readJsonBody(req, { maxBytes: 20_000 });

    // 1c. Validate + clean (throws { code: "bad_request", message }).
    let request;
    try {
      request = validateRequest(body);
    } catch (err) {
      return json(400, { error: "bad_request", message: (err && err.message) || "That request didn't look right." });
    }

    // 2. No cache on purpose (v3.4): making your Wrapped again should give NEW awards,
    //    a new roast and new lines, like shuffling a deck. Each run costs ~0.1 AI credit
    //    and the rate limit above keeps that small.

    // 3. Numbers, You vs You, persona — all deterministic. Texts get a fresh random mix.
    const stats = computeStats(request);
    const self = computeSelf(request, stats);
    const persona = pickPersona(request, stats, self);
    const variant = randomBytes(6).toString("hex");
    const fallback = fallbackTexts(request, stats, self, persona, variant);

    // 4. AI words (real gateway, or the mock fixture when MOCK_AI=1).
    let ai = null;
    if (safeBool(aiAvailable) || process.env.MOCK_AI === "1") {
      ai = await safe(() =>
        askJSON({
          system: WRAP_SYSTEM,
          prompt: buildWrapPrompt({ req: request, stats, self, persona }),
          maxTokens: 700,
          temperature: 0.8,
          kind: "wrap",
        })
      );
    }
    const texts = mergeTexts(ai, fallback, request.courses);

    const result = assembleWrap({ id: shortId(), req: request, stats, self, persona, texts, variant });

    // 5. Store by id, so the share link (/?w=<id>) opens exactly this Wrapped. Never fatal.
    await safe(() => saveWrap(result.id, result));

    return json(200, result);
  } catch (err) {
    console.error("[wrap] failed:", err && err.message);
    return errorResponse(err);
  }
};

// ---------------------------------------------------------------------------
// "Never crash" helpers
// ---------------------------------------------------------------------------
async function safe(fn) {
  try {
    const out = await fn();
    return out === undefined ? null : out;
  } catch (err) {
    console.warn("[wrap] optional step failed:", err && err.message);
    return null;
  }
}

function safeBool(fn) {
  try { return Boolean(fn()); } catch { return false; }
}

// 12 random URL-safe characters. Random (not a hash of the grades) so a
// share link can't be guessed from someone's courses.
function shortId() {
  return randomBytes(9).toString("base64url");
}

// ---------------------------------------------------------------------------
// Clean the AI output; anything unusable falls back to the deterministic text
// ---------------------------------------------------------------------------

// Words we never want in a kind, shareable recap, plus any comparison with
// other people (v3: only "You vs You").
const UNKIND = /\b(fail(ed|ure|ing|s)?|stupid|dumb|lazy|idiot|loser|pathetic|worthless|flunk(ed)?|disappoint\w*|mediocre)\b/i;
const OTHERS = /\b(other students|classmates|everyone else|than most|percentile|top \d+ ?%|rank(ed|ing)?)\b/i;

function okText(value, max) {
  const s = clip(value, max);
  return s && !UNKIND.test(s) && !OTHERS.test(s) ? s : null;
}

const norm = (s) => String(s || "").trim().toLowerCase();

function mergeTexts(ai, fb, courses) {
  if (!ai || typeof ai !== "object") return fb;
  const lower = courses.map((c) => norm(c.name));

  // Blurbs: accept an AI blurb only when it is clearly about THIS course
  // (same name, or no name given and the AI returned one per course in order).
  // This stops text about someone else's courses from leaking in.
  const aiBlurbs = Array.isArray(ai.blurbs) ? ai.blurbs : [];
  const blurbs = courses.map((c, i) => {
    let entry = aiBlurbs.find((b) => b && typeof b === "object" && norm(b.name) === lower[i]);
    if (!entry && aiBlurbs.length === courses.length) {
      const e = aiBlurbs[i];
      const n = e && typeof e === "object" ? norm(e.name) : "";
      if (typeof e === "string" || (e && (!n || n.includes(lower[i]) || lower[i].includes(n)))) entry = e;
    }
    const raw = typeof entry === "string" ? entry : entry && entry.blurb;
    return { name: c.name, blurb: okText(raw, LIMITS.blurb) || fb.blurbs[i].blurb };
  });

  // Awards: exactly 3; each must name one of the student's courses.
  const aiAwards = (Array.isArray(ai.awards) ? ai.awards : [])
    .filter((a) => a && typeof a === "object" && lower.includes(norm(a.course)));
  const awards = [0, 1, 2].map((i) => {
    const a = aiAwards[i];
    const f = fb.awards[i];
    if (!a) return f;
    const title = okText(a.title, LIMITS.awardTitle);
    const line = okText(a.line, LIMITS.awardLine);
    if (!title || !line) return f; // keep title + line from the same source
    return { title, course: courses[lower.indexOf(norm(a.course))].name, line, emoji: typeof a.emoji === "string" ? a.emoji : f.emoji };
  });

  // Fun facts: up to 3; top up from fallback.
  const facts = (Array.isArray(ai.funFacts) ? ai.funFacts : [])
    .map((f) => okText(f, LIMITS.funFact)).filter(Boolean).slice(0, LIMITS.funFacts);
  for (const f of fb.funFacts) if (facts.length < LIMITS.funFacts && !facts.includes(f)) facts.push(f);

  const m = ai.mood && typeof ai.mood === "object" ? ai.mood : {};
  return {
    personaLine: okText(ai.personaLine, LIMITS.personaLine) || fb.personaLine,
    blurbs,
    awards,
    roast: okText(ai.roast, LIMITS.roast) || fb.roast,
    funFacts: facts,
    prediction: okText(ai.prediction, LIMITS.prediction) || fb.prediction,
    mood: {
      color: typeof m.color === "string" && /^#[0-9a-f]{6}$/i.test(m.color.trim()) ? m.color.trim() : fb.mood.color,
      song: okText(m.song, LIMITS.song) || fb.mood.song,
    },
  };
}
