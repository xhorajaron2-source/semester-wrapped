# v2 — Agent A (Theme & aurora)

## What changed
- `fonts/outfit-400.woff2`, `outfit-600.woff2`, `outfit-800.woff2` — Outfit latin subset from @fontsource/outfit (jsDelivr), ~14 KB each, verified `wOF2` magic. `fonts/OFL-outfit.txt` from google/fonts `ofl/outfit/OFL.txt`.
- `js/palettes.js` — `PALETTES` (bg, accent, accentInk, blobs[4]), `ORDER`, `paletteAt(i)` (cycles, negative-safe), `applyPalette(el, name)` (sets `data-palette`, unknown → "lime"). Values identical to DESIGN.md §2.
- `css/theme.css` — Outfit @font-face; `:root` tokens (`--font`, `--mono`, `--ink`, `--ink-2`, `--ink-3`, `--line`, `--surface`, `--holo`, `--radius-card`, `--radius-pill`, `--pad`, `--ease`, `--t-enter`, `--t-palette`, default lime palette vars); six `[data-palette]` blocks; body + `#phone/.phone` use `background-color: var(--bg)` with 700 ms transition; layering `#phone > #bg {z-index:0}` and `#phone > #app {position:relative; z-index:1}` (two ids, so it beats v1's `#bg {z-index:4}` in story.css and flow.css's `.phone:not(...) #bg`); utilities `.glow`, `.grain` (SVG noise ::after, 7%, overlay), `.holo` (gradient + 4 s sheen sweep, static under reduced motion), `.glass`; buttons `.pill`, `.btn-primary`, `.btn-secondary` (each works alone); type `.t-label`, `.t-giant`, `.t-title`, `.t-body` (with `<b>` in ink 600).
- `js/background.js` — rewritten as the aurora. Same `startBackground(canvas, phoneEl, getPaletteAt)` returning `{stop, remove, redraw}`, plus `export setPaletteNow(name)`.
  - 6 drifting radial blobs (periods 21–40 s, "screen" blending) in the top ~40% + 2 dim echo blobs at the bottom, cut by a vertical alpha mask so the middle is pure `--bg` from the phone.
  - Top band reads `getPaletteAt(h*0.2)`, bottom band `getPaletteAt(h*0.92)`; each crossfades its colours over 700 ms on change.
  - Source chain like v1: newest source first, `null`/unknown name falls through; if nobody answers → phone's `data-palette` → `setPaletteNow` fallback → "lime". (Old v1 names like "red" are simply ignored.)
  - Drawn at 1/4 CSS size (≈110×210 px canvas), CSS-stretched; 30 fps cap; rAF stops while `document.hidden`; reduced motion = one still frame whenever the palette changes (scroll, `data-palette` mutation, `redraw()`, resize), and it reacts if the setting changes live.

## For other agents
- B/C: set the palette with `applyPalette(phone, name)`; you don't even need a source if `#phone[data-palette]` is kept current — the aurora follows it. Remove the old `#bg { z-index: 4 }` in story.css and the `#bg` z-index rule in flow.css (theme.css already wins, but cleaner).
- Slides/screens must have transparent backgrounds for the aurora to show.
- `.t-giant` already includes `color: var(--accent)`; add `.glow` for the glow.

## Tested
- The Browser pane hit its tab limit ("Tab cap reached") every time I tried, and the other tabs belong to other agents, so I did not use it. Instead I ran a scratch harness (outside the project) with headless Edge, serving the real `js/`, `css/`, `fonts/` files:
  - Both modules import with no errors. `paletteAt(7)` = lavender, `paletteAt(-1)` = sky. The canvas is 100×200 for a 400×800 phone (1/4 scale), its computed z-index is 0, the middle of the canvas is transparent, and the top and bottom have colour.
  - Reduced motion: still frame drawn. When the source is removed, the aurora falls back to the phone's `data-palette` (coral picked up through the MutationObserver), and the phone background changes to coral's #1A0F10.
  - `document.fonts.check("800 40px Outfit")` is true, and computed font-family is Outfit.
  - Screenshot of all 6 palettes at 300×600 (animated and reduced motion): blob at the top, plain `--bg` in the middle, dim echo at the bottom. `.t-label/.t-giant.glow/.t-body/.btn-primary/.btn-secondary/.holo.grain` all render correctly.
- Cost per frame: 8 radial-gradient fills plus 1 mask fill on a canvas of about 100×200 px, capped at 30 fps. That is negligible.
- NOT tested yet: the real app at localhost:5200 with B/C's wiring, 360×640 / 390×844 overflow (that is B and C's layout), and frame timing in a real visible tab. Lead: please check this in the browser pane once a tab is free.
- Known: in reduced-motion mode a source change is only picked up on scroll, a `data-palette` change, `redraw()` or `setPaletteNow()`. That covers how the story and flow screens switch.
