# v2 — Agent B (Story)

## What changed
- `js/story.js` rebuilt for the v2 "Aurora" look. Same `playStory(container, wrapResult, { onShare, onRestart })` and the same controller (`goTo`, `current`, `slideCount`, `destroy`), plus `paletteAt(y)`. `colorAt` is kept as an alias.
- 11 slides, each with `data-palette`: cover lime, hours lavender, quiz coral, **top courses (new)** mint, deck gold, persona lavender, compare sky, awards coral, roast lime, prediction mint, receipt gold. If a slide is skipped and two neighbours end up with the same palette, the later one takes the first ORDER name that differs from both neighbours.
- `#phone[data-palette]` follows the current slide via `applyPalette`. `startBackground(canvas, phone, paletteAt)` now returns palette names (or `null` while the story is hidden).
- New pieces:
  - Generated cover tiles: an FNV hash of the course name picks palette blob colours, an angle, and a field emoji or initial letter.
  - Top-5 ranked list with a rotated collage strip.
  - Dot-matrix attendance in place of the old GitHub grid.
  - Glass course cards; only the top card shows its text.
  - Holographic persona trading card: back face with mark.svg and "?", drumroll shake, flip-in, pointer and deviceorientation tilt (max 8°), sheen, vertical "SEMESTER WRAPPED · year", stats row.
  - Thin glowing compare bars.
  - Glass award cards with medals.
  - Music-player song row with a mood-colour cover tile.
  - White paper receipt in monospace with `assets/mark.svg`. The id moved to the footer so the header never wraps.
- Kept: the kindness rule and early-basis note, the binary "good luck" easter egg, keyboard controls (↑↓ PgUp/PgDn Home End ←→), aria-live announcements, the sound and haptics hooks, the jingle, textContent-only text, and skipping slides when hours or compare are null.
- `css/story.css` rewritten. All red, black, Anton, Fira, grid and eagle styling is gone.
  - It uses theme.css tokens and classes (`.t-*`, `.glow`, `.btn-primary`, `.btn-secondary`, `--holo`, `--mono`).
  - The `#bg` z-index rule is removed; theme.css now handles layering.
  - Story selectors start with `.story` or use `s-` prefixed classes so flow.css generics can't restyle them.
  - The v1 `* { margin: 0; padding: 0 }` reset is kept on purpose, because flow screens may rely on it.
  - Motion: rise, fade and un-blur with a 70 ms stagger; list rows slide in at 80 ms each; one glow pulse after a count-up.
  - Reduced motion: no stagger, tilt, flip or sheen animation; the card is shown face-up with no rotation.

## Tested (own tab, localhost:5200/?sample=1)
- 390×844, 360×640 and 1280×800 desktop:
  - A script checked every element of every slide against the slide bounds and the dots gutter: 0 overflow on all 11 slides at all three sizes.
  - Zero console errors.
- Every slide was screenshotted at 390×844 and the tight ones at 360×640.
- Interactions:
  - Swiping all 6 cards with ArrowRight reveals the binary, which decodes to "good luck", then the story moves on.
  - All 3 awards open in turn, and the button ends on "Keep going ↓".
  - The persona reaches `revealed settled`.
  - The phone's data-palette tracks the current slide.
- `playStory` was called from the console with a copy where compare=null, stats.hours=null and every course's hours=null:
  - The compare slide is skipped and palettes still alternate.
  - The hours slide switches to the Attendance variant.
  - The receipt rows drop hours and rank.
- Contrast:
  - Body text uses `--ink-2`.
  - Small print ("Early numbers") uses .6 alpha instead of `--ink-3` (.45, about 4.1:1) to stay at or above 4.5:1.
  - Labels get a soft dark text-shadow for readability over bright aurora.
  - The persona stats sit on a dark .8 panel.

## Notes / caveats
- The Browser pane was hidden during testing, so CSS transitions and rAF were frozen in the background tab. Layout checks ran with a test-only injected style that set durations to 0, and count-ups show mid-values in those screenshots. Motion itself was not visually verified; it should be checked once in a visible pane.
- Reduced-motion was reviewed in code only, not emulated.
- flow.css (Agent C) has `.screen :where(p, h1, h2, ol, ul, dl, dd, figure) { margin: 0; padding: 0 }`. Story rules that set padding or margin on those tags need `.story` specificity; this is already done where needed.
- The static server on :5200 was down at test time, so I restarted it with the `semester-wrapped` launch config. It is still running.
