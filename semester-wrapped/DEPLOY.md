# How to put Semester Wrapped online (beginner guide)

## Përmbledhje e shkurtër (Shqip)

1. Krijo një llogari në **GitHub** dhe një repo të ri (Public). Tërhiq (drag) **të gjitha** skedarët dhe dosjet e projektit në faqen e repos dhe shtyp **Commit changes**. Nuk të duhet Node ose Git.
2. Krijo një llogari në **Netlify** (plani Free) → **Add new project → Import an existing project → GitHub** → zgjidh repon → lëri cilësimet bosh → **Deploy**.
3. Databaza krijohet vetë gjatë deploy-t. Kontrollo te **Data & Storage → Database**.
4. AI Gateway aktivizohet vetë pas deploy-t të parë në production. Provo me një screenshot të vërtetë. Nëse thotë "AI unavailable", bëj **një** ri-deploy.
5. Çdo deploy në production kushton **15 kredite** (nga 300 në muaj). Çdo "Commit" në GitHub = një deploy. Ngarko gjithçka njëherësh.
6. Testo falas me `?mock=1` në fund të adresës.
7. Dërgo projektin te **netlify.com/unwrapped/submit**. **Mos bëj deploy në production pas 14 dhjetor, ora 23:59 PT** (= 15 dhjetor 08:59 ora e Shqipërisë).

---

## What you need

- A web browser (Chrome or Edge works best for dragging folders).
- An email address.
- The project folder on your computer: `semester-wrapped`.
- You do **not** need Node.js, Git or a terminal.

Total time: about 20–30 minutes.

---

## Step 1 — Put the code on GitHub

1. Go to **https://github.com** and sign up (or sign in).
2. Click the **+** button (top right) → **New repository**.
3. Fill in:
   - **Repository name:** `semester-wrapped`
   - **Public** (judges may want to see the code; it also must be free and public).
   - Leave "Add a README" **unticked** (we already have one).
4. Click **Create repository**.
5. On the next page, click the link **"uploading an existing file"**.
6. Open the `semester-wrapped` folder on your computer. Select **everything inside it** (Ctrl + A): the folders (`assets`, `css`, `data`, `fonts`, `js`, `netlify`, `vendor`, …) **and** the files (`index.html`, `package.json`, `netlify.toml`, `.gitignore`, …).
7. **Drag them all** onto the GitHub page and drop them. Important:
   - Drag the **folders themselves** — GitHub keeps the folder structure only if you drag folders in. (The "choose your files" button cannot pick folders.)
   - Do **not** drag the `semester-wrapped` folder itself, only what is **inside** it. `index.html` and `netlify.toml` must end up at the top level of the repo.
   - Wait until every file appears in the list (GitHub allows up to 100 files per upload; if you have more, do the `netlify` and `js` folders in a second upload **before** connecting Netlify).
8. At the bottom, write a message like `First version` and click **Commit changes**.
9. Check: on the repo page you should see `index.html`, `netlify.toml`, `package.json` and the folder `netlify` (with `functions` and `database/migrations` inside).

> Do this whole upload **before** Step 2. Once Netlify is connected, **every commit = one production deploy = 15 credits**.

---

## Step 2 — Create the site on Netlify

1. Go to **https://app.netlify.com** and sign up with **"Sign up with GitHub"** (easiest). The Free plan is enough.
2. In your team dashboard: **Add new project → Import an existing project**.
3. Choose **GitHub**. Allow Netlify to access GitHub when asked (you can give it access to only the `semester-wrapped` repo).
4. Pick the `semester-wrapped` repo.
5. Build settings — the `netlify.toml` file fills these in. They should look like:
   - **Branch to deploy:** `main`
   - **Build command:** *(empty)*
   - **Publish directory:** `.`
   - **Functions directory:** `netlify/functions`

   If anything looks different, leave it — `netlify.toml` wins.
6. Optional: change the project name (this becomes your URL, e.g. `semester-wrapped-xyz.netlify.app`). You can also do this later in **Project configuration → General → Project details → Change project name** (renaming does **not** cost a deploy).
7. Click **Deploy**.
8. Wait 1–3 minutes. Open **Deploys** to watch. When it says **Published**, click the link at the top to open your site.

If the deploy **fails**, open it and read the log. The most common causes:
- a file is missing or in the wrong folder (check Step 1.9);
- a database migration error (the log names the `.sql` file) — tell the developer, do not edit an old migration.

---

## Step 3 — Netlify Database

Netlify creates the database **automatically** on deploy because the repo contains `netlify/database/migrations/` and the `@netlify/database` package. The migrations (the SQL files that create the tables) also run automatically before each production deploy is published.

Check it:
1. Open your project in Netlify.
2. In the left menu go to **Data & Storage → Database**.
3. You should see a database. If you see a button **"Create a database manually"** instead, click it, then do **one** redeploy (Step 4.4).

Test it: make one Wrapped on the live site, press **Copy link** at the end, and open that link (it looks like `https://YOUR-SITE.netlify.app/?w=abc123`) in a private window. If your Wrapped opens again, the database is saving and reading correctly.

---

## Step 4 — Check that AI Gateway works

AI Gateway needs no keys and no setup. It switches on **after the first production deploy** (Step 2 did that).

1. Open your live site (normal URL, **without** `?mock=1`).
2. Press **"Try with a sample screenshot"** — this should always work (it uses no AI).
3. Now upload a **real** screenshot of a grade list. If you see your courses on the "Is this right?" screen, AI Gateway works.
4. If you get "AI is not available" (or the function log says the gateway env vars are missing), do **one** redeploy: **Deploys → Trigger deploy → Deploy project**. (This costs 15 credits — do it only once.)
5. Still not working? Check:
   - **Team settings → AI features** (or "Build with AI") — AI must **not** be disabled for your team.
   - **Project configuration → Environment variables** — there must be **no** `OPENAI_API_KEY` or `OPENAI_BASE_URL` that you set yourself (your own key would replace the gateway).
   - **Logs → Functions → read-grades** shows the error message.

---

## Step 5 — Watch your credits (very important)

The Free plan has **300 credits per month**. If they run out, **all your sites are paused** → the hackathon entry looks dead.

Where to look (team dashboard, not project):
- **Usage & billing** — credits left (top of the page).
- **Usage & billing → Credit usage breakdown** — credits per feature.
- **Usage & billing → Account usage insights → Credits** — daily chart (AI Inference, Production deploys, Compute…).

Netlify also emails you at 50 %, 75 % and 100 %.

What costs credits:
| Thing | Cost |
|---|---|
| One **production deploy** | **15 credits** (so ~20 deploys would use the whole month!) |
| One real screenshot read + wrap | well under 1 credit with the cheap model |
| "Try with a sample" | 0 credits |
| Database | small; it sleeps when nobody uses it |
| Deploy previews (other branches / pull requests) | free |

Rules of thumb:
- **Keep production deploys few.** Collect fixes and upload them together in **one** commit.
- Fixing a tiny typo is not worth 15 credits near the deadline.
- If you want to test a change without a production deploy: on GitHub create a new **branch**, upload the change there, open a **Pull Request** — Netlify makes a free **Deploy Preview** link (it gets its own copy of the database).
- To freeze the site (recommended after you submit): **Project configuration → Build & deploy → Continuous deployment → Build settings → Configure → Stop builds**. The site stays online; new commits no longer deploy.

---

## Step 6 — Free testing with `?mock=1`

Add `?mock=1` to the end of any URL, e.g. `https://YOUR-SITE.netlify.app/?mock=1`.
The whole flow (upload → confirm → story → share) then runs with sample data and **no server or AI calls** — zero credits. Use it to show the app to friends or to check the design.

The same happens automatically when you open the files on your own computer with a local server (`localhost`).

---

## Step 7 — Submit to the hackathon

Before submitting: in `index.html`, change `content="/assets/og-image.png"` to the full address,
e.g. `content="https://YOUR-SITE.netlify.app/assets/og-image.png"`. Some apps (Facebook, LinkedIn)
only show the link preview picture with a full address. Do it in the same commit as your other fixes.

Form: **https://www.netlify.com/unwrapped/submit** (sign in with your Netlify account).

Fields and what to write:
| Field | What to put |
|---|---|
| Name & email | yours |
| App name | `Semester Wrapped` |
| One-line description | `Screenshot your grades and get a Wrapped-style story of your semester: a one-word personality, AI awards and a gentle roast, a song made from your grades, and a receipt to share. Any major, no login. Netlify AI Gateway reads the screenshot and writes the texts; Netlify Database saves each Wrapped so its share link reopens it.` |
| Live site URL | `https://YOUR-SITE.netlify.app` |
| Netlify team slug | the part after `/teams/` in your dashboard URL (`app.netlify.com/teams/THIS-PART/...`), also in **Team settings → General** |
| Theme / track | **Year in review** (Track 2) |
| Primitive used | **Netlify AI Gateway** (we also use Netlify Database — mention it in the description) |
| One line on how it's used | `AI Gateway's vision model reads a screenshot of your grades and writes your persona, awards and roast; Netlify Database saves each Wrapped so its share link reopens it.` |
| Code link (optional) | your GitHub repo URL |

Before you submit, open the live site on your phone and play the sample once more.

---

## Deadline rules — read twice

- **Do not deploy to production after Monday Dec 14, 2026, 11:59 pm PT** (= Tuesday Dec 15, 08:59 in Albania). Judges look at the **last production deploy before the deadline**.
- Do not make new production deploys until the winners are announced (Dec 18). Easiest: **Stop builds** (Step 5) right after submitting.
- The site must stay **online and free until Dec 31, 2026** — so don't let the credits run out.
- Every commit to `main` on GitHub = a production deploy. After the deadline, **do not upload anything to GitHub** (or stop builds first).

## Quick checklist

- [ ] Repo on GitHub, files at top level, `netlify` folder present
- [ ] Netlify deploy says **Published**
- [ ] **Data & Storage → Database** shows a database; a `?w=` share link reopens a Wrapped
- [ ] A real screenshot works (AI Gateway on)
- [ ] Sample button works; `?mock=1` works
- [ ] Credits checked in **Usage & billing**
- [ ] Submitted the form
- [ ] Builds stopped / no deploys after Dec 14 11:59 pm PT
