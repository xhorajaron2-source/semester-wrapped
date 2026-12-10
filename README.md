# Semester Wrapped

**Screenshot your grades. Get your semester, Wrapped.**

Semester Wrapped turns a plain screenshot of your university grades into a short, loud, Wrapped-style story: big count-up numbers, sounds, a guessing quiz, swipeable course cards, a one-word persona ("Nerd", "Procrastinator", "Explorer"...), funny awards that change every time you make it, a gentle roast, "You vs You", a little song made from your own grades, and a receipt of your semester you can share as a 9:16 image or a link.

It works for any field of study: philosophy, nursing, law, art, music, business, engineering... The texts follow your courses, not a tech template. And it never compares you with other students, only with yourself.

No login, no install, no typing. Free to use.

Made for **Netlify Unwrapped, Track 2 — "year in review"**.

> Just want to look? Open the site and press **"Try with a sample"**. It plays the full story of a fictional student (software, philosophy or nursing) from a precomputed result, so it uses zero AI calls.

---

## How it works

```
 screenshot ──► AI Gateway (vision) ──► "Is this right?" ──► stats + persona in code ──► story ──► receipt
   (phone)       reads courses,          you fix any          AI writes short texts,         ~10 slides   1080×1920 PNG
                 grades, hours           number, pick a       Netlify Database saves                      + /?w=<id> link
                                         study style          the recap
```

1. **Upload** a screenshot of your grades. The browser shrinks it (max 1280 px, JPEG) before sending, so it is fast and cheap.
2. **Read** — `POST /api/read-grades` sends the image to a small vision model through **Netlify AI Gateway**. It returns course names, grades (normalized to 0–100 from letters, 10-point, 4.0 or percent scales), hours and absences when visible. The model is told to ignore names and student IDs.
3. **Confirm** — an "Is this right?" screen shows your screenshot next to the rows so you can fix or add them, and (optionally) one tap for how you study: early, night, last-minute or steady. Your story is built from exactly these rows.
4. **Wrap** — `POST /api/wrap`:
   - your average, hours, attendance, best and lowest course and "You vs You" (best vs lowest gap, courses above your own average, consistency, fields) are calculated **in code** (`shared/wrap-core.mjs`, also used by the browser);
   - your **persona** is picked by simple rules in code: a study style if you chose one (Early Bird, Night Owl, Procrastinator, Planner), otherwise a grade persona (Mastermind, Perfectionist, Nerd, Specialist, Comeback Kid, Natural, Explorer, All-Rounder, Grinder, Fighter, Dreamer). With a study style, the grade persona becomes a small badge;
   - **AI Gateway** writes only the short texts for that persona: one persona line, course blurbs, 3 awards, a gentle roast and fun facts. Each run gets a random theme word, so making it again gives new awards and jokes. If the AI is off, kind field-aware templates are used (also shuffled from big pools, never the same twice in a row);
   - the **grade song** (one note per course, higher grade = higher note) and **next semester's challenge** (raise your lowest course to your own average) come from your own numbers, not from the AI, so nothing is made up;
   - **Netlify Database** saves the finished recap by a random id, so `/?w=<id>` share links open exactly that Wrapped.
5. **Story** — about ten one-idea slides with sound, haptics, a quiz and swipe cards, over a playful animated background (sea with fish or sky with clouds, depending on the slide).
6. **Share** — your semester receipt as a 9:16 PNG for Instagram/TikTok stories, your phone's share sheet, or a link.

### Netlify primitives and why

| Primitive | What it powers | Why it's core |
|---|---|---|
| **Netlify AI Gateway** | Reading the screenshot (vision) and writing the persona line, blurbs, awards and roast | Without it there is no "upload a screenshot" and no personality — the app would just be a form. No provider account or API key needed: Netlify injects the credentials into the functions. |
| **Netlify Database** (Postgres) | Saved recaps behind share links (`/?w=<id>`, `GET /api/wrap/:id`) | Wrapped is made to be shared: without the database a link could only show a picture. One table (`wraps`); migrations live in `netlify/database/migrations/` and run automatically on deploy. |
| **Netlify Functions** | The three `/api/*` endpoints | Keeps AI credentials on the server; the browser never talks to an AI provider. |

### Endpoints

| Method | Path | What it returns |
|---|---|---|
| `POST` | `/api/read-grades` | Courses read from a screenshot |
| `POST` | `/api/wrap` | The full story data (stats, You vs You, persona, awards); saved by id |
| `GET` | `/api/wrap/:id` | A saved Wrapped for a share link (404 if unknown) |

Agents and tools: see [`/llms.txt`](llms.txt). Tests: open `/tests/functions-browser.html` (runs the real functions in a browser with mock AI).

---

## Privacy

- **Your screenshot is never stored.** It is read once in memory and thrown away.
- **No names, no student IDs, no school names.** The AI is told to ignore personal identifiers, and none are saved.
- The database keeps your **finished recap** (course names, grades, persona and the AI's short texts) so your share link works. No name, no ID, no screenshot. Anyone with the link can open it.
- **No comparison with other students**, ever. Your story only compares you with yourself.
- No accounts, no cookies for tracking, no ads. Details: [`privacy.html`](privacy.html).

## Credits & cost safeguards

The Netlify Free plan has a hard monthly credit cap, and running out pauses the site. So the app is built to be frugal:

- a cheap, fast model with small `max_tokens`;
- images compressed in the browser before upload;
- one AI call to read, one to wrap — never in a loop;
- the AI only writes short texts (at most 700 tokens out), so one Wrapped costs a fraction of a credit;
- per-visitor rate limiting on the AI endpoints (6 Wrappeds per minute);
- the **sample button uses a precomputed result: zero AI calls**;
- if AI is unavailable, `/api/wrap` uses kind, field-aware template texts (the persona is always computed in code), and if the DB is unavailable the story still plays (only the share link may not open later). The story never looks broken.

## Try it

- **Live site:** _(add URL after deploy)_
- **Sample:** press "Try with a sample" — no upload needed.
- **Your own:** take a screenshot of any grade list (portal, spreadsheet, report card) and upload it.
- **Offline demo:** add `?mock=1` to the URL to run the whole flow with no server calls (practice mode: your story uses exactly the rows you confirm).

### Run locally (no Node needed)

The front end works on its own in mock mode:

```bash
python -m http.server 8000
# open http://localhost:8000  (localhost automatically uses mock mode)
```

With the [Netlify CLI](https://docs.netlify.com/cli/get-started/) you can also run `netlify dev` to try the real functions (AI Gateway only works after the site has had one production deploy).

Deploying your own copy: see [DEPLOY.md](DEPLOY.md).

## Project layout

```
index.html            app shell
css/  js/             plain CSS + ES modules (no framework, no build step)
shared/wrap-core.mjs  stats, personas, fields, fallback texts (browser + functions)
data/samples/         precomputed sample results (software, philosophy, nursing)
assets/  fonts/
netlify/functions/    read-grades, wrap, get-wrap (+ lib/ helpers)
netlify/database/migrations/   SQL migrations (applied on deploy)
llms.txt  privacy.html
```

## Credits

- Font: **Outfit**, under the SIL Open Font License 1.1 (see `fonts/OFL-outfit.txt`).
- Everything else (background, sounds, the grade song, the receipt image) is drawn or generated in code: no third-party images, music or libraries in the browser.
- Built with Netlify AI Gateway, Netlify Database and Netlify Functions.
- "Wrapped"-style stories are a genre; this project is not affiliated with any music service or any university.

Made for **Netlify Unwrapped — Track 2: year in review**.
