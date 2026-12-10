# Semester Wrapped — visual redesign v2 ("Aurora")

Read this AND `CONTRACT.md` before touching any file. The app logic, API and data shapes stay exactly as they are; this is a **look & motion** redesign. The current look (red/black/white Albanian flag, Anton, GitHub grid, eagle) is the student's older project and must be **fully replaced**: nothing red-flag-themed should remain.

## 1. Reference (what the student wants, from a 2026 year-in-review video they shared)
Frames observed: dark near-black screens; at the top of each slide a **glowing, liquid, iridescent color blob** (like a thermal camera / aurora: reds, blues, whites, greens melting into each other, softly moving); **each slide has its own accent color** (lime-green giant number with glow, lavender giant number, coral titles, mint list); small tinted label above ("My Minutes Listened"), **giant rounded heavy number** with soft glow, one sentence below with **bold highlights**; **top-5 ranked lists** with thin dividers and numbers; a **collage** of square cover tiles; a **holographic trading card** (purple→teal iridescent gradient, rounded corners, vertical text on the right edge, small stats row at the bottom) for the big reveal.
**Inspiration only**: never use Spotify's name, logo, fonts or exact layouts. Ours is "Semester Wrapped".

## 2. Design tokens (Agent A implements in `css/theme.css` + `js/palettes.js`; everyone else uses them)
- Font: **Outfit** (SIL OFL, geometric, rounded) weights 400, 600, 800 as self-hosted woff2 in `fonts/` (`outfit-400.woff2`, `outfit-600.woff2`, `outfit-800.woff2` + `OFL-outfit.txt`). Fallback stack: `"Outfit", ui-sans-serif, system-ui, sans-serif`. Monospace for receipt: `ui-monospace, "Cascadia Mono", Consolas, monospace`. Anton/Fira files may stay on disk but must no longer be used.
- Base colors: `--ink: #F5F5F7`, `--ink-2: rgba(245,245,247,.72)`, `--ink-3: rgba(245,245,247,.45)`, `--line: rgba(245,245,247,.14)`, `--surface: rgba(255,255,255,.06)`.
- Palettes (set on any element with `data-palette="name"`, which defines `--bg`, `--accent`, `--accent-ink` (text on accent), `--blob1..--blob4`):
  | name | --bg | --accent | blobs 1–4 |
  |---|---|---|---|
  | lime | #0F1112 | #CFF56A | #CFF56A #3D7BFF #FF5E5E #F2F2F2 |
  | lavender | #120F1E | #A99BFF | #7B61FF #B6A8FF #3FE0C5 #FFFFFF |
  | coral | #1A0F10 | #FF8C7A | #FF5E7E #FFB36B #7B61FF #FFE3D6 |
  | mint | #0C1612 | #9FF0C8 | #2BD98F #A6F0C6 #1F6BFF #F5FF7A |
  | gold | #17130A | #FFD45C | #FFB800 #FF6B3D #FFF1B8 #4C6BFF |
  | sky | #0B1220 | #7CC8FF | #2F8CFF #7CC8FF #FF7AD9 #E9F6FF |
  `--accent-ink` is #0F1112 for all (accents are light).
- Holographic gradient: `--holo: linear-gradient(135deg, #B8A6FF 0%, #7B61FF 30%, #3FE0C5 62%, #FFD45C 100%)` plus a moving sheen (`.holo` utility class with an animated diagonal highlight; static under reduced motion).
- Glow utility: `.glow` → `text-shadow: 0 0 18px color-mix(in srgb, var(--accent) 55%, transparent), 0 0 48px color-mix(in srgb, var(--accent) 30%, transparent)`.
- Grain: `.grain::after` full-cover SVG-noise data-URI at ~7% opacity, `pointer-events:none`, `mix-blend-mode: overlay`.
- Type scale (phone width ~360–430px): label 15/600 accent-tinted; giant number `clamp(84px, 30vw, 150px)`/800, line-height .9, tabular-nums, letter-spacing -0.03em; title `clamp(30px, 9vw, 44px)`/800; body 16–17/400 `--ink-2` with `<b>` in `--ink` 600.
- Radius: cards 22px, buttons 999px (pill). Buttons: primary = `--accent` bg + `--accent-ink` text, secondary = 1.5px `--line` border, ink text.
- Spacing: 24px side padding; content vertically centered in lower 60% of the slide (top ~35% belongs to the aurora blob).

## 3. Motion (everyone)
- Aurora blob: always gently drifting (period 20–40 s), crossfades over ~700 ms when the palette changes. Lives in the top ~40% of the phone, fading to `--bg` below; a smaller, dimmer echo at the bottom edge.
- Slide enter: children rise 18px + fade + blur(6px→0) with 70 ms stagger, ease `cubic-bezier(.2,.8,.2,1)`, 600 ms. Giant numbers count up then do a single soft glow pulse.
- Lists: rows slide in from the left one by one (80 ms stagger).
- Holo card: subtle 3D tilt following pointer / device orientation (max 8°), sheen sweep every ~4 s.
- `prefers-reduced-motion: reduce` → no drifting, no tilt, no stagger; instant states.
- Keep all existing sounds/haptics hooks (`js/sound.js` stays as is).

## 4. Shared JS interfaces (v2)
- `js/palettes.js` (Agent A): `export const PALETTES = { lime: {bg, accent, accentInk, blobs:[...4]}, ... }`, `export const ORDER = ["lime","lavender","coral","mint","gold","sky"]`, `export function paletteAt(i)` (cycles ORDER), `export function applyPalette(el, name)` (sets `data-palette`).
- `js/background.js` (Agent A) — **interface changes**: `startBackground(canvas, phoneEl, getPaletteAt)` where `getPaletteAt(y)` returns a palette **name** (or `null` to fall through to the previous source, as today: calling again on the same canvas adds a source). Draws the aurora (see §3) on the existing `canvas#bg`, which sits **behind** content (z-index below slides; slides have transparent backgrounds and the phone shows `--bg`). Cheap: render at ≤ 1/4 resolution with big blurred radial gradients / additive blending, cap at 30 fps, pause when tab hidden. Export `setPaletteNow(name)` for instant switches.
- The phone element `#phone` carries the current `data-palette` so CSS variables cascade; whoever changes screens/slides updates it (story.js for slides, main.js for flow screens) via `applyPalette`.

## 5. Slide-by-slide (Agent B; data from WrapResult as in CONTRACT §6/§10)
Palettes cycle so neighbours differ. Suggested: cover lime, hours lavender, quiz coral, **top courses list (new)** mint, course deck gold, persona = holo card on lavender, compare sky, awards coral, roast+song lime, prediction mint, receipt gold.
1. Cover: label "Semester Wrapped", giant "Fall 2026" style title, one line, pill button "Start".
2. Hours: label "Hours in class", giant glowing number, sentence with bold highlights ("You showed up <b>97.4%</b> of the time — <b>7 hours</b> missed."), fun fact in `--ink-2`. Replace the red attendance grid with a dot-matrix of small rounded squares tinted `--accent` (missed = outlined).
3. Quiz: label "Pop quiz", title question, options as pill rows; right = accent fill, wrong = outlined + shake.
4. **NEW "Your top courses"**: ranked list 1–5 (or all if fewer) by grade: number, generated **cover tile** (52px rounded square: unique gradient from the course name hash using palette blobs + a big initial letter or field emoji), course name 600, grade on the right in accent. Thin `--line` dividers. Above it a small **collage** strip of all cover tiles slightly rotated.
5. Course deck: keep the swipe mechanic + binary "good luck" easter egg, but cards become dark glass cards (surface + blur + 1px line) with the cover tile, name, grade, hours, AI blurb.
6. Persona: **holographic trading card** (~78% width, 3:4.3): emoji in a big circle, persona title 800, vertical text "SEMESTER WRAPPED · 2026" on the right edge, bottom stats row (Average · Top course · Attendance/Hours). Drumroll sound, card flips in.
7. You vs everyone: label "You vs N students", giant "Top X%" (keep the kindness rule already in story.js), two thin accent bars; `basis` early note in `--ink-3`.
8. Awards: one per tap, each as a glass card with a big emoji medal, title, line.
9. Roast + theme song: quote in large 600 type; song row like a music player (cover tile from mood.color, title, play icon) — keep the jingle.
10. Prediction: label "Next semester", title-size sentence.
11. Receipt: keep the receipt concept but on a white paper card (it's the one light element) with monospace text; replace the eagle with `assets/mark.svg` (Agent E). Buttons: Share (primary), Make another (secondary).

## 6. File ownership (v2 swarm) — only edit your own files
| Agent | Owns |
|---|---|
| A Theme & aurora | `css/theme.css` (new), `js/palettes.js` (new), `js/background.js`, `fonts/outfit-*.woff2`, `fonts/OFL-outfit.txt` |
| B Story | `js/story.js`, `css/story.css` |
| C Flow screens | `index.html`, `css/flow.css`, `js/main.js`, `js/upload.js`, `js/confirm.js` |
| D Share card | `js/share.js`, `css/share.css` |
| E Brand assets | `assets/mark.svg` (new logo mark), `assets/favicon.svg`, `assets/og-image.png` + `assets/og-image.html`, `privacy.html`, `assets/eagle.svg` (delete) |
`index.html` must load `css/theme.css` **before** the other stylesheets (Agent C). Nobody edits `js/api.js`, `js/sample.js`, `js/sound.js`, data, functions, or `CONTRACT.md`/`DESIGN.md`.

## 7. Quality bar ("no mistakes")
- Test your part in the browser pane via the running static server at **http://localhost:5200** (already started; mock mode is automatic on localhost). Use `?sample=1` to jump straight into the story. Open your own NEW tab (`tabs_create`) and never navigate or run scripts in another agent's tab; close your tab when done.
- Zero console errors. Text contrast ≥ 4.5:1 on its background. Everything fits with no overflow at 360×640 and 390×844, and looks good at desktop width (phone centered).
- Keyboard + screen-reader behaviour from v1 must keep working; all API text via `textContent` only.
- Write `notes/v2-<letter>.md`: what changed, what you tested (with which sizes), anything left.
