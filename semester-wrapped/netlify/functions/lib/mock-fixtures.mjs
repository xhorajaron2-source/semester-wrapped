// mock-fixtures.mjs: canned AI answers for mock mode (v3).
//
// Why this file exists: the AI Gateway only works after the first production
// deploy, and every real call costs credits. lib/ai.mjs returns these objects
// instead of calling the AI when MOCK_AI=1 or when the gateway env vars are
// missing, so the functions keep working during development.
//
// IMPORTANT: these are the RAW model answers (what the prompts ask the AI to
// return), NOT the final API responses. The functions still clean them up:
//   "read" -> shape asked for by SYSTEM_PROMPT in read-grades.mjs
//             (notGrades, raw, credits, guessed...); cleanResult() turns it
//             into a ReadResult.
//   "wrap" -> shape asked for by WRAP_SYSTEM in lib/prompts.mjs (v3):
//             personaLine, blurbs, awards (with emoji), roast, funFacts,
//             prediction, mood. The persona itself, stats, "You vs You" and
//             the id are added in code (shared/wrap-core.mjs).
// The courses match data/samples/software-read.json. wrap.mjs only accepts
// blurbs/awards whose course names match the request, so for any other
// courses (philosophy, nursing...) the field-aware fallback text is used —
// the mock never shows software jokes on someone else's courses. The
// roast/funFacts/prediction/mood below are deliberately field-neutral.
//
// This file has NO Node-only imports, so browser test pages can import it.

export const MOCK_READ = {
  notGrades: false,
  term: "Fall 2026",
  gradeScale: "percent",
  absences: 7,
  courses: [
    { name: "Programming Fundamentals", raw: "94", grade: 94, hours: 60, credits: null, absences: null, field: "Computer Science", guessed: false },
    { name: "Calculus I", raw: "88", grade: 88, hours: 56, credits: null, absences: null, field: "Mathematics", guessed: false },
    { name: "Discrete Mathematics", raw: "91", grade: 91, hours: 42, credits: null, absences: null, field: "Mathematics", guessed: false },
    { name: "Introduction to Software Engineering", raw: "96", grade: 96, hours: 42, credits: null, absences: null, field: "Computer Science", guessed: false },
    { name: "Computer Organization", raw: "85", grade: 85, hours: 45, credits: null, absences: null, field: "Computer Science", guessed: false },
    { name: "Academic Writing", raw: "82", grade: 82, hours: 28, credits: null, absences: null, field: "Literature & Languages", guessed: false },
  ],
};

export const MOCK_WRAP_AI = {
  personaLine: "You made this semester yours, one good habit at a time.",
  blurbs: [
    { name: "Programming Fundamentals", blurb: "60 hours, one 94, and a variable named 'thing2' you refuse to explain." },
    { name: "Calculus I", blurb: "You took the derivative of your stress and it trended down by finals." },
    { name: "Discrete Mathematics", blurb: "You were there for every single 'it is trivial to show that…'." },
    { name: "Introduction to Software Engineering", blurb: "Your best grade came from the course about planning. The plan: be brilliant." },
    { name: "Computer Organization", blurb: "You now know what a CPU does with every bit, and the bits respect you back." },
    { name: "Academic Writing", blurb: "Strong arguments, stronger bullet points. Draft 2.0 will shine." },
  ],
  awards: [
    { title: "Most Likely To Name A File final_FINAL_v3", course: "Programming Fundamentals", line: "A 94 and a folder only you can navigate.", emoji: "💾" },
    { title: "Proof Enjoyer Of The Year", course: "Discrete Mathematics", line: "You showed up for every lemma like it owed you money.", emoji: "📐" },
    // "Academic Writing" also appears in other samples, so keep this one field-neutral.
    { title: "Most Likely To Rewrite The Intro Twice", course: "Academic Writing", line: "Clear, calm, convincing. Worth every draft.", emoji: "📝" },
  ],
  roast: "Your study snacks deserve their own thank-you note this semester.",
  funFacts: [
    "You kept a weekly routine going for a whole semester. That's a real skill.",
  ],
  prediction: "Next semester you'll find a new favorite course on day one.",
  mood: { color: "#7B2CBF", song: "Finals Week Lo-Fi Mix" },
};

// Returns a fresh copy so callers can mutate the result safely.
// Unknown kinds return null; ai.mjs turns that into an "ai_unavailable" error.
export function getFixture(kind) {
  const src = kind === "read" ? MOCK_READ : kind === "wrap" ? MOCK_WRAP_AI : null;
  return src ? JSON.parse(JSON.stringify(src)) : null;
}
