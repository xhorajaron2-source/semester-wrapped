// POST /api/read-grades
// ---------------------------------------------------------------------------
// The student uploads a screenshot of their grades. This function sends it to
// a cheap vision model through Netlify AI Gateway, asks for strict JSON, and
// then CHECKS that JSON in code before returning it (never trust an AI blindly).
//
// Response 200 = ReadResult (see CONTRACT.md §6):
//   { courses: [{ name, grade, hours, field }], absences, term,
//     gradeScale, confidence, warnings }
// Errors are always JSON: { error: code, message: human text }.
//
// Privacy: the screenshot is only held in memory for this one request. It is
// never logged, never stored, and the model is told to ignore names/IDs.
// ---------------------------------------------------------------------------

import { readJsonBody, rateLimit, json, errorResponse } from "./lib/guard.mjs";
import { askJSON, MODELS, aiAvailable } from "./lib/ai.mjs";
// v3: one shared field list (with emoji) for the whole app, browser included.
import { FIELDS as FIELD_LIST, normalizeField as toV3Field } from "../../shared/wrap-core.mjs";

// ---- Limits (small numbers protect our 300-credit free plan) --------------

// The client compresses to ~1.5 MB; we allow a bit more, then say "too large".
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // decoded image size
// base64 makes data ~4/3 bigger, plus a little JSON overhead.
const MAX_BODY_BYTES = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16 * 1024;
const RATE_PER_MINUTE = 6; // per IP; a real student needs 1-2 tries
const MAX_COURSES = 15; // a semester never has more; keeps the story short
const MAX_NAME_LENGTH = 60; // long names break the cards
const MAX_TOKENS = 600; // 15 courses of JSON fit easily in 600 tokens

// Only these image types are accepted (what browsers produce from canvas).
const DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

// A fixed list of fields (shared/wrap-core.mjs) so every course gets an emoji
// and the "You vs You" field counts line up. Free-text fields would never match.
const FIELDS = FIELD_LIST.map((f) => f.name);

const SCALES = ["percent", "letter", "ten", "gpa4", "other"];

// ---- Grade conversion tables (documented so the numbers are predictable) ---
// Letter grades -> percent (middle-to-upper part of each usual US band).
const LETTER_TO_PERCENT = {
  "A+": 98, A: 95, "A-": 91,
  "B+": 88, B: 85, "B-": 81,
  "C+": 78, C: 75, "C-": 71,
  "D+": 68, D: 65, "D-": 61,
  F: 50, E: 50,
};
// GPA 4.0 points -> percent. Same anchors as the letters above
// (4.0=A=95, 3.7=A-=91, 3.3=B+=88 ...). Values in between are interpolated.
const GPA4_POINTS = [
  [4.3, 98], [4.0, 95], [3.7, 91], [3.3, 88], [3.0, 85], [2.7, 81],
  [2.3, 78], [2.0, 75], [1.7, 71], [1.3, 68], [1.0, 65], [0.7, 61], [0.0, 50],
];

// ---- The vision prompt -----------------------------------------------------
// Kept in this file (CONTRACT §8). It is explicit about the JSON shape, the
// grade conversion and privacy, because cheap models follow clear rules best.
const SYSTEM_PROMPT = `You read screenshots of university grade reports and return STRICT JSON only (no markdown, no comments, no extra text).

PRIVACY (very important): Never output student names, student ID numbers, email addresses, photos, birth dates, addresses, teacher names or any other personal information. Ignore them completely. Only output course names, grades, hours, absences and the term.

If the image is NOT a list of courses with grades (for example a selfie, a meme, a timetable without grades, a blank page), return exactly: {"notGrades": true}

Otherwise return this JSON shape:
{
  "notGrades": false,
  "term": "Fall 2026" or null,
  "gradeScale": "percent" | "letter" | "ten" | "gpa4" | "other",
  "absences": integer total absences for the whole term, or null if not visible,
  "courses": [
    {
      "name": "course name as written, without course codes like CS101 unless that is the only name",
      "raw": "the grade exactly as shown, e.g. \\"A-\\", \\"8.5\\", \\"92\\", \\"3.7\\"",
      "grade": number 0-100 (converted, see rules) or null if unreadable,
      "hours": number of class hours for the term or null,
      "credits": number of credits/ECTS or null,
      "absences": absences for this course or null,
      "field": one of ${JSON.stringify(FIELDS)},
      "guessed": true if you were unsure about this grade, else false
    }
  ]
}

GRADE CONVERSION to "grade" (0-100):
- Percent (0-100): keep as is.
- Letter: A+=98, A=95, A-=91, B+=88, B=85, B-=81, C+=78, C=75, C-=71, D+=68, D=65, D-=61, F=50.
- Ten-point scale (1-10): multiply by 10 (8.5 -> 85).
- GPA 4.0 points: 4.0=95, 3.7=91, 3.3=88, 3.0=85, 2.7=81, 2.3=78, 2.0=75, 1.7=71, 1.3=68, 1.0=65, 0=50.
- Any other scale: convert as fairly as you can to 0-100, use gradeScale "other" and set "guessed": true.
- If a course has no final grade yet (in progress, pass/fail only), set grade null.

OTHER RULES:
- "hours": only if total hours/contact hours are visible. If only weekly hours are shown, multiply by 14 weeks. If only credits are shown, put them in "credits" and leave hours null.
- "absences": only if absences/attendance are visible. If attendance is shown as a percent, leave absences null.
- "field": pick the closest from the list (e.g. Calculus -> Mathematics, Java -> Computer Science, Ethics -> Philosophy, Anatomy -> Medicine & Health, Microeconomics -> Business & Economics, English B2 -> Literature & Languages, Life Drawing -> Arts & Design). Use "Other" if nothing fits.
- "term": the semester/term if visible (e.g. "Fall 2026", "Semester 1 2026/27"), otherwise null.
- At most ${MAX_COURSES} courses. Skip totals, averages and GPA summary rows.
- Never invent courses that are not in the image.`;

const USER_PROMPT =
  "Read the grades in this screenshot and return the JSON described in the instructions. JSON only.";

// ---- Small helpers ---------------------------------------------------------

/** Build a contract-shaped error Response. */
function fail(status, error, message) {
  return json(status, { error, message }, { "Cache-Control": "no-store" });
}

/** Turn "12", 12, "12.5h" into a finite number, anything else into null. */
function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = parseFloat(value.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/** Round to one decimal so "91.66666" doesn't show up on a story card. */
function round1(n) {
  return Math.round(n * 10) / 10;
}

/** GPA points -> percent using the table above (linear in between). */
function gpaToPercent(points) {
  const p = clamp(points, 0, 4.3);
  for (let i = 0; i < GPA4_POINTS.length - 1; i++) {
    const [hiP, hiPct] = GPA4_POINTS[i];
    const [loP, loPct] = GPA4_POINTS[i + 1];
    if (p <= hiP && p >= loP) {
      return loPct + ((p - loP) / (hiP - loP)) * (hiPct - loPct);
    }
  }
  return 50;
}

/**
 * Backup conversion in code: if the model gave us the raw grade but no
 * number (or a weird number), we convert it ourselves with the same tables.
 * Returns a number or null.
 */
function convertRaw(raw, scale) {
  if (raw == null) return null;
  const text = String(raw).trim().toUpperCase();
  if (LETTER_TO_PERCENT[text] != null) return LETTER_TO_PERCENT[text];
  const n = toNumber(text);
  if (n == null) return null;
  if (scale === "gpa4" && n <= 4.3) return gpaToPercent(n);
  if (scale === "ten" && n <= 10) return n * 10;
  if (scale === "percent" && n <= 100) return n;
  return null; // unknown scale: let the student fix it on the confirm screen
}

/** Does this "course name" actually look like personal data? Then drop it. */
function looksPersonal(name) {
  return (
    /@/.test(name) || // email address
    /^[\s#:A-Z-]*\d[\d\s/-]{4,}$/i.test(name) || // student ID / phone / date
    /\b(student\s*(id|no|number)|matr|name\s*:)/i.test(name)
  );
}

/**
 * Map the model's field to the shared v3 list (handles old names like
 * "Programming"). If it's missing or unknown, guess from the course name
 * ("Intro to Ethics" -> Philosophy); "Other" if nothing fits.
 */
function normalizeField(field, courseName) {
  const f = toV3Field(typeof field === "string" ? field : "");
  return f === "Other" ? toV3Field(courseName) : f;
}

/**
 * Check and clean whatever the AI returned so the front end can rely on it.
 * Returns a ReadResult, or null if there are no usable courses.
 */
function cleanResult(ai) {
  const warnings = [];
  let lowConfidence = false;

  const gradeScale = SCALES.includes(ai?.gradeScale) ? ai.gradeScale : "other";
  const list = Array.isArray(ai?.courses) ? ai.courses : [];

  const courses = [];
  const seen = new Set(); // avoid the same course twice (models sometimes repeat rows)
  let summedAbsences = 0;
  let anyCourseAbsences = false;
  let anyCreditsOnly = false;

  for (const c of list) {
    if (courses.length >= MAX_COURSES) {
      warnings.push(`We only kept the first ${MAX_COURSES} courses`);
      break;
    }
    if (!c || typeof c !== "object") continue;

    // Name: required, trimmed, short, not personal data.
    let name = typeof c.name === "string" ? c.name.replace(/\s+/g, " ").trim() : "";
    if (!name || looksPersonal(name)) continue;
    if (name.length > MAX_NAME_LENGTH) name = name.slice(0, MAX_NAME_LENGTH - 1).trimEnd() + "…";
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    // Grade: prefer the model's number, fall back to our own conversion.
    let grade = toNumber(c.grade);
    if (grade == null || grade < 0 || grade > 100) {
      const backup = convertRaw(c.raw, gradeScale);
      if (backup != null) grade = backup;
      else if (grade != null) grade = clamp(grade, 0, 100);
    }
    if (grade == null) lowConfidence = true;
    else grade = round1(clamp(grade, 0, 100));
    if (c.guessed === true) lowConfidence = true;

    // Hours: optional, must be a sensible number for one term.
    let hours = toNumber(c.hours);
    if (hours != null && (hours <= 0 || hours > 500)) hours = null;
    if (hours != null) hours = Math.round(hours);
    if (hours == null && toNumber(c.credits) != null) anyCreditsOnly = true;

    // Per-course absences are summed in case there's no overall total.
    const abs = toNumber(c.absences);
    if (abs != null && abs >= 0 && abs < 500) {
      summedAbsences += abs;
      anyCourseAbsences = true;
    }

    courses.push({ name, grade, hours, field: normalizeField(c.field, name) });
  }

  if (courses.length === 0) return null;

  // Overall absences: the model's total, else the per-course sum, else null.
  let absences = toNumber(ai?.absences);
  if (absences == null && anyCourseAbsences) absences = summedAbsences;
  if (absences != null) absences = absences >= 0 && absences < 1000 ? Math.round(absences) : null;

  // Term: short free text or null.
  let term = typeof ai?.term === "string" ? ai.term.replace(/\s+/g, " ").trim() : "";
  term = term ? term.slice(0, 40) : null;

  // Friendly warnings the confirm screen shows ("Is this right?").
  const missingGrades = courses.filter((c) => c.grade == null).length;
  if (missingGrades) {
    warnings.push(
      missingGrades === 1
        ? "We couldn't read one grade. Please type it in."
        : `We couldn't read ${missingGrades} grades. Please type them in.`
    );
  }
  if (courses.every((c) => c.hours == null)) {
    warnings.push(
      anyCreditsOnly
        ? "We saw credits but no class hours. Add hours if you know them."
        : "Hours were not visible. Add them if you know them."
    );
  }
  if (gradeScale !== "percent") {
    warnings.push(`Your grades were converted to a 0–100 scale (original: ${scaleLabel(gradeScale)}).`);
  }
  if (lowConfidence && !missingGrades) {
    warnings.push("Some grades were hard to read. Please double-check them.");
  }

  return {
    courses,
    absences,
    term,
    gradeScale,
    confidence: lowConfidence || gradeScale === "other" ? "low" : "high",
    warnings,
  };
}

function scaleLabel(scale) {
  return { letter: "letter grades", ten: "10-point scale", gpa4: "4.0 GPA scale", other: "an unusual scale" }[scale] || scale;
}

// ---- The function ----------------------------------------------------------

export default async (req, context) => {
  try {
    // Only POST makes sense here (we receive an image).
    if (req.method !== "POST") {
      return fail(405, "bad_request", "Please send a POST request with your screenshot.");
    }

    // Rate limit first: it is the cheapest check and protects our AI credits.
    if (!rateLimit(req, context, { key: "read-grades", perMinute: RATE_PER_MINUTE })) {
      return fail(429, "rate_limited", "Whoa, that's a lot of screenshots! Wait a minute and try again, or try the sample.");
    }

    // Parse the body with a size cap (throws GuardError -> errorResponse below).
    const body = await readJsonBody(req, { maxBytes: MAX_BODY_BYTES });

    // Samples never cost AI credits: the front end shows a precomputed result.
    if (body?.sample === true) {
      return fail(400, "bad_request", "The samples are loaded in your browser (data/samples/<key>-read.json), not by this API.");
    }

    // Validate the image data URL: type, base64 shape, size, and real image bytes.
    const image = typeof body?.image === "string" ? body.image.trim() : "";
    const match = DATA_URL_RE.exec(image);
    if (!match) {
      return fail(400, "bad_request", "Please upload a JPG, PNG or WebP screenshot of your grades.");
    }
    const base64 = match[2];
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    const decodedBytes = (base64.length * 3) / 4 - padding;
    if (decodedBytes > MAX_IMAGE_BYTES) {
      return fail(413, "too_large", "That image is too big. Try a smaller screenshot (under 2 MB).");
    }
    if (decodedBytes < 100 || !hasImageMagicBytes(base64)) {
      return fail(400, "bad_request", "That file doesn't look like a real image. Try another screenshot.");
    }

    // No AI Gateway (e.g. before the first production deploy)? Say so kindly.
    // MOCK_AI=1 is allowed through: ai.mjs then answers with a fixture.
    if (!aiAvailable() && process.env.MOCK_AI !== "1") {
      return fail(503, "ai_unavailable", "Our grade reader is taking a nap right now. Try the sample screenshot instead!");
    }

    // One AI call, low temperature (we want facts, not creativity), small output.
    let ai;
    try {
      ai = await askJSON({
        system: SYSTEM_PROMPT,
        prompt: USER_PROMPT,
        imageDataUrl: image,
        maxTokens: MAX_TOKENS,
        temperature: 0,
        kind: "read",
      });
    } catch (err) {
      // Timeouts, gateway errors, credit limits, unparseable JSON...
      // Log only the reason, never the image (privacy).
      console.error("read-grades: AI call failed:", MODELS?.vision, err?.message || err);
      return fail(503, "ai_unavailable", "We couldn't read your screenshot right now. Please try again in a moment, or try the sample.");
    }

    if (!ai || typeof ai !== "object" || ai.notGrades === true) {
      return notGrades();
    }

    const result = cleanResult(ai);
    if (!result) return notGrades();

    return json(200, result, { "Cache-Control": "no-store" });
  } catch (err) {
    // GuardError (bad_request / too_large) and anything unexpected.
    if (!err?.code) console.error("read-grades: unexpected error:", err?.message || err);
    return errorResponse(err);
  }
};

function notGrades() {
  return fail(422, "not_grades", "Hmm, we couldn't find any grades in that picture. Try a screenshot of your grade list, or try the sample.");
}

/**
 * Check the first bytes of the file: real JPEG/PNG/WebP files start with a
 * known "signature". This stops someone from sending random text as an image
 * (which would still cost us AI credits).
 */
function hasImageMagicBytes(base64) {
  const head = Buffer.from(base64.slice(0, 24), "base64");
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng = head[0] === 0x89 && head.toString("latin1", 1, 4) === "PNG";
  const isWebp = head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP";
  return isJpeg || isPng || isWebp;
}

// Netlify Functions v2: this file answers at /api/read-grades.
export const config = { path: "/api/read-grades" };
