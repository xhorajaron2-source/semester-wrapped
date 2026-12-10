# Semester Wrapped — v3 changes (read with CONTRACT.md and DESIGN.md; where they conflict, THIS file wins)

The student tested v2 and asked for three things:
1. **What the user uploads must be what they see.** In practice/mock mode the app currently ignores the upload AND the user's edits on the confirm screen (the story always shows the software-engineering sample). Fix: the story must always be built from the rows the user confirmed; the uploaded image is shown on the confirm screen; mock mode says honestly that real reading needs the live site.
2. **Simple, positive, one-word personalities** ("Nerd", "Procrastinator", "Explorer"…), not long invented titles.
3. **No comparison with other students** (with few users it's meaningless). Compare the student with **themselves** instead.
4. **Any field of study** (philosophy, nursing, law, art, music, business…) must feel natural. Nothing tech-specific unless their courses are tech.

## 1. Fields (shared vocabulary, with emoji)
`Mathematics 📐, Computer Science 💻, Engineering ⚙️, Physics 🔭, Chemistry 🧪, Biology 🧬, Medicine & Health 🩺, Psychology 🧠, Philosophy 🏛️, History 📜, Literature & Languages 📚, Law ⚖️, Business & Economics 📈, Social Sciences 🌍, Education 🍎, Arts & Design 🎨, Music 🎵, Sports ⚽, Other ✨`
(Map old names: Programming→Computer Science, Medicine→Medicine & Health, Economics/Business→Business & Economics, Languages/Literature→Literature & Languages, Arts/Design→Arts & Design.)

## 2. Personas (deterministic, in code — the AI never invents the persona, it only writes the one-line description)
`persona.word` is ONE simple positive word (or two short words max). Title = "The " + word.

**A. Study style (optional, chosen by the user on the confirm screen with one tap) — if chosen, it IS the main persona:**
| studyStyle | word | emoji | spirit (for the line) |
|---|---|---|---|
| early | Early Bird | 🌅 | done before the coffee got cold |
| night | Night Owl | 🦉 | best ideas after midnight |
| last-minute | Procrastinator | ⏰ | deadlines are your adrenaline, and it still worked |
| steady | Planner | 🗓️ | a little every day, no drama |

**B. Grade-based persona (always computed). If a study style was chosen, this becomes the small `badge`; otherwise it is the main persona.** First matching rule wins (spread = best − lowest; attendance may be null):
| key | word | emoji | rule |
|---|---|---|---|
| mastermind | Mastermind | 🧠 | average ≥ 93 |
| perfectionist | Perfectionist | 💎 | lowest ≥ 88 and spread ≤ 6 |
| nerd | Nerd | 🤓 | average ≥ 88 |
| specialist | Specialist | 🎯 | best − average ≥ 10 |
| comeback | Comeback Kid | 🔥 | spread ≥ 20 and best ≥ 85 |
| natural | Natural | 🌊 | attendance known and < 85 and average ≥ 80 |
| explorer | Explorer | 🧭 | 4+ different fields |
| allrounder | All-Rounder | ⚖️ | spread ≤ 10 |
| grinder | Grinder | 💪 | attendance known and ≥ 95 |
| fighter | Fighter | 🥊 | average < 70 |
| dreamer | Dreamer | ✨ | (default) |
Every persona line is positive and kind. "Fighter" = "you kept going when it was hard, and that's the real flex".

## 3. "You vs You" (replaces all comparisons with other students)
`self = { gap: best−lowest, aboveAverage: count of courses above own average, consistency: "steady" (spread ≤ 8) | "balanced" (≤ 18) | "spiky", fieldsCount, topField, fieldCounts: [{field, count}] }`.
Slide idea: "Your best course beat your lowest by **17 points**", "**4 of 6** courses above your own average", consistency label in words. Remove everywhere: compare, percentiles, "Top X%", "students have made theirs" counter, "Rank", "Students wrapped". Remove `/api/stats`.

## 4. Data shapes v3
**WrapRequest**: `{ courses:[{name, grade, hours|null, field|null}], absences|null, term|null, studyStyle: "early"|"night"|"last-minute"|"steady"|null, sample: false }`
**WrapResult**:
```json
{ "id": "short-id", "year": "2026", "term": "Fall 2026", "studyStyle": "last-minute",
  "stats": { "average": 84.2, "hours": 180, "hoursEstimated": false, "attendance": 96.1, "courseCount": 5,
             "top": {"name":"Ethics","grade":95}, "lowest": {"name":"Logic","grade":72} },
  "self": { "gap": 23, "aboveAverage": 3, "consistency": "spiky", "fieldsCount": 2, "topField": "Philosophy",
            "fieldCounts": [{"field":"Philosophy","count":4},{"field":"History","count":1}] },
  "persona": { "key": "procrastinator", "word": "Procrastinator", "title": "The Procrastinator", "emoji": "⏰",
               "line": "one short positive sentence, second person",
               "badge": { "key": "comeback", "word": "Comeback Kid", "emoji": "🔥" } },
  "courses": [ { "name": "Ethics", "grade": 95, "hours": 36, "field": "Philosophy", "emoji": "🏛️", "blurb": "one fun sentence" } ],
  "awards": [ { "title": "Most Likely To…", "course": "Ethics", "line": "short reason", "emoji": "🏆" } ],
  "roast": "gentle", "funFacts": ["..."], "prediction": "...", "mood": { "color": "#hex", "song": "made-up song title" } }
```
`badge` is null when no study style was chosen. Share links: `location.origin + "/?w=" + id`.

## 5. Shared pure module `shared/wrap-core.mjs` (Agent 1 writes; NO Node-only APIs, NO imports; runs in browser AND Netlify Functions)
```js
export const FIELDS;                       // [{ name, emoji }]
export function normalizeField(name)       // any string -> one of FIELDS names (maps old names, case-insensitive), default "Other"
export function fieldEmoji(name)
export const STUDY_STYLES;                 // { early:{word,emoji,spirit}, ... }
export const PERSONAS;                     // { mastermind:{word,emoji,spirit}, ... }
export function validateRequest(raw)       // -> clean WrapRequest; throws { code:"bad_request", message } (1–15 courses, grade 0–100 required, hours 0–500|null, absences 0–200|null, names ≤ 60 chars, unknown studyStyle -> null)
export function computeStats(req)          // -> stats (hours missing => 32 per course, hoursEstimated true; attendance = (hours−absences)/hours*100 when absences known, else null; 1 decimal)
export function computeSelf(req, stats)    // -> self
export function pickPersona(req, stats, self) // -> { key, word, title, emoji, badge|null } (no line yet)
export function fallbackTexts(req, stats, self, persona) // -> { personaLine, blurbs:[{name,blurb}], awards[3], roast, funFacts[≤3], prediction, mood } — field-aware, kind, varied (pick from several templates per field/persona using a stable hash of the course name so it isn't random each reload)
export function assembleWrap({ id, req, stats, self, persona, texts }) // -> WrapResult (clamps lengths, adds course emoji)
export function buildWrap(req, { id, texts } = {}) // convenience: validate+stats+self+persona+(texts||fallbackTexts)+assemble
export function stableId(text)             // short deterministic id helper (hash, base36) for mocks/samples
```
`netlify/functions/wrap.mjs` imports it via a relative path (`../../shared/wrap-core.mjs`; esbuild bundles it). Browser mock mode imports `/shared/wrap-core.mjs`.

## 6. Ownership (only edit your own files)
| Agent | Owns |
|---|---|
| 1 Core & server | `shared/wrap-core.mjs` (new), `netlify/functions/wrap.mjs`, `netlify/functions/lib/prompts.mjs`, `netlify/functions/read-grades.mjs`, `netlify/functions/lib/db.mjs`, `netlify/functions/get-wrap.mjs` (new: GET `/api/wrap/:id` → stored WrapResult or 404), delete `netlify/functions/stats.mjs`, `netlify/database/migrations/*` (not deployed yet: rewrite 0001 freely → tables `wraps(id pk, result jsonb, created_at)` + `wrap_cache(hash pk, result jsonb, created_at)`), `netlify/functions/lib/mock-fixtures.mjs`, `tests/functions-browser.html`, `llms.txt`, `privacy.html` (text only: we store the generated recap (course names, grades, AI text) so share links work; never the screenshot, never names/IDs), `README.md` |
| 2 Flow & API client | `js/api.js` (mock `wrap()` = `buildWrap(request)` from wrap-core using the REAL request; add `getWrap(id)`; remove `getStats`), `js/main.js` (`?w=<id>` opens a saved Wrapped; remove counter; pass studyStyle), `js/confirm.js` (show the uploaded image next to/above the table, tap to enlarge; one-tap optional "How do you study?" chips with the 4 study styles + "Skip"; practice-mode banner when `isMock()` and the user uploaded their own image: "Practice mode: reading your screenshot needs the live site. Edit these rows to match your grades — your Wrapped will use exactly what's here."; in practice mode with an own upload start with ONE empty row + the image, not the sample rows), `js/upload.js`, `index.html`, `css/flow.css`, `tests/api-mock.html` |
| 3 Story & share | `js/story.js`, `css/story.css`, `js/share.js`, `css/share.css` — persona card shows the ONE word huge + emoji + line + small badge chip; "You vs You" slide replaces compare; course emoji from `course.emoji`/`fieldEmoji`; quiz/awards/receipt without any other-student data (receipt rows: Courses, Hours, Attendance, Average, Persona, Best course); share card: persona word + emoji as the hero, no "Top X%"; `shareUrl` → `/?w=id` (samples → `/?sample=1&s=<key>`) |
| 4 Samples | `js/sample.js` (new interface below), `data/samples/<key>-read.json`, `data/samples/<key>-wrap.json`, `assets/samples/<key>.png` (+ `.html` source), `tools/draw-sample-grades.py`; delete old `data/sample-read.json`, `data/sample-wrap.json`, `assets/sample-grades.*` only AFTER checking no file still references them (grep; list leftovers in notes instead of deleting if any) |

`js/sample.js` v3: `export const SAMPLES = [{ key:"software", label:"Software Engineering", image:"assets/samples/software.png" }, { key:"philosophy", label:"Philosophy", ... }, { key:"nursing", label:"Nursing", ... }]`; `export function pickSample(key?)` (given key or random); `export async function loadSampleRead(key)`, `export async function loadSampleWrap(key)` (deep copies). Each sample = a fictional student at a fictional university with a different grade system (software: percent; philosophy: letter grades A–F; nursing: 1–10 scale) and different study style, so all personas/screens get exercised. Sample WrapResults must follow v3 shape exactly (persona from the §2 rules! compute it, don't invent), with rich hand-written texts.

## 7. Rules for everyone
- Kind, positive, simple English; one idea per slide; no other-student comparisons anywhere.
- All API/user text via textContent only.
- Test in your OWN new browser tab at http://localhost:5200 (server already running; close your tab when done; never touch other tabs). Zero console errors; 360×640 and 390×844 + desktop; reset viewport after.
- If a dependency from another agent isn't there yet, code against this spec, re-check every few minutes, never edit their files.
- Write `notes/v3-<n>.md` with what changed and what you tested. Final reply: 5 lines.
