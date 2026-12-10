# v2 Agent E: Brand assets

## What changed
- **assets/mark.svg** (new, 813 B): logo mark. A rounded-square tile filled with the holographic gradient (#B8A6FF > #7B61FF > #3FE0C5 > #FFD45C) and a thick dark (#0F1112) ribbon stroke that curls into an "S", plus a small dot (reads as "S." / a ribbon end). viewBox 0 0 64 64, `role="img"` + `<title>`, no external refs, gradient id `sw-holo` (namespaced in case it gets inlined).
- **assets/favicon.svg** (612 B): the same mark inset on a #0F1112 rounded square, with a slightly thinner stroke so it stays crisp at 16/32 px. Works on light and dark browser tabs.
- **assets/og-image.png** (1200x630, RGB, ~646 KB): dark #0F1112, blurred aurora blob at the top (blue / lime / coral / white), mark + "Semester Wrapped", headline "Your semester, / Wrapped." (Outfit 800, "Wrapped." in lime with a glow), subline "One screenshot of your grades -> a story about you.", three outline pills (Free / No login / You vs everyone), and a holographic persona card tilted 9 degrees on the right with a violet glow. Coarse 2 px film grain (fine 1 px grain made the PNG 1.1 MB; palette quantizing made the gradients blotchy, so I rejected both).
- **assets/og-image.html**: HTML/CSS preview of the same design (uses ../css/theme.css + mark.svg) plus the complete Pillow generator in a non-executed `<script type="text/x-python" id="generator">` block. I extracted that block and re-ran it: the output is pixel-identical to the shipped PNG. Font: Outfit[wght].ttf from github.com/google/fonts (ofl/outfit), kept in the scratchpad only, not in the project.
- **privacy.html**: restyled to Aurora. Loads css/theme.css (Outfit woff2, tokens, `.holo`, `.grain`, `.glow`, `.btn-primary`), still aurora blob at the top, header with the mark + "Semester Wrapped" link home and "Back" link, `.holo` promise card, lime list markers/links, pill CTA "Make your Wrapped". Text content is unchanged word for word (only "Short version:" got bold). No Anton/Fira/red anywhere.
- **assets/eagle.svg**: deleted.

## Eagle references still in the project (for the lead to confirm; I did not edit these)
- `DESIGN.md` (lines 3, 54, 63) - spec text only.
- `notes/9.md` (lines 53, 83) - old notes only.
- `original/index.html:99` (`<img class="eagle" src="assets/eagle.svg">`) and `original/style.css:20, 249` - the archived v1 source, not served by the app. If `original/` is deployed, that one img would 404; consider excluding `original/` from the deploy.
- No live file (index.html, js/*, css/*) references the eagle any more.

## Tested (own tab, http://localhost:5200/privacy.html)
- 390x844, 360x640 and desktop width: no horizontal overflow (scrollWidth == innerWidth), zero console messages.
- Outfit 400/600/800 all loaded from fonts/; body bg rgb(15,17,18).
- /assets/favicon.svg served 200 image/svg+xml; mark.svg 200. Rendered favicon and mark at 16, 32 and 120 px on dark and favicon on white: the "S" stays legible.
- Contrast: body text is --ink-2 (~#B5B6B9 on #0F1112, about 9:1); footer uses --ink-2 not --ink-3 (ink-3 is ~4.3:1, below 4.5); dark #0F1112 text on the holo card and on the lime button is well above 4.5:1. Added `a.btn-primary:hover` so the page's `a:hover` rule can't turn the button text white-on-lime.
- Viewed og-image.png with the Read tool after each iteration (5 renders).

## Left / notes
- `privacy.html` links home with `href="/"` (as before), which is right on Netlify and on the local server.
- The OG image is ~646 KB; fine for all social platforms (limits are 5-8 MB). Drop the grain line in the generator for ~370 KB if wanted.
