/* =====================================================================
   SEMESTER WRAPPED - upload.js  (Agent 5)
   The "add your screenshot" step:
   - tap/click to pick a file (on phones `accept="image/*"` also offers the camera)
   - drag and drop
   - paste from the clipboard (Ctrl/⌘+V, or a "Paste screenshot" button where the browser allows it)
   Every image is shrunk in the browser first (compressImage) so uploads are fast and cheap:
   the AI bill depends on image size, and our free plan has a hard cap.
   ===================================================================== */

const MAX_FILE_BYTES = 30 * 1024 * 1024; // refuse giant files before even trying to open them
const MAX_LONG_SIDE = 1280;              // contract: max 1280 px
const MIN_SHORT_SIDE = 640;              // ...but never squash a long scrolling screenshot into an unreadable strip
const HARD_LONG_SIDE = 2400;             // absolute ceiling for those long screenshots
const MAX_DATAURL_CHARS = 1_500_000;     // contract: ~1.5 MB after compression

/** An error with a friendly message that can be shown to the student as-is. */
export class UploadError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const isHeic = (file) => /hei[cf]/i.test(file.type || "") || /\.(heic|heif)$/i.test(file.name || "");

// Opens the image. createImageBitmap is fastest and turns phone photos the right way up;
// an <img> is the fallback for browsers that don't support it.
async function decode(file) {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // throws if the browser can't read this format (for example HEIC on Chrome)
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Draws the image on a white canvas (transparent PNGs would turn black in a JPEG) and encodes it.
function encode(source, width, height, quality) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Shrinks an image file to a JPEG data URL (max 1280 px on the long side, quality ~0.8).
 * Throws UploadError with a message you can show directly.
 * @param {File|Blob} file
 * @returns {Promise<string>} data:image/jpeg;base64,...
 */
export async function compressImage(file) {
  if (!file) throw new UploadError("no_file", "We didn't get a file. Try picking your screenshot again.");
  if (file.type && !file.type.startsWith("image/") && !isHeic(file)) {
    throw new UploadError("not_image", "That file isn't a picture. Pick a screenshot (PNG or JPEG).");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new UploadError("too_big", "That image is huge. A normal screenshot works best, or crop it to just your grades.");
  }

  let source;
  try {
    source = await decode(file);
  } catch {
    throw isHeic(file)
      ? new UploadError("heic", "That photo is in HEIC format, which this browser can't open. Take a regular screenshot instead (those are PNG), or export the photo as JPEG.")
      : new UploadError("unreadable", "We couldn't open that image. Try a PNG or JPEG screenshot.");
  }

  try {
    const w = source.width || source.naturalWidth;
    const h = source.height || source.naturalHeight;
    if (!w || !h) throw new UploadError("unreadable", "That image looks empty. Try another screenshot.");

    // Normal screenshots: long side 1280. Very long scrolling screenshots: keep the short side readable.
    let scale = Math.min(1, MAX_LONG_SIDE / Math.max(w, h));
    scale = Math.max(scale, Math.min(1, MIN_SHORT_SIDE / Math.min(w, h)));
    scale = Math.min(scale, HARD_LONG_SIDE / Math.max(w, h));
    const baseW = Math.max(1, Math.round(w * scale));
    const baseH = Math.max(1, Math.round(h * scale));

    // Try good quality first; only if the result is too big, shrink a bit more.
    const attempts = [[1, 0.8], [1, 0.65], [0.8, 0.6], [0.6, 0.55]];
    let url = "";
    for (const [size, quality] of attempts) {
      url = encode(source, Math.round(baseW * size), Math.round(baseH * size), quality);
      if (url.length <= MAX_DATAURL_CHARS) break;
    }
    return url;
  } finally {
    source.close?.(); // frees the memory of an ImageBitmap straight away
  }
}

const isApple = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const coarse = matchMedia("(pointer: coarse)").matches; // phones and tablets

/**
 * Builds the upload UI inside `container`.
 * @param {HTMLElement} container
 * @param {object} options
 * @param {(dataUrl: string) => void} options.onImage  called with the compressed image
 * @param {() => void} options.onSample                 "Try with a sample" was pressed
 * @param {() => void} [options.onFile]                 a file arrived and is being prepared (main.js uses it to switch screens)
 * @param {HTMLElement} [options.dropTarget]            where files can be dropped (default: container)
 * @param {() => boolean} [options.isActive]            paste/drop only count while this returns true
 * @returns {{ pick(): void, handleFile(file: File): Promise<void>, reset(): void, destroy(): void }}
 */
export function mountUpload(container, { onImage, onSample, onFile, dropTarget = container, isActive = () => true } = {}) {
  const pasteKeys = isApple ? "<kbd>⌘</kbd> <kbd>V</kbd>" : "<kbd>Ctrl</kbd> <kbd>V</kbd>";
  container.innerHTML = `
    <input type="file" accept="image/*" class="sr-only" tabindex="-1" aria-hidden="true" data-input>
    <button type="button" class="drop" data-drop>
      <!-- The glowing dashed border: an SVG rectangle whose dashes slowly march around
           (a CSS dashed border can't have a gradient or move) -->
      <svg class="drop-border" aria-hidden="true">
        <defs>
          <linearGradient id="drop-aurora" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" class="s1"/><stop offset=".5" class="s2"/><stop offset="1" class="s3"/>
          </linearGradient>
        </defs>
        <rect width="100%" height="100%" rx="22" ry="22"/>
      </svg>
      <span class="drop-icon-wrap" aria-hidden="true">
        <svg class="drop-icon" viewBox="0 0 48 48">
          <rect x="6" y="9" width="36" height="30" rx="5"/>
          <path d="M6 32l10-10 8 8 6-6 12 12"/>
          <circle cx="33" cy="18" r="3.2"/>
        </svg>
      </span>
      <span class="drop-title">${coarse ? "Tap to pick your screenshot" : "Click to choose your screenshot"}</span>
      <span class="drop-sub">${coarse ? "or take a photo of your grades" : "or drag it here"}</span>
    </button>
    <div class="upload-alt">
      <button type="button" class="btn btn-secondary small" data-paste hidden>Paste screenshot</button>
      <button type="button" class="btn btn-secondary small" data-sample>Try with a sample</button>
    </div>
    ${coarse ? "" : `<p class="upload-tip">Tip: you can also paste it with ${pasteKeys}.</p>`}
    <p class="upload-status" role="status" aria-live="polite" data-status></p>`;

  const input = container.querySelector("[data-input]");
  const drop = container.querySelector("[data-drop]");
  const statusEl = container.querySelector("[data-status]");
  const pasteBtn = container.querySelector("[data-paste]");
  let busy = false;

  const status = (text, isError = false) => {
    statusEl.textContent = text;
    statusEl.classList.toggle("is-error", isError);
  };
  const setBusy = (on) => {
    busy = on;
    drop.disabled = on;
    drop.classList.toggle("busy", on);
  };

  async function handleFile(file) {
    if (busy || !file) return;
    setBusy(true);
    onFile?.();
    status("Shrinking your screenshot so it travels fast…");
    try {
      const dataUrl = await compressImage(file);
      status("");
      onImage?.(dataUrl);
    } catch (err) {
      status(err instanceof UploadError ? err.message : "We couldn't open that image. Try a PNG or JPEG screenshot.", true);
    } finally {
      setBusy(false);
      input.value = ""; // lets you pick the same file again after an error
    }
  }

  // Picking a file
  drop.addEventListener("click", () => input.click());
  input.addEventListener("change", () => handleFile(input.files?.[0]));
  container.querySelector("[data-sample]").addEventListener("click", () => onSample?.());

  // Drag and drop (anywhere on the drop target, usually the whole phone)
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const onDragOver = (e) => {
    if (!isActive() || !hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    drop.classList.add("over");
  };
  const onDragLeave = (e) => {
    if (!dropTarget.contains(e.relatedTarget)) drop.classList.remove("over");
  };
  const onDrop = (e) => {
    drop.classList.remove("over");
    if (!isActive() || !hasFiles(e)) return;
    e.preventDefault();
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/") || isHeic(f)) || e.dataTransfer.files[0];
    handleFile(file);
  };
  dropTarget.addEventListener("dragover", onDragOver);
  dropTarget.addEventListener("dragleave", onDragLeave);
  dropTarget.addEventListener("drop", onDrop);
  // A file dropped next to the phone would make the browser open it and leave the app: stop that.
  const stopStray = (e) => hasFiles(e) && e.preventDefault();
  window.addEventListener("dragover", stopStray);
  window.addEventListener("drop", stopStray);

  // Paste with the keyboard
  const onPaste = (e) => {
    if (!isActive()) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.kind === "file" && i.type.startsWith("image/"));
    if (item) {
      e.preventDefault();
      handleFile(item.getAsFile());
    } else if (container.offsetParent !== null) {
      status("There's no picture on your clipboard. Take a screenshot first, then paste it.", true);
    }
  };
  document.addEventListener("paste", onPaste);

  // Paste button, for browsers that let a page read images from the clipboard (it asks permission first)
  if (navigator.clipboard?.read) {
    pasteBtn.hidden = false;
    pasteBtn.addEventListener("click", async () => {
      try {
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find((t) => t.startsWith("image/"));
          if (type) {
            const blob = await item.getType(type);
            return handleFile(new File([blob], `pasted.${type.split("/")[1]}`, { type }));
          }
        }
        status("There's no picture on your clipboard yet. Take a screenshot first.", true);
      } catch {
        status("Your browser didn't let us read the clipboard. Pick the file instead.", true);
      }
    });
  }

  return {
    pick: () => input.click(),
    handleFile,
    reset: () => status(""),
    destroy() {
      dropTarget.removeEventListener("dragover", onDragOver);
      dropTarget.removeEventListener("dragleave", onDragLeave);
      dropTarget.removeEventListener("drop", onDrop);
      window.removeEventListener("dragover", stopStray);
      window.removeEventListener("drop", stopStray);
      document.removeEventListener("paste", onPaste);
      container.replaceChildren();
    },
  };
}
