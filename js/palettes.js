/* =====================================================================
   SEMESTER WRAPPED - palettes.js  (v2, Agent A)
   The six colour palettes of the "Aurora" design (DESIGN.md §2 / §4).

   The same values live in css/theme.css as [data-palette="..."] blocks, so
   CSS gets them through variables (--bg, --accent, --blob1..4) and JS
   (the aurora canvas, the share card) gets them from here.
   If you change a colour, change it in BOTH places.

   Usage:
     import { PALETTES, ORDER, paletteAt, applyPalette } from "./palettes.js";
     applyPalette(phoneEl, paletteAt(slideIndex)); // sets data-palette="lime" etc.
   ===================================================================== */

const INK_ON_ACCENT = "#0F1112"; // every accent is light, so dark text sits on it

export const PALETTES = Object.freeze({
  lime:     { bg: "#0F1112", accent: "#CFF56A", accentInk: INK_ON_ACCENT, blobs: ["#CFF56A", "#3D7BFF", "#FF5E5E", "#F2F2F2"] },
  lavender: { bg: "#120F1E", accent: "#A99BFF", accentInk: INK_ON_ACCENT, blobs: ["#7B61FF", "#B6A8FF", "#3FE0C5", "#FFFFFF"] },
  coral:    { bg: "#1A0F10", accent: "#FF8C7A", accentInk: INK_ON_ACCENT, blobs: ["#FF5E7E", "#FFB36B", "#7B61FF", "#FFE3D6"] },
  mint:     { bg: "#0C1612", accent: "#9FF0C8", accentInk: INK_ON_ACCENT, blobs: ["#2BD98F", "#A6F0C6", "#1F6BFF", "#F5FF7A"] },
  gold:     { bg: "#17130A", accent: "#FFD45C", accentInk: INK_ON_ACCENT, blobs: ["#FFB800", "#FF6B3D", "#FFF1B8", "#4C6BFF"] },
  sky:      { bg: "#0B1220", accent: "#7CC8FF", accentInk: INK_ON_ACCENT, blobs: ["#2F8CFF", "#7CC8FF", "#FF7AD9", "#E9F6FF"] },
});

// The order slides cycle through, so neighbouring slides never share a colour
export const ORDER = Object.freeze(["lime", "lavender", "coral", "mint", "gold", "sky"]);

/** Palette name for position i (0 → "lime", 6 → "lime" again). Works for negative numbers too. */
export function paletteAt(i) {
  const n = ORDER.length;
  const k = ((Math.trunc(Number(i) || 0) % n) + n) % n;
  return ORDER[k];
}

/** Puts data-palette="name" on an element, so the CSS variables below it switch colour.
 *  Unknown names fall back to "lime" instead of leaving the element uncoloured. */
export function applyPalette(el, name) {
  if (!el) return;
  el.dataset.palette = PALETTES[name] ? name : "lime";
}
