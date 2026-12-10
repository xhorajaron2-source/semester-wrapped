# Semester Wrapped — build contract (read fully before writing any code)

Project root: `C:\Users\User\OneDrive\Desktop\#2\semester-wrapped\` (all paths below are relative to it).
Working title of the app: **Semester Wrapped** (never write "Spotify Wrapped", never use any real school's logo or name in the app; the old CIT logo is removed).

## 1. The idea in one breath
A student takes a **screenshot of their grades** from their university portal, uploads it, the **AI reads it** (courses, grades, hours/attendance if visible), the student checks/fixes the numbers on a quick "Is this right?" screen, then a **Wrapped-style story** plays: big count-up numbers, sounds, swipe cards, a quiz, an AI-written persona, awards, a light roast, and **"you vs every other student"** comparisons from the database. It ends with a **shareable 9:16 card** (PNG) and a receipt.
No typing needed. Judges can press **"Try with a sample screenshot"**.

The visual design already exists in `original/` (index.html, script.js, style.css): a phone-shaped story, red/black/white, Anton + Fira Sans fonts, Web-Audio sounds, haptics, swipe-card deck, quiz, receipt, GitHub-style grid background. **Reuse it; keep its look, sounds and feel.** Read `original/` before you write UI code.

## 2. Hackathon rules we MUST meet (Netlify Unwrapped, Track 2 "year in review")
- Deadline Mon **Dec 14 2026 11:59pm PT**. App must be new (it is), **English only**, deployed on Netlify, public, **free to use, no login, no install**.
- Must use **Netlify AI Gateway** and/or **Netlify Database** to power a **core** feature. We use **both**: AI Gateway reads the screenshot (vision) and writes persona/awards; Netlify Database stores **anonymous** aggregate stats that power "you vs everyone".
- Free plan = **300 credits/month hard cap**; running out pauses the site (= disqualified). So: cheap model, small max_tokens, compress images client-side, cache results, rate-limit, never call AI in a loop, the **sample uses a precomputed result (zero AI calls)**.
- Judges score: creativity, meaningful primitive use, polish (design, usability, reliability). It must **never look broken or empty**: every failure path shows a friendly message and a "Try the sample instead" button.
- Privacy: the screenshot is never stored; no names, no student IDs. The AI is told to ignore personal identifiers. Only anonymous numbers go to the DB.
- Agent-friendly extras (judges like "agent experience"): `/llms.txt` and `GET /api/stats` JSON.

## 3. What makes Wrapped entertaining (every agent building UX/AI text must apply these)
1. **It's about YOU**: personal numbers, said in second person ("You spent 156 hours in class").
2. **Big numbers that count up**, one stat per screen, with sound.
3. **Rank / percentile**: "Top 12% for attendance", "You beat 78% of students in Calculus-type courses".
4. **An identity / persona** with a name, emoji and one-line description ("The Night-Owl Mathematician").
5. **Surprise and humor**: a gentle roast, funny awards ("Most Likely To Email The Professor At 2am"), unexpected comparisons ("That's 6.5 days, or 39 movies").
6. **Interaction**: guess-the-answer quiz before the reveal, swipe cards, tap to continue.
7. **Music/sound, bold colors, motion**: short, punchy, one idea per slide, ~8–10 slides.
8. **Comparison with others / community**: "you vs everyone who made one", counter of how many students made theirs.
9. **Built to share**: a 9:16 story card PNG and a short link; the card must look great as an Instagram story.
10. **A look forward**: a fun "next semester prediction" at the end.
Kind, never mean: roasts are playful, never about low grades as failure; low grades get encouraging framing.

## 4. File ownership (ONLY edit files you own; create nothing outside your list except notes in `notes/<your-agent-number>.md`)
| Agent | Owns |
|---|---|
| 1 Infra & docs | `package.json`, `netlify.toml`, `.gitignore`, `README.md`, `DEPLOY.md` |
| 2 Read-grades function | `netlify/functions/read-grades.mjs` |
| 3 Wrap function | `netlify/functions/wrap.mjs`, `netlify/functions/lib/prompts.mjs` |
| 4 Database | `netlify/database/migrations/*`, `netlify/functions/lib/db.mjs`, `netlify/functions/stats.mjs` |
| 5 App flow UI | `index.html`, `js/main.js`, `js/upload.js`, `js/confirm.js`, `css/flow.css` |
| 6 Story UI | `js/story.js`, `js/sound.js`, `js/background.js`, `css/story.css` |
| 7 Share card | `js/share.js`, `css/share.css`, `vendor/html-to-image.js` (+ its LICENSE as `vendor/html-to-image.LICENSE.txt`) |
| 8 Sample & demo data | `assets/sample-grades.png` (+ `assets/sample-grades.html` source), `data/sample-read.json`, `data/sample-wrap.json`, `js/sample.js` |
| 9 Compliance & agent extras | `llms.txt`, `privacy.html`, `netlify/functions/lib/guard.mjs`, `assets/og-image.png` (+ source), `assets/favicon.svg` (may restyle) |
| 10 AI client & mock mode | `netlify/functions/lib/ai.mjs`, `js/api.js`, `netlify/functions/lib/mock-fixtures.mjs`, `tests/*` |

Lead (Claude main session) owns this `CONTRACT.md` and does final integration. If you need something from a file you don't own, write it in your notes file under "REQUESTS" and code against the interface below anyway.

## 5. Tech stack
- Front end: **plain HTML/CSS/ES modules**, no framework, no build step. `index.html` loads `css/story.css`, `css/flow.css`, `css/share.css` and `<script type="module" src="js/main.js">`.
- Back end: **Netlify Functions v2** (`export default async (req, context) => Response`, `export const config = { path: "/api/..." }`), Node 22.12+ (required by `@netlify/database`; netlify.toml sets NODE_VERSION 22), ESM `.mjs`.
- npm deps (Agent 1 puts them in package.json): `openai` (AI Gateway uses the OpenAI SDK; Netlify injects `OPENAI_API_KEY`/`OPENAI_BASE_URL` automatically after the first production deploy), `@netlify/database`. Nothing else unless essential.
- No Node.js on the dev machine. Local preview = a static Python server (`python -m http.server`), so **the front end must run fully in mock mode without any functions** (see §7).

## 6. API contract (shared by 2, 3, 4, 5, 6, 7, 8, 10)

### POST `/api/read-grades`  (Agent 2)
Request JSON: `{ "image": "data:image/jpeg;base64,...", "sample": false }` — image max ~1.5 MB after client compression (max 1280px, JPEG q≈0.8).
Response 200 JSON = **ReadResult**:
```json
{
  "courses": [ { "name": "Calculus I", "grade": 97, "hours": 32, "field": "Mathematics" } ],
  "absences": 3,
  "term": "Fall 2026",
  "gradeScale": "percent",
  "confidence": "high",
  "warnings": ["Hours were not visible, so we estimated them"]
}
```
- `grade` is normalized to 0–100 (convert letter grades / 10-point / 4.0 scales; keep `gradeScale` = "percent" | "letter" | "ten" | "gpa4" | "other" for the original).
- `hours`, `field`, `absences`, `term` may be `null`.
- If the image is not a grade list: 422 `{ "error": "not_grades", "message": "..." }`.
Errors always JSON `{ "error": code, "message": human text }`; codes: `bad_request`, `too_large`, `rate_limited`, `not_grades`, `ai_unavailable`, `server_error`.

### POST `/api/wrap`  (Agent 3, uses Agent 4's db lib)
Request JSON = **WrapRequest**: `{ "courses": [...as above, edited by user...], "absences": 3|null, "term": "Fall 2026"|null, "sample": false }`
Response 200 JSON = **WrapResult**:
```json
{
  "id": "short-random-id",
  "year": "2026",
  "term": "Fall 2026",
  "stats": { "average": 91.8, "hours": 154, "attendance": 98.1, "courseCount": 5,
             "top": { "name": "Calculus I", "grade": 97 }, "lowest": { "name": "...", "grade": 86 } },
  "persona": { "title": "The Calculated Overachiever", "emoji": "🧮", "line": "one sentence, second person" },
  "courses": [ { "name": "Calculus I", "grade": 97, "hours": 32, "field": "Mathematics", "blurb": "one fun sentence" } ],
  "awards": [ { "title": "Most Likely To...", "course": "Calculus I", "line": "short reason" } ],
  "roast": "one gentle, funny sentence",
  "funFacts": [ "154 hours in class is 6.4 days — or 77 football matches." ],
  "prediction": "a fun next-semester prediction",
  "compare": { "students": 128, "averagePercentile": 84, "attendancePercentile": 71,
               "fieldTopShare": { "field": "Mathematics", "percent": 31 } },
  "mood": { "color": "#E41E20", "song": "a made-up song title for your semester" }
}
```
- `stats` are computed **in code**, not by the AI. `compare` comes from the DB (Agent 4). The AI writes only persona/blurbs/awards/roast/funFacts/prediction/mood (3 awards, ≤ 3 funFacts).
- If the DB is unavailable, `compare` is `null` and the UI hides comparison slides gracefully.
- If AI is unavailable, the function returns a **deterministic fallback** (template persona from the stats) instead of failing.
- Cache: identical request (hash of normalized courses) → return the stored result, no new AI call.

### GET `/api/stats`  (Agent 4)
`{ "students": 128, "averageOfAverages": 81.2, "averageAttendance": 92.4, "topFields": [{"field":"Mathematics","count":40}], "personas": [{"title":"...","count":9}], "updated": "ISO date" }` — public, anonymous, CORS `*`. Linked from `/llms.txt`.

## 7. Mock mode (Agent 10 implements, everyone respects)
- Front end calls the API **only through `js/api.js`**: `readGrades(dataUrl)`, `wrap(request)`, `getStats()`, each returning the JSON above or throwing `ApiError {code, message}`.
- `js/api.js` switches to **mock mode** when `location.search` has `mock=1`, OR the page is served from `localhost`/`127.0.0.1`/`file:`, OR a real call fails with a network error/404 (functions missing). Mock mode returns `data/sample-read.json` / `data/sample-wrap.json` (Agent 8) after a realistic delay (~1.2 s) so the full flow works with a static server.
- `js/sample.js` (Agent 8) exports `SAMPLE_IMAGE_URL`, `loadSampleRead()`, `loadSampleWrap()`; the "Try with a sample" button always uses these precomputed files (zero AI calls, also in production).
- Server side, `lib/ai.mjs` returns fixtures from `mock-fixtures.mjs` when `process.env.MOCK_AI === "1"` or when the gateway env vars are missing.

## 8. Server-side shared libs (interfaces)
- `lib/ai.mjs` (Agent 10):
  - `export async function askJSON({ system, prompt, imageDataUrl = null, maxTokens = 700, temperature = 0.7, kind })` → parsed JSON object (strips ```json fences, retries once on invalid JSON with a "return valid JSON only" nudge). `kind` = "read" | "wrap" selects the mock fixture.
  - `export const MODELS = { vision: "...", text: "..." }` — cheapest reliable vision-capable model available on Netlify AI Gateway (check docs.netlify.com/build/ai-gateway; prefer e.g. gemini flash / gpt mini / claude haiku class). Uses the `openai` SDK with env-provided base URL/key; timeout 25 s.
  - `export function aiAvailable()` → boolean.
- `lib/db.mjs` (Agent 4):
  - `export async function saveSubmission({ average, attendance, hours, courseCount, topField, fields, persona })` → id
  - `export async function compareTo({ average, attendance, topField })` → `compare` object or `null`
  - `export async function getCachedWrap(hash)` / `saveCachedWrap(hash, result)` (table `wrap_cache`, JSON column)
  - `export async function globalStats()` → `/api/stats` object
  - Every function catches DB errors and returns `null` (never throws to callers). In-memory fallback when no DB env.
- `lib/guard.mjs` (Agent 9):
  - `export function json(status, body, extraHeaders)` → Response
  - `export async function readJsonBody(req, { maxBytes })` → object or throws GuardError(`bad_request`|`too_large`)
  - `export function rateLimit(req, context, { key, perMinute })` → `true` if allowed (best-effort in-memory per IP via `context.ip`)
  - `export function errorResponse(err)` → JSON error Response following §6 codes.
- `lib/prompts.mjs` (Agent 3): prompt text for wrap. Agent 2 keeps its read prompt inside `read-grades.mjs`.

## 9. Front-end shared interfaces
- `js/main.js` (Agent 5) is the state machine: `start → upload → reading → confirm → wrapping → story`. It imports:
  - `upload.js`: `mountUpload(container, { onImage(dataUrl), onSample() })` + `compressImage(file) → Promise<dataUrl>`
  - `confirm.js`: `mountConfirm(container, readResult, { onConfirm(wrapRequest), onRetake() })` — editable table (name, grade, hours), add/remove row, shows warnings.
  - `story.js` (Agent 6): `export function playStory(container, wrapResult, { onShare(), onRestart() })` — builds all slides inside `container` from the WrapResult. Must not assume any global DATA.
  - `share.js` (Agent 7): `export async function openShare(wrapResult)` — renders a hidden 9:16 card (1080×1920) and offers Download PNG / native Share / Copy link; plus `export function shareUrl(wrapResult)`.
  - `sound.js` (Agent 6): `export const sound = { play(name, ...args), toggle(), enabled }` — the Web-Audio sounds from original/script.js. `background.js`: `startBackground(canvas, phoneEl, getSlideColorAt)`.
- DOM skeleton in `index.html` (Agent 5): `.stage > .phone#phone > canvas#bg + button#sound + nav#dots + main#app`. Screens are `<section class="screen" data-screen="...">` inside `#app`; the story mounts into `<div id="story-root">`.
- CSS: Agent 6 turns `original/style.css` into `css/story.css` (variables `--red #E41E20`, `--black`, `--white`, fonts, phone frame, slides). Agent 5 adds flow screens in `css/flow.css` using the same variables. Agent 7 styles the card in `css/share.css`.
- Accessibility & motion: keep the original's reduced-motion handling, keyboard controls, aria-live announcements.

## 10. Story slides (Agent 6 builds; data from WrapResult)
1. Cover: "Your <term> Wrapped" + Start. 2. Hours in class count-up + attendance grid (if hours known) + fun fact. 3. Quiz: "Which course gave you your best grade?" 4. Course card deck (swipe) with AI blurbs. 5. **Persona** reveal (emoji, title, line) with drumroll sound. 6. **You vs everyone** (percentiles, student counter) — skip if `compare` null. 7. **Awards** (3, one per tap). 8. Roast + made-up semester song. 9. Next-semester prediction. 10. Receipt + Share button (calls onShare) + "Make another".
Keep the binary secret easter egg (message: "good luck").

## 11. Done means
- Your files exist, are commented for a beginner (short comments explaining *why*), and follow this contract exactly.
- Write `notes/<agent-number>.md`: what you built, anything unfinished, REQUESTS for other agents, and how to test your part.
- Do not run `npm`/`node` (not installed). Do not deploy. Do not create accounts. Do not touch files you don't own.
