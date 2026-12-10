// shared/wrap-core.mjs — the deterministic heart of Semester Wrapped (v3).
//
// Why one shared file? The same rules must give the same answer everywhere:
//   - netlify/functions/wrap.mjs (the real API) imports it,
//   - the browser's practice/mock mode imports /shared/wrap-core.mjs,
//   - the sample files are checked against it.
// So this file is PURE: no imports, no Node APIs (no Buffer, no crypto,
// no process). Same input -> same output, in the browser and on Netlify.
//
// What lives here: the list of fields (with emoji), the personas and their
// rules, request validation, the stats math, "You vs You", kind fallback texts
// (used when the AI is off or returns something unusable), and the final
// WrapResult assembly. The AI never decides numbers or the persona; it only
// writes short sentences for a persona that this file already picked.

// ---------------------------------------------------------------------------
// Text limits (prompts.mjs tells the AI the same numbers; we clip anyway)
// ---------------------------------------------------------------------------
export const LIMITS = {
  courseName: 60,
  term: 40,
  personaLine: 120,
  blurb: 110,
  awardTitle: 50,
  awardLine: 80,
  roast: 140,
  funFact: 110,
  funFacts: 3,
  prediction: 130,
  song: 50,
};

const DEFAULT_HOURS_PER_COURSE = 32;
const DEFAULT_COLOR = "#E41E20";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const round1 = (n) => Math.round(n * 10) / 10;

// FNV-1a 32-bit hash: tiny, fast, works the same in every JS engine.
function fnv(text, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Stable "random" choice: the same seed always picks the same item,
// so a fallback text doesn't change every time the page reloads.
function pick(list, seed) {
  if (!list || !list.length) return "";
  return list[fnv(seed) % list.length];
}

// Short deterministic id (base36), e.g. for mock results and samples.
export function stableId(text) {
  const a = fnv(text).toString(36);
  const b = fnv(text, 0x9e3779b9).toString(36);
  return (a + b).slice(0, 10).padEnd(6, "0");
}

// One clean line: no control characters, single spaces, trimmed.
function cleanText(value, max) {
  if (typeof value !== "string") return null;
  const s = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

// Cuts a sentence to max chars at a word boundary and adds "…".
export function clip(value, max) {
  if (typeof value !== "string") return null;
  const s = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, "") + "…";
}

function toNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value.trim().replace(",", "."));
  return NaN;
}

// Error shape the API turns into a 400: { code: "bad_request", message }.
function badRequest(message) {
  const err = new Error(message);
  err.code = "bad_request";
  err.name = "WrapRequestError";
  return err;
}

// ---------------------------------------------------------------------------
// 1. Fields (shared vocabulary, with emoji and a mood color)
// ---------------------------------------------------------------------------
export const FIELDS = [
  { name: "Mathematics", emoji: "📐", color: "#2D6BFF" },
  { name: "Computer Science", emoji: "💻", color: "#7B2CBF" },
  { name: "Engineering", emoji: "⚙️", color: "#F28C28" },
  { name: "Physics", emoji: "🔭", color: "#3A86FF" },
  { name: "Chemistry", emoji: "🧪", color: "#14B86A" },
  { name: "Biology", emoji: "🧬", color: "#2BB673" },
  { name: "Medicine & Health", emoji: "🩺", color: "#00A6A6" },
  { name: "Psychology", emoji: "🧠", color: "#E05297" },
  { name: "Philosophy", emoji: "🏛️", color: "#B5179E" },
  { name: "History", emoji: "📜", color: "#A0522D" },
  { name: "Literature & Languages", emoji: "📚", color: "#8E44AD" },
  { name: "Law", emoji: "⚖️", color: "#34495E" },
  { name: "Business & Economics", emoji: "📈", color: "#F2A900" },
  { name: "Social Sciences", emoji: "🌍", color: "#1ABC9C" },
  { name: "Education", emoji: "🍎", color: "#E74C3C" },
  { name: "Arts & Design", emoji: "🎨", color: "#FF4FA3" },
  { name: "Music", emoji: "🎵", color: "#FF6B35" },
  { name: "Sports", emoji: "⚽", color: "#27AE60" },
  { name: "Other", emoji: "✨", color: "#E41E20" },
];
const FIELD_BY_LOWER = new Map(FIELDS.map((f) => [f.name.toLowerCase(), f]));

// Old (v1/v2) names and common synonyms -> v3 names.
const FIELD_ALIASES = {
  programming: "Computer Science", "software engineering": "Computer Science", informatics: "Computer Science",
  cs: "Computer Science", it: "Computer Science",
  medicine: "Medicine & Health", health: "Medicine & Health", nursing: "Medicine & Health",
  economics: "Business & Economics", business: "Business & Economics", finance: "Business & Economics",
  languages: "Literature & Languages", literature: "Literature & Languages", language: "Literature & Languages",
  writing: "Literature & Languages", english: "Literature & Languages",
  arts: "Arts & Design", art: "Arts & Design", design: "Arts & Design",
  math: "Mathematics", maths: "Mathematics", sport: "Sports",
};

// Keyword guesses, checked in THIS order (first match wins), so e.g.
// "Sports Medicine" -> Sports, "Music History" -> Music, "Business Law" -> Law.
const FIELD_KEYWORDS = [
  ["Music", /music|piano|guitar|violin|choir|orchestra|harmony|composition|\bsing(ing)?\b|vocal/i],
  ["Sports", /sport|physical ed|fitness|athlet|football|basketball|swim|kinesi|exercise/i],
  ["Medicine & Health", /medic|nurs|health|anatom|physiolog|pharma|clinic|patho|surg|dental|nutrition|midwif|\bcare\b|epidemi/i],
  ["Psychology", /psycholog|neuro|cognit|behavio/i],
  ["Computer Science", /comput|program|software|coding|algorithm|data struct|data science|database|web dev|network|informati|machine learn|artificial intel|cyber|\bjava\b|python/i],
  ["Mathematics", /math|calcul|algebra|statist|geometr|discrete|probab|trigon|\blinear\b/i],
  ["Physics", /physic|astro|quantum|optic/i],
  ["Engineering", /engineer|mechanic|electr|circuit|thermo|robot|\bcivil\b/i],
  ["Chemistry", /chemi/i],
  ["Biology", /biolog|genet|ecolog|botan|zoolog|\bcell/i],
  ["Philosophy", /philosoph|ethic|\blogic\b|metaphys|epistem|aesthetic/i],
  ["History", /histor|ancient|mediev|archaeolog|civili[sz]ation/i],
  ["Law", /\blaw\b|legal|jurisprud|constitution|contract|\btort/i],
  ["Business & Economics", /business|econom|financ|account|marketing|manag|entrepreneur|commerce|banking/i],
  ["Education", /educat|teach|pedagog|didactic|curricul/i],
  ["Literature & Languages", /literat|english|spanish|french|german|italian|chinese|japanese|arabic|latin|greek|albanian|language|linguist|writing|poetry|rhetoric|grammar/i],
  ["Arts & Design", /\barts?\b|design|drawing|paint|sculpt|photo|film|theat|architect|illustrat|graphic|fashion|animation/i],
  ["Social Sciences", /sociolog|politic|anthropolog|geograph|international|social|communication|media|journalism/i],
];

// Any string -> one of the FIELDS names. Unknown -> "Other".
// Works on a field name ("Programming") AND on a course name ("Intro to Ethics").
export function normalizeField(name) {
  if (typeof name !== "string") return "Other";
  const s = name.replace(/\s+/g, " ").trim();
  if (!s) return "Other";
  const lower = s.toLowerCase();
  const exact = FIELD_BY_LOWER.get(lower) || FIELD_BY_LOWER.get(lower.replace(/\band\b/g, "&"));
  if (exact) return exact.name;
  if (FIELD_ALIASES[lower]) return FIELD_ALIASES[lower];
  for (const [field, re] of FIELD_KEYWORDS) if (re.test(s)) return field;
  return "Other";
}

export function fieldEmoji(name) {
  const f = FIELD_BY_LOWER.get(String(normalizeField(name)).toLowerCase());
  return f ? f.emoji : "✨";
}

function fieldColor(name) {
  const f = FIELD_BY_LOWER.get(String(normalizeField(name)).toLowerCase());
  return f ? f.color : DEFAULT_COLOR;
}

// ---------------------------------------------------------------------------
// 2. Personas (CHANGES-v3 §2). One simple, positive word each.
// ---------------------------------------------------------------------------
export const STUDY_STYLES = {
  early: { key: "earlybird", word: "Early Bird", emoji: "🌅", spirit: "done before the coffee got cold" },
  night: { key: "nightowl", word: "Night Owl", emoji: "🦉", spirit: "best ideas after midnight" },
  "last-minute": { key: "procrastinator", word: "Procrastinator", emoji: "⏰", spirit: "deadlines are your adrenaline, and it still worked" },
  steady: { key: "planner", word: "Planner", emoji: "🗓️", spirit: "a little every day, no drama" },
};

export const PERSONAS = {
  mastermind: { word: "Mastermind", emoji: "🧠", spirit: "makes hard things look calm" },
  perfectionist: { word: "Perfectionist", emoji: "💎", spirit: "no weak spots, every course done with care" },
  nerd: { word: "Nerd", emoji: "🤓", spirit: "loves learning, and it shows" },
  specialist: { word: "Specialist", emoji: "🎯", spirit: "one subject is clearly your thing" },
  comeback: { word: "Comeback Kid", emoji: "🔥", spirit: "rises up when it counts" },
  natural: { word: "Natural", emoji: "🌊", spirit: "makes it look easy" },
  explorer: { word: "Explorer", emoji: "🧭", spirit: "curious about everything, tried a bit of it all" },
  allrounder: { word: "All-Rounder", emoji: "⚖️", spirit: "good at a bit of everything" },
  grinder: { word: "Grinder", emoji: "💪", spirit: "shows up, every single time" },
  fighter: { word: "Fighter", emoji: "🥊", spirit: "kept going when it was hard, and that's the real flex" },
  dreamer: { word: "Dreamer", emoji: "✨", spirit: "big ideas, your own pace" },
};

// ---------------------------------------------------------------------------
// 3. validateRequest(raw) -> clean WrapRequest (throws { code, message })
// ---------------------------------------------------------------------------
function optionalNumber(value, min, max, label) {
  if (value === null || value === undefined || value === "") return null;
  const n = toNumber(value);
  if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`${label} must be between ${min} and ${max}.`);
  return Math.round(n);
}

export function validateRequest(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw badRequest("Send your courses as JSON.");
  const list = raw.courses;
  if (!Array.isArray(list) || list.length < 1) throw badRequest("Add at least one course.");
  if (list.length > 15) throw badRequest("That's more than 15 courses. Keep your top 15.");

  const courses = list.map((c, i) => {
    c = c && typeof c === "object" ? c : {};
    const label = `Course ${i + 1}`;
    const name = cleanText(c.name, LIMITS.courseName);
    if (!name) throw badRequest(`${label} needs a name.`);
    const grade = toNumber(c.grade);
    if (!Number.isFinite(grade) || grade < 0 || grade > 100) {
      throw badRequest(`${label} (${name}) needs a grade between 0 and 100.`);
    }
    const hours = optionalNumber(c.hours, 0, 500, `${label} (${name}) hours`);
    // Field: use the given one; if it's missing or unknown, guess from the course name.
    let field = normalizeField(typeof c.field === "string" ? c.field : "");
    if (field === "Other") field = normalizeField(name);
    return { name, grade: round1(grade), hours, field };
  });

  const absences = optionalNumber(raw.absences, 0, 200, "Absences");
  const studyStyle = typeof raw.studyStyle === "string" && STUDY_STYLES[raw.studyStyle] ? raw.studyStyle : null;

  return {
    courses,
    absences,
    term: cleanText(raw.term, LIMITS.term),
    studyStyle,
    sample: raw.sample === true,
  };
}

// ---------------------------------------------------------------------------
// 4. computeStats(req) -> stats (pure math, no AI)
// ---------------------------------------------------------------------------
export function computeStats(req) {
  const courses = req.courses;
  const average = round1(courses.reduce((s, c) => s + c.grade, 0) / courses.length);

  let hours = 0;
  let hoursEstimated = false;
  for (const c of courses) {
    if (c.hours === null || c.hours === undefined) {
      hours += DEFAULT_HOURS_PER_COURSE;
      hoursEstimated = true;
    } else hours += c.hours;
  }

  // Attendance % = (hours - absences) / hours. Unknown without absences.
  let attendance = null;
  if (req.absences !== null && req.absences !== undefined && hours > 0) {
    attendance = round1(Math.max(0, Math.min(100, ((hours - req.absences) / hours) * 100)));
  }

  // First course wins ties, so the result is stable.
  let top = courses[0];
  let lowest = courses[0];
  for (const c of courses) {
    if (c.grade > top.grade) top = c;
    if (c.grade < lowest.grade) lowest = c;
  }

  return {
    average,
    hours,
    hoursEstimated,
    attendance,
    courseCount: courses.length,
    top: { name: top.name, grade: top.grade },
    lowest: { name: lowest.name, grade: lowest.grade },
  };
}

// ---------------------------------------------------------------------------
// 5. computeSelf(req, stats) -> "You vs You" (no other students, ever)
// ---------------------------------------------------------------------------
export function computeSelf(req, stats) {
  const gap = round1(stats.top.grade - stats.lowest.grade);
  const aboveAverage = req.courses.filter((c) => c.grade > stats.average).length;
  const consistency = gap <= 8 ? "steady" : gap <= 18 ? "balanced" : "spiky";

  const counts = new Map(); // keeps first-seen order for ties
  for (const c of req.courses) {
    const f = c.field || "Other";
    counts.set(f, (counts.get(f) || 0) + 1);
  }
  const order = [...counts.keys()];
  const fieldCounts = [...counts.entries()]
    .map(([field, count]) => ({ field, count }))
    .sort((a, b) =>
      b.count - a.count || order.indexOf(a.field) - order.indexOf(b.field)); // ties: first appearance

  return {
    gap,
    aboveAverage,
    consistency,
    fieldsCount: fieldCounts.length,
    topField: fieldCounts.length ? fieldCounts[0].field : "Other",
    fieldCounts,
  };
}

// ---------------------------------------------------------------------------
// 6. pickPersona(req, stats, self) -> { key, word, title, emoji, badge }
// ---------------------------------------------------------------------------
function gradePersonaKey(stats, self) {
  const avg = stats.average;
  const best = stats.top.grade;
  const low = stats.lowest.grade;
  const spread = best - low;
  const att = stats.attendance;
  if (avg >= 93) return "mastermind";
  if (low >= 88 && spread <= 6) return "perfectionist";
  if (avg >= 88) return "nerd";
  if (best - avg >= 10) return "specialist";
  if (spread >= 20 && best >= 85) return "comeback";
  if (att !== null && att < 85 && avg >= 80) return "natural";
  if (self.fieldsCount >= 4) return "explorer";
  if (spread <= 10) return "allrounder";
  if (att !== null && att >= 95) return "grinder";
  if (avg < 70) return "fighter";
  return "dreamer";
}

export function pickPersona(req, stats, self) {
  const gKey = gradePersonaKey(stats, self);
  const g = PERSONAS[gKey];
  const style = req.studyStyle ? STUDY_STYLES[req.studyStyle] : null;
  if (style) {
    return {
      key: style.key,
      word: style.word,
      title: "The " + style.word,
      emoji: style.emoji,
      badge: { key: gKey, word: g.word, emoji: g.emoji },
    };
  }
  return { key: gKey, word: g.word, title: "The " + g.word, emoji: g.emoji, badge: null };
}

// Spirit of any persona key (study style or grade persona), for prompts.
export function personaSpirit(key) {
  if (PERSONAS[key]) return PERSONAS[key].spirit;
  const s = Object.values(STUDY_STYLES).find((x) => x.key === key);
  return s ? s.spirit : PERSONAS.dreamer.spirit;
}

// ---------------------------------------------------------------------------
// 7. fallbackTexts — kind, field-aware texts without any AI
// ---------------------------------------------------------------------------
// Per field: short quips (course blurbs / award lines), an award title,
// made-up songs and next-semester ideas. All positive, simple English.
const FLAVOR = {
  "Mathematics": { quips: ["Numbers behave when you're in the room.", "You saw patterns where others saw homework.", "Proofs, problems, and a calm brain."], award: "Most Likely To Find X", songs: ["Proof By Moonlight", "Sweet Little Integral"], next: ["a problem set that feels easy for once", "a proof you'll want to frame"] },
  "Computer Science": { quips: ["You and the bugs reached an understanding.", "Logic first, snacks second.", "You turned errors into lessons, line by line."], award: "Most Likely To Fix It In One Line", songs: ["Hello, World (Acoustic)", "Compile Me Gently"], next: ["code that works on the first try (once)", "a side project that actually ships"] },
  "Engineering": { quips: ["You build things that hold up.", "Measure twice, ace once.", "Problems came in, solutions went out."], award: "Most Likely To Fix The Printer", songs: ["Load-Bearing Love Song", "Torque Of The Town"], next: ["a design that works better than the plan", "a project everyone wants to copy"] },
  "Physics": { quips: ["You asked the universe questions and it answered.", "Gravity kept you grounded, curiosity kept you up.", "Forces, waves, and a very patient you."], award: "Most Likely To Explain Rainbows", songs: ["Escape Velocity", "Quantum Of Coffee"], next: ["an experiment that finally behaves", "one big \"aha\" moment"] },
  "Chemistry": { quips: ["Good reactions all semester.", "You mixed focus and patience. Great formula.", "Nothing exploded. Big win."], award: "Best Lab Coat Energy", songs: ["Catalyst (Radio Edit)", "Bonding Season"], next: ["a lab result that matches the textbook", "a reaction that goes exactly to plan"] },
  "Biology": { quips: ["Life sciences, lively student.", "Cells, systems, and a lot of curiosity.", "You learned how life works and kept yours going too."], award: "Most Likely To Name The Lab Plant", songs: ["Mitochondria Mixtape", "Evolve With Me"], next: ["a field trip story worth telling", "one fact you'll share at every dinner"] },
  "Medicine & Health": { quips: ["Learning to care for people. That's a big deal.", "Long days, steady hands, big heart.", "Future patients are lucky already."], award: "Calmest Hands In The Room", songs: ["Steady Pulse", "Night Shift Lullaby"], next: ["a placement where everything clicks", "someone saying \"you were so kind\""] },
  "Psychology": { quips: ["You now know why people procrastinate. Including you.", "Minds, behavior, and a lot of good questions.", "You read people (and papers) really well."], award: "Most Likely To Analyze The Group Chat", songs: ["Inner Voice (Remix)", "Cognitive Sunshine"], next: ["a study that explains your roommate", "one theory you'll quote forever"] },
  "Philosophy": { quips: ["Big questions, calm answers.", "You argued well, and kindly.", "Thinking was your workout this semester."], award: "Most Likely To Ask \"But Why?\"", songs: ["Question Everything (Slowly)", "The Cave Was Cozy"], next: ["an essay you're proud to reread", "a debate you win with a smile"] },
  "History": { quips: ["You traveled through centuries without leaving your desk.", "Dates, stories, and why it all matters.", "The past made sense in your hands."], award: "Best Time Traveler", songs: ["Ancient Rhythms", "Footnotes In The Dark"], next: ["a source that changes your mind", "a story from the past you can't stop telling"] },
  "Literature & Languages": { quips: ["Words were on your side.", "Every page made you sharper.", "You found the right word when it mattered."], award: "Most Likely To Fix Grammar (Nicely)", songs: ["Between The Lines", "Chapter Two Feelings"], next: ["a book that becomes your favorite", "an essay that almost writes itself"] },
  "Law": { quips: ["You built your case, point by point.", "Rules, reasons, and a sharp mind.", "Objection? Overruled. You did great."], award: "Most Persuasive In The Room", songs: ["Order In The Heart", "Closing Argument"], next: ["a case you can explain in one sentence", "a debate win nobody saw coming"] },
  "Business & Economics": { quips: ["Smart choices, good returns.", "You read the market and the syllabus.", "Supply of effort: high. Demand: met."], award: "Best Return On Investment", songs: ["Bull Market Heart", "Supply, Demand, Dance"], next: ["an idea worth pitching", "a plan that pays off"] },
  "Social Sciences": { quips: ["You studied how the world fits together.", "Big systems, curious mind.", "You asked how society works and found answers."], award: "Most Likely To Start A Good Debate", songs: ["Common Ground", "Field Notes"], next: ["a project that changes how you see your city", "a question nobody else thought to ask"] },
  "Education": { quips: ["Learning to teach, and teaching yourself too.", "Future students will be lucky.", "Patience: unlocked."], award: "Future Favorite Teacher", songs: ["Lesson Plan Love", "Chalk Dust Daydream"], next: ["a lesson that goes perfectly", "the moment someone finally gets it, thanks to you"] },
  "Arts & Design": { quips: ["You made things that weren't there before.", "Bold ideas, steady hands.", "Your sketchbook had a great semester too."], award: "Most Original Idea", songs: ["Color Outside The Lines", "Blank Canvas Blues"], next: ["a piece you'll want to show everyone", "an idea that becomes your style"] },
  "Music": { quips: ["You practiced until it sounded easy.", "Good rhythm, all semester.", "Hours of practice, one great sound."], award: "Most Likely To Hum During Exams", songs: ["Practice Room Anthem", "Key Change Season"], next: ["a performance that gives you goosebumps", "a piece you finally nail"] },
  "Sports": { quips: ["Training paid off.", "Strong body, stronger habits.", "You kept moving and kept learning."], award: "Most Energy Per Hour", songs: ["Extra Time", "Warm-Up Song"], next: ["a new personal best", "a team moment you'll remember"] },
  "Other": { quips: ["You made this course your own.", "Curious, steady, and good at it.", "One more thing you know now."], award: "Most Likely To Become A Story", songs: ["Syllabus Week Forever", "Office Hours (Extended Mix)"], next: ["a course that surprises you", "one new thing you love"] },
};
const flavorOf = (field) => FLAVOR[field] || FLAVOR.Other;

// Persona lines: a few templates per persona; numbers come from stats.
// "A 95" but "An 88" / "An 11" / "An 18": English says these numbers starting with a vowel sound.
function aNum(n) {
  const s = String(n);
  return /^8|^1[18](\.|$)/.test(s) ? `An ${s}` : `A ${s}`;
}

function personaLines(key, stats, self) {
  const avg = stats.average;
  const top = stats.top;
  const low = stats.lowest.grade;
  switch (key) {
    case "earlybird": return ["Done before the coffee got cold. Every single week.", "You finish early, then enjoy the calm. Smart move."];
    case "nightowl": return ["Your best ideas showed up after midnight, and they were good.", "The moon saw you study. It was impressed."];
    case "procrastinator": return ["Deadlines are your adrenaline, and it still worked.", "Last minute? Sure. Still got it done, every time."];
    case "planner": return ["A little every day, no drama. It paid off.", "You had a plan and you stuck to it. Calm wins."];
    case "mastermind": return [`${aNum(avg)} average. You made hard things look calm.`, `${avg} on average. Your brain had a great semester.`];
    case "perfectionist": return [`Your lowest grade was ${low}. No weak spots, just care.`, "Every course got your full attention, and it shows."];
    case "nerd": return [`${aNum(avg)} average. You love learning, and it shows.`, "Curious, focused, and very good at this."];
    case "specialist": return [`${aNum(top.grade)} in ${top.name}. You found your thing.`, `${top.name} is clearly your thing. Keep going.`];
    case "comeback": return [`From ${low} to ${top.grade}: you rise up when it counts.`, "Your best moments came when it mattered most."];
    case "natural": return [`${aNum(avg)} average. You make it look easy.`, "Relaxed on the outside, sharp on the inside."];
    case "explorer": return [`${self.fieldsCount} different fields in one semester. Curious about everything.`, "You tried a bit of everything, and liked it."];
    case "allrounder": return [`Every course within ${self.gap} points. Good at all of it.`, "No weak spots, no drama. Good at a bit of everything."];
    case "grinder": return [`${stats.attendance}% attendance. You showed up, every time.`, "You showed up, did the work, and it added up."];
    case "fighter": return ["You kept going when it was hard, and that's the real flex.", "Tough semester, tougher you. You didn't stop."];
    default: return ["Big ideas, your own pace. This is just one chapter.", "You think big and move at your own speed. Good."];
  }
}

// Gentle roasts: always about habits (coffee, deadlines, notes), never about grades or brains.
// Three pools are mixed: the persona's, the main field's, and lines built from the student's own data.
const ROASTS = {
  earlybird: ["You finished so early the deadline felt lonely.", "You were done before most people found their socks.", "Your alarm clock is scared of you.", "You've seen more sunrises than most bakers.", "You hand things in so early, teachers check if it's a mistake."],
  nightowl: ["Your best ideas arrived after midnight. So did your snack runs.", "Your desk lamp worked harder than anyone this semester.", "Your sleep schedule is a work of modern art.", "The moon is basically your study buddy.", "You and 2 a.m. are on a first-name basis."],
  procrastinator: ["You and deadlines have a thrilling relationship. Somehow it always works.", "\"I'll start tomorrow\" is your motto, and tomorrow always delivered.", "Your favorite time to start is \"right before it's due\".", "You don't miss deadlines. You make them nervous.", "You clean your whole room before you start studying. Every time."],
  planner: ["A little every day, no drama. Honestly, a bit suspicious.", "Your calendar has a calendar.", "You color-code your color codes.", "You had a plan B for your plan B.", "Your to-do list has a to-do list."],
  mastermind: ["You made it look so easy, your notes deserve a fan club.", "Somewhere a textbook is nervous about meeting you.", "You probably explained the homework to the homework.", "Your brain asked for a raise this semester."],
  perfectionist: ["You probably rewrote one sentence nine times. Worth it.", "Your notes are neater than most printed books.", "You checked your answers, then checked the checking.", "\"Good enough\" is not in your dictionary."],
  nerd: ["Your idea of a fun Friday probably included the word \"reading\".", "You asked a question after class. On purpose.", "You've said \"actually, fun fact\" at least once a day.", "You get excited about the syllabus. We see you."],
  specialist: ["One course got all your love. The others noticed.", "You have a favorite course, and everyone knows it.", "You talk about one subject the way people talk about a crush."],
  comeback: ["You love a plot twist. This semester had a great second half.", "Slow start, big finish. Very movie-like.", "You treat every semester like a sports final: drama, then victory."],
  natural: ["You weren't always in the room, but the grades showed up anyway.", "Attendance: relaxed. Results: not relaxed at all.", "You make studying look like a side quest."],
  explorer: ["Your schedule looked like a sampler menu, and you tried everything.", "You collect subjects like other people collect stickers.", "Your backpack holds five different worlds."],
  allrounder: ["No favorites, no drama. You treated every course like a friend.", "Balanced like a perfect playlist.", "You're the Swiss army knife of students."],
  grinder: ["You showed up so often the chairs know your name.", "Your attendance is so good it should get its own award.", "You probably have a favorite seat. And it misses you on weekends."],
  fighter: ["This semester threw a lot at you. You threw back harder.", "You kept showing up, even on the hard days. That's strength.", "Hard semester, harder you. The sequel is going to be great."],
  dreamer: ["Your notebook margins are probably full of brilliant doodles.", "You daydream in full color, and it still works out.", "Your mind takes the scenic route. It still gets there."],
};
const FIELD_ROASTS = {
  "Mathematics": ["You've tried to split a restaurant bill with an equation.", "You see triangles everywhere. Everywhere."],
  "Computer Science": ["You've said \"it works on my laptop\" at least once.", "Your tabs have tabs."],
  "Engineering": ["You looked at a bridge and judged it. Quietly.", "You own more pens than a stationery shop."],
  "Physics": ["You've explained gravity to someone who just dropped their phone.", "You think about the universe while waiting for the bus."],
  "Chemistry": ["You read shampoo ingredients for fun.", "Your coffee is technically an experiment."],
  "Biology": ["You've corrected someone about a fun animal fact. Kindly.", "You named a houseplant after a scientist."],
  "Medicine & Health": ["You've diagnosed a friend's cold over text.", "Your comfortable shoes did a lot of walking this semester."],
  "Psychology": ["You've analyzed your own group chat. Twice.", "You know exactly why you procrastinate. You still do it."],
  "Philosophy": ["You've answered a simple question with \"well, it depends\".", "You can turn \"what's for dinner?\" into a two-hour debate."],
  "History": ["You've said \"actually, in 1648…\" at a party.", "You read the footnotes. All of them."],
  "Literature & Languages": ["You've judged a book by its font.", "Your bookmarks are receipts, tickets and one leaf."],
  "Law": ["You've won an argument about whose turn it is to cook.", "You read the terms and conditions. For fun."],
  "Business & Economics": ["You've made a spreadsheet for your weekend plans.", "You call snacks an \"investment in productivity\"."],
  "Social Sciences": ["You people-watch and call it fieldwork.", "You've turned a family dinner into a case study."],
  "Education": ["You've used your teacher voice on your friends.", "You make color-coded flashcards for fun."],
  "Arts & Design": ["Your phone has 4,000 photos of nice textures.", "You've rearranged a room just because the light was wrong."],
  "Music": ["You tap rhythms on every table you sit at.", "You've heard a car horn and named the note."],
  "Sports": ["You've counted steps on your way to class.", "Your water bottle is your best friend."],
  "Other": ["You have a very specific pen you need for exams.", "Your study playlist is longer than some movies."],
};
function dataRoasts(courses, stats) {
  const top = stats.top, low = stats.lowest;
  const out = [`${stats.courseCount} courses, one brain, a lot of snacks. Respect.`];
  if (courses.length >= 2 && top.name !== low.name) {
    out.push(`${top.name} got your best work. ${low.name} got your best "I'll do it later".`);
    out.push(`Somewhere, ${low.name} is still waiting for you to text back.`);
  }
  out.push(`Your ${top.name} notes are probably the neatest thing you own.`);
  if (stats.hours > 0) out.push(`${stats.hoursEstimated ? "About " : ""}${stats.hours} hours in class, and you still asked "is this on the exam?"`);
  return out;
}

// Awards: a pool of possible awards built from the student's own data. Each Wrapped draws
// a different mix (award 1 is always the best course, with a different title each time).
function awardPool(courses, stats, self, persona, flavor, r) {
  const top = courses.find((c) => c.name === stats.top.name) || courses[0];
  const low = courses.find((c) => c.name === stats.lowest.name) || courses[0];
  const avg = stats.average;
  const field = self.topField || "Other";
  const pool = [];
  const add = (course, titles, lines, emoji) => pool.push({ course: course.name, title: r.pick(titles), line: r.pick(lines), emoji });

  // the glow-up course (only when it is a different course from the best one)
  if (low.name !== top.name) add(low,
    ["Next Season's Glow-Up", "Plot Twist Loading", "Most Character Development", "The Comeback Starts Here", "Biggest Climb"],
    ["Round two is yours. You know it already.", "Every good story needs a climb. This was yours.", "Tough one. You stayed anyway, and that counts.", `${low.grade} now, a great story later.`],
    "🌱");
  // the main-field award
  const inField = courses.filter((c) => c.field === field && c.name !== top.name).sort((a, b) => b.grade - a.grade);
  if (inField.length) add(inField[0],
    [flavor.award, `${field} MVP`, `Most ${field} Energy`],
    flavor.quips, fieldEmoji(field));
  // the course closest to your own average
  const steady = [...courses].sort((a, b) => Math.abs(a.grade - avg) - Math.abs(b.grade - avg))[0];
  if (courses.length >= 3 && steady.name !== top.name && steady.name !== low.name) add(steady,
    ["Most Reliable Course", "The Steady One", "Exactly On Brand", "Old Reliable"],
    [`${steady.grade}, right next to your ${avg} average. Perfectly you.`, "No drama, no surprises. Just steady work.", "If your semester had a mascot, it would be this course."],
    "🎯");
  // the course you spent the most hours on (only when hours are real, not estimated)
  if (courses.every((c) => c.hours != null) && courses.length >= 2) {
    const most = [...courses].sort((a, b) => b.hours - a.hours)[0];
    if (most.hours > 0) add(most,
      ["Hours Well Spent", "Longest Relationship", "Second Home", "Most Time Together"],
      [`${most.hours} hours together. That's commitment.`, `${most.hours} hours. You basically lived here.`, `${most.hours} hours. Some friendships take less time.`],
      "⏳");
  }
  // two or more courses at 90+
  const high = courses.filter((c) => c.grade >= 90);
  if (high.length >= 2) add(high.find((c) => c.name !== top.name) || high[1],
    [high.length >= 3 ? "Hat Trick" : "Double Trouble", "Repeat Offender (Of Good Grades)", "Not A One-Hit Wonder"],
    [`${high.length} courses at 90 or above. That's a pattern.`, "One great grade is luck. More is a habit."],
    "🔥");
  // a long course name gets a medal just for existing
  const longest = [...courses].sort((a, b) => b.name.length - a.name.length)[0];
  if (longest.name.length >= 20) add(longest,
    ["Longest Name Award", "Most Syllables", "Hardest To Say Fast"],
    ["Saying it out loud counts as exercise.", "Even the name needed a study session.", "Try saying it three times fast."],
    "📏");
  // a short course name
  const shortest = [...courses].sort((a, b) => a.name.length - b.name.length)[0];
  if (shortest.name.length <= 8 && courses.length >= 3) add(shortest,
    ["Short And Sweet", "Small Name, Big Deal"],
    ["Short name, real work.", "Few letters, many hours."],
    "🍬");
  // great attendance (only when absences were given)
  if (stats.attendance != null && stats.attendance >= 97) add(r.pick(courses),
    ["Perfect Attendance", "Always There", "Front Row Energy"],
    [`${stats.attendance}% attendance. You barely missed a thing.`, "You showed up. Again. And again.", "Your seat never got cold."],
    "🙋");
  // an award that matches the personality
  const PERSONA_AWARD = {
    procrastinator: [["Last-Minute Legend", "Deadline Whisperer"], ["Started late, finished strong.", "Proof that 11:59 p.m. counts."], "⏰"],
    nightowl: [["Midnight MVP", "Moonlight Scholar"], ["Your best work happened after dark.", "Studied by moonlight, shined by day."], "🦉"],
    earlybird: [["First One Done", "Sunrise Scholar"], ["Finished before the rush. Every time.", "Done early, relaxed later."], "🌅"],
    planner: [["Most Organized", "Calendar Champion"], ["Everything had a time and a place.", "The plan worked. As planned."], "🗓️"],
    explorer: [["Widest Horizons", "Most Curious Mind"], [`${self.fieldsCount} fields in one semester.`, "You said yes to everything."], "🧭"],
    fighter: [["Most Determined", "Never Gave Up"], ["You kept going. That's the whole award.", "Hard semester, finished anyway."], "🥊"],
  };
  const pa = PERSONA_AWARD[persona.key] || PERSONA_AWARD[persona.badge && persona.badge.key];
  if (pa) add(r.pick(courses), pa[0], pa[1], pa[2]);

  // award 1: always the best course, with a fresh title and line
  const first = {
    course: top.name,
    title: r.pick(["Main Character Course", "Best In Show", "Gold Medal Course", "Star Of The Semester", "The Headliner", "Crowd Favorite"]),
    line: r.pick([`${aNum(top.grade)}. This one was all about you.`, `${top.grade}%. You and this course just clicked.`, `Your highest grade: ${top.grade}. Frame it.`, `${aNum(top.grade)}. The rest of your courses are a little jealous.`]),
    emoji: r.pick(["🏆", "🥇", "⭐"]),
  };
  // awards 2 and 3: random from the pool, different courses when possible
  const rest = r.shuffle(pool);
  const picked = [first];
  for (const a of rest) {
    if (picked.length === 3) break;
    if (!picked.some((p) => p.course === a.course || p.title === a.title)) picked.push(a);
  }
  for (const a of rest) { // small semesters: allow a repeated course, never a repeated title
    if (picked.length === 3) break;
    if (!picked.some((p) => p.title === a.title)) picked.push(a);
  }
  const fillers = [ // a 1- or 2-course semester may need these
    { title: "Full Focus Award", line: "One course, all your attention.", emoji: "✨" },
    { title: "Most Dedicated", line: "You gave it everything.", emoji: "💪" },
    { title: "Quality Over Quantity", line: "Fewer courses, full attention.", emoji: "💎" },
  ];
  for (const f of r.shuffle(fillers)) {
    if (picked.length === 3) break;
    if (!picked.some((p) => p.title === f.title)) picked.push({ course: top.name, ...f });
  }
  return picked;
}

// A small random-number helper. Same seed -> same picks (tests); a new seed -> a new mix.
function rng(seed) {
  let s = fnv(seed) || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return {
    pick: (list) => list[Math.floor(next() * list.length)],
    shuffle: (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  };
}
const randomVariant = () => Math.random().toString(36).slice(2, 10);

// variant: any string. Leave it out and every call gives a new mix of awards and roasts;
// pass the same one to get the same text again (tests do that).
export function fallbackTexts(req, stats, self, persona, variant = randomVariant()) {
  const courses = req.courses;
  const seed = courses.map((c) => c.name).join("|") + "|" + stats.average + "|" + variant;
  const r = rng(seed);
  const topCourse = courses.find((c) => c.name === stats.top.name) || courses[0];
  const lowCourse = courses.find((c) => c.name === stats.lowest.name) || courses[0];
  const topFlavor = flavorOf(self.topField);

  // Persona line
  const personaLine = clip(pick(personaLines(persona.key, stats, self), seed), LIMITS.personaLine);

  // One blurb per course: a grade-band opener + a field quip.
  // Courses in the same field get different quips (rotate from a stable start).
  const seenInField = {};
  const fieldStart = {};
  const blurbs = courses.map((c) => {
    const quips = flavorOf(c.field).quips;
    if (fieldStart[c.field] === undefined) fieldStart[c.field] = fnv(c.field + seed) % quips.length;
    const n = (seenInField[c.field] = (seenInField[c.field] || 0) + 1) - 1;
    const quip = quips[(fieldStart[c.field] + n) % quips.length];
    const g = c.grade;
    const opener =
      g >= 90 ? r.pick(["Wow.", "Big win.", "Top of the class energy.", "Nailed it.", "Chef's kiss."]) :
      g >= 80 ? r.pick(["Solid.", "Strong work.", "Really nice.", "Great stuff.", "Smooth."]) :
      g >= 70 ? r.pick(["Still smiling.", "You got through it.", "Good effort.", "Done and dusted.", "Steady work."]) :
      r.pick(["This one was a climb, and you kept climbing.", "A tough one. You stayed with it.", "Hard course, brave effort.", "Not easy, and you didn't quit."]);
    return { name: c.name, blurb: clip(`${opener} ${quip}`, LIMITS.blurb) };
  });

  // Three awards drawn from a big pool built from the student's own data (see awardPool).
  const awards = awardPool(courses, stats, self, persona, topFlavor, r)
    .map((a) => ({ ...a, title: clip(a.title, LIMITS.awardTitle), line: clip(a.line, LIMITS.awardLine) }));

  // Gentle roast about habits, never about grades: persona lines + field lines + lines from their data.
  const roastPool = [
    ...(ROASTS[persona.key] || ROASTS.dreamer),
    ...(persona.badge && ROASTS[persona.badge.key] ? ROASTS[persona.badge.key] : []),
    ...(FIELD_ROASTS[self.topField] || FIELD_ROASTS.Other),
    ...dataRoasts(courses, stats),
  ];
  const roast = clip(r.pick(roastPool), LIMITS.roast);

  // Fun facts from the student's OWN numbers only.
  const funFacts = [];
  if (stats.hours > 0) {
    const about = stats.hoursEstimated ? "About " : "";
    funFacts.push(`${about}${stats.hours} hours in class. That's ${round1(stats.hours / 24)} full days, or ${Math.round(stats.hours / 2)} movies.`);
  }
  if (stats.courseCount >= 2) {
    funFacts.push(self.gap > 0
      ? `Your best course beat your lowest by ${self.gap} points.`
      : "Every course got the same grade. Super consistent.");
    funFacts.push(`${self.aboveAverage} of your ${stats.courseCount} courses beat your own average.`);
  } else {
    funFacts.push(`One course, full focus: a ${stats.top.grade}.`);
  }

  const prediction = clip(`Next semester: ${pick(topFlavor.next, seed + "p")}.`, LIMITS.prediction);

  return {
    personaLine,
    blurbs,
    awards,
    roast,
    funFacts: funFacts.slice(0, LIMITS.funFacts).map((f) => clip(f, LIMITS.funFact)),
    prediction,
    mood: { color: fieldColor(self.topField), song: clip(pick(topFlavor.songs, seed + "s"), LIMITS.song) },
  };
}

// ---------------------------------------------------------------------------
// 8. assembleWrap — build the final WrapResult (clamps every text)
// ---------------------------------------------------------------------------
const isEmoji = (e) => typeof e === "string" && e.trim().length > 0 && e.trim().length <= 8 && !/[A-Za-z0-9<>&"']/.test(e);
const isHex = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c.trim());

export function assembleWrap({ id, req, stats, self, persona, texts, variant }) {
  const fb = fallbackTexts(req, stats, self, persona, variant);
  const t = texts && typeof texts === "object" ? texts : fb;
  const names = req.courses.map((c) => c.name);
  const lower = names.map((n) => n.toLowerCase());

  // Blurbs: match by name, then by position, then the fallback.
  const tBlurbs = Array.isArray(t.blurbs) ? t.blurbs : [];
  const courses = req.courses.map((c, i) => {
    const byName = tBlurbs.find((b) => b && typeof b.name === "string" && b.name.trim().toLowerCase() === lower[i]);
    const entry = byName || tBlurbs[i];
    const raw = typeof entry === "string" ? entry : entry && entry.blurb;
    return {
      name: c.name,
      grade: c.grade,
      hours: c.hours,
      field: c.field,
      emoji: fieldEmoji(c.field),
      blurb: clip(raw, LIMITS.blurb) || fb.blurbs[i].blurb,
    };
  });

  const tAwards = Array.isArray(t.awards) ? t.awards : [];
  const awards = [0, 1, 2].map((i) => {
    const a = tAwards[i];
    const f = fb.awards[i];
    if (!a || typeof a !== "object") return f;
    const idx = typeof a.course === "string" ? lower.indexOf(a.course.trim().toLowerCase()) : -1;
    const title = clip(a.title, LIMITS.awardTitle);
    const line = clip(a.line, LIMITS.awardLine);
    if (!title || !line) return f;
    return { title, course: idx >= 0 ? names[idx] : f.course, line, emoji: isEmoji(a.emoji) ? a.emoji.trim() : f.emoji };
  });

  const facts = (Array.isArray(t.funFacts) ? t.funFacts : []).map((f) => clip(f, LIMITS.funFact)).filter(Boolean).slice(0, LIMITS.funFacts);
  if (!facts.length) facts.push(...fb.funFacts);

  const mood = t.mood && typeof t.mood === "object" ? t.mood : {};
  const yearMatch = String(req.term || "").match(/\b(20\d\d)\b/);

  return {
    id: id || stableId(JSON.stringify([req.courses, req.absences, req.term, req.studyStyle])),
    year: yearMatch ? yearMatch[1] : String(new Date().getFullYear()),
    term: req.term || null,
    studyStyle: req.studyStyle || null,
    stats,
    self,
    persona: {
      key: persona.key,
      word: persona.word,
      title: persona.title,
      emoji: persona.emoji,
      line: clip(t.personaLine, LIMITS.personaLine) || fb.personaLine,
      badge: persona.badge || null,
    },
    courses,
    awards,
    roast: clip(t.roast, LIMITS.roast) || fb.roast,
    funFacts: facts,
    prediction: clip(t.prediction, LIMITS.prediction) || fb.prediction,
    mood: {
      color: isHex(mood.color) ? mood.color.trim().toUpperCase() : fb.mood.color,
      song: clip(mood.song, LIMITS.song) || fb.mood.song,
    },
  };
}

// ---------------------------------------------------------------------------
// 9. buildWrap — everything in one call (mock mode, samples, tests)
// ---------------------------------------------------------------------------
// variant: leave it out for a fresh mix of awards/roast every time; pass one to repeat a result.
export function buildWrap(raw, { id, texts, variant = randomVariant() } = {}) {
  const req = validateRequest(raw);
  const stats = computeStats(req);
  const self = computeSelf(req, stats);
  const persona = pickPersona(req, stats, self);
  return assembleWrap({ id: id || stableId(JSON.stringify([req.courses, req.studyStyle, variant])), req, stats, self, persona, variant, texts: texts || fallbackTexts(req, stats, self, persona, variant) });
}
