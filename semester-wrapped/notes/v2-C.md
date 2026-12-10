# v2-C — Flow screens (Aurora redesign)

Files: `index.html`, `css/flow.css`, `js/main.js`, `js/upload.js`, `js/confirm.js`.

## What changed
- **index.html**: loads `css/theme.css` first, then story/flow/share. `theme-color` is #0F1112, plus `color-scheme: dark`. Preloads `fonts/outfit-800.woff2` instead of Anton. All meta/og tags are kept; og:image:alt now describes the aurora look. The privacy link, noscript and a11y markup are unchanged. Each flow `<section>` carries `data-palette` (start lime, upload lavender, reading sky, confirm mint, wrapping coral, error gold). The story section has none. `#phone` has the class `grain`. `assets/mark.svg` is used in the guide title and the start "Semester Wrapped" label. The red scan corners and equaliser bars are gone, replaced by a glowing scan line and a pulsing aurora orb. The error screen is now a glass card.
- **main.js**: `go()` calls `applyPalette(phone, section.dataset.palette)` (imported from `palettes.js`). `phone.dataset.color` has been removed. `startBackground(canvas, phone, getPaletteAt)` uses a getter that returns the current flow palette name, or `null` while the story is showing. `?sample=1` / `#sample` now goes straight to wrapping and then the story, skipping confirm (DESIGN §7), still with zero API calls. Everything else from v1 is untouched: the state machine, error mapping (timeout/network), back button/popstate, the counter being hidden when stats fail, and sound.js still owning the M key.
- **upload.js**: the drop zone markup has an SVG border (aurora gradient stroke, marching dashes) and an icon tile. The buttons use `btn-secondary`. The logic is unchanged (pick, drop, paste, paste button, camera via `accept=image/*`).
- **confirm.js**: buttons use `btn-primary`/`btn-secondary`. The live average is now a separate glowing number that pops when it changes. Validation and the WrapRequest are unchanged.
- **flow.css**: rewritten on top of theme tokens. Glass surfaces, accent focus rings, soft warning and error cards, entrance animation per DESIGN §3 (rise 18px + fade + blur, 70 ms stagger), and reduced-motion support. It restates `.btn-primary/.btn-secondary` at `.screen` scope because the older `.btn` rule in story.css was painting them black. The reset is `:where()`, so it has zero specificity.

## Tested (own tab, localhost:5200, mock mode)
- 390×844: start → drop `assets/sample-grades.png` (DataTransfer) → reading (sky) → confirm (mint) → edit grade (average updates), add row, invalid grade 150 (error + focus + aria-invalid), remove row → Play → wrapping (coral) → story (11 slides). Browser back from the story → start, lime again, story cleared.
- Sample button: zero `/api/` requests. `?sample=1` goes wrapping → story with zero API calls.
- `?mock=0`: counter hidden, upload → error screen (gold) with "Try the sample instead" and "Try again".
- 360×640: start, upload and confirm have no horizontal or vertical overflow (scrollWidth equals clientWidth). 1280×800: phone centred, guide restyled. Viewport reset to desktop afterwards and the tab closed.
- Console: no errors except the expected 404/501 from the deliberate `?mock=0` run.

## Notes / left
- The hidden browser pane throttles animations, so screenshots often catch the entrance blur half-way. This is not a bug; the computed final state is opacity 1.
- The 5200 static server was down after the session reset. I restarted it (`python -m http.server 5200`) and left it running for the other agents.
- story.css (Agent B) still had v1 `.btn` styles while I tested; flow.css is now independent of them.
