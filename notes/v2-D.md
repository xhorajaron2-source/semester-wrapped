# v2-D — Share card (Aurora)

## What changed
- `js/share.js`: the story card (1080×1920 PNG) is redesigned to v2 Aurora:
  - Palette = the PALETTES entry (js/palettes.js) whose accent hue is closest to `mood.color`. Grey, missing or invalid colors fall back to lavender.
  - Dark `--bg` with a blurred aurora at the top (5 radial blobs + blur 70px, faded into bg), a dim echo at the bottom, and film grain (a 2×2 px noise tile, overlay 8%).
  - Centre: a holographic trading card (680×940, holo gradient, static sheen, inner rim, drop shadow). It holds an emoji circle, a "My semester persona" kicker and the persona title (size/lines scale with length, ellipsis), plus the vertical "SEMESTER WRAPPED · <year>" on the right edge. A dark stats panel at the bottom shows a "★ Top course · name" line and Average · Hours (or Courses) · Top grade (or Attendance), with glowing accent numbers.
  - A glowing chip uses the same kindness rule as story.js: "Top X%" for the best percentile when it is ≥50. Otherwise it shows "1 of N students who wrapped it", and with no compare data there is no chip.
  - Then one award (kicker + title, ellipsized), the song as a mini player row (cover tile from mood.color, title, play button), and a footer with assets/mark.svg + "Semester Wrapped" + host.
  - All positions come from one `layout()`, and the card + blocks are centred as a group, so a missing chip or award leaves no hole. Both renderers (HTML → html-to-image, and the canvas fallback) use the same numbers. The canvas uses ctx.filter blur where supported, CSS-equivalent gradients, and a font-metric baseline helper so text lands where the browser would put it.
  - Fonts: `document.fonts.load()` for Outfit 400/600/800 runs before rendering. The woff2 files are also embedded into html-to-image as data URLs, and a FontFace fallback is registered if theme.css is missing. Emoji use the system emoji fonts.
  - API unchanged: openShare, shareUrl, closeShare, renderCard, renderCardCanvas. All API text is set with textContent/fillText.
- `css/share.css`: card styles (.sc-*). The share sheet is restyled as a glass bottom sheet (palette-tinted via data-palette on the overlay, blur, handle, Outfit), with a pill Download (accent) and outlined Share/Copy, 44px close, and accent glow on the preview. The preview height adapts so the sheet never overflows. Focus trap + Esc + inert background are kept (the trap now also pulls focus back if it escaped). Reduced motion turns the animations off.

## Tested (own tab, http://localhost:5200/?sample=1)
- sample-wrap.json: both renderers side by side are visually near-identical. It is legible at 1/3 scale.
- Edge cases (also both renderers):
  - a 75-char title (4 lines + ellipsis)
  - compare=null (no chip, layout re-centred)
  - hours=null (shows Courses)
  - long award/course/song/top-course (ellipsis)
  - stats.top=null (Attendance)
  - low percentiles (the "1 of 142" chip)
  - mint, coral and lavender palettes
- Real flow: the receipt "Share" button → sheet opens, card ready, focus on Close. Tab/Shift+Tab wrap, Esc closes and un-inerts.
- Sheet at 360×640 (no overflow after fix), at 390×844, and at desktop width. Zero console errors.

## Notes / left
- The PNG is ~2.5 MB (aurora gradients + grain don't compress well). That is fine for stories. Drop the grain opacity if size matters.
- html-to-image uses requestAnimationFrame. In a hidden/background tab rAF stalls, so it times out (12 s) and the canvas fallback takes over. That's expected and fine.
- After editing, browsers may cache the old share.css (seen during testing). A hard reload fixes it.
