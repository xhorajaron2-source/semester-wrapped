/* =====================================================================
   SEMESTER WRAPPED - confirm.js  (v3, Agent 2)
   The "Is this right?" step. The student sees their own screenshot (tap to
   enlarge), checks the courses (name, grade, hours), fixes anything, adds or
   removes rows, optionally taps how they study, then presses "Play my Wrapped".
   The story is built from EXACTLY these rows (CHANGES-v3 §1).
   Output: a WrapRequest (CHANGES-v3 §4) passed to onConfirm.
   ===================================================================== */

const MAX_ROWS = 15;        // wrap-core accepts 1–15 courses
const MAX_NAME = 60;        // wrap-core: names ≤ 60 characters
const MAX_HOURS = 500;      // per course
const MAX_ABSENCES = 200;

// Exact wording from CHANGES-v3 §6
const PRACTICE_TEXT = "Practice mode: reading your screenshot needs the live site. Edit these rows to match your grades — your Wrapped will use exactly what's here.";

// The optional one-tap "How do you study?" chips (CHANGES-v3 §2 A). "" = Skip.
const STYLES = [
  { value: "early", word: "Early Bird", emoji: "🌅" },
  { value: "night", word: "Night Owl", emoji: "🦉" },
  { value: "last-minute", word: "Procrastinator", emoji: "⏰" },
  { value: "steady", word: "Planner", emoji: "🗓️" },
  { value: "", word: "Skip", emoji: "" },
];

const SCALE_NAMES = {
  letter: "letter grades",
  ten: "a 10-point scale",
  gpa4: "a 4.0 scale",
  other: "a different scale",
};

// Escapes text before putting it into HTML, so a course called "<b>Art</b>" stays plain text
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// "97", "97.5", "97,5", "97%" -> number; "" -> null; anything else -> NaN
function parseNumber(text) {
  const clean = String(text ?? "").trim().replace("%", "").replace(",", ".");
  if (clean === "") return null;
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
}

// Shows numbers without needless decimals: 97 -> "97", 91.83 -> "91.8"
const show = (n) => (typeof n === "number" && Number.isFinite(n) ? String(Math.round(n * 10) / 10) : "");

let rowCounter = 0;
let mountCounter = 0;
const newRow = (course = {}) => ({
  id: `r${++rowCounter}`,
  name: String(course.name ?? "").trim().slice(0, MAX_NAME),
  grade: show(course.grade),
  hours: show(course.hours),
  field: typeof course.field === "string" && course.field ? course.field : null, // not editable, but sent along
});

/**
 * Builds the confirm screen inside `container`.
 * @param {HTMLElement} container
 * @param {object} readResult  ReadResult from /api/read-grades (or a sample)
 * @param {object} options
 * @param {(request: object) => void} options.onConfirm
 * @param {() => void} options.onRetake
 * @param {string|null} [options.image]   the screenshot (data URL or sample path), shown as a thumbnail
 * @param {boolean} [options.practice]    practice (mock) mode with the student's own upload
 * @param {boolean} [options.sample]      a ready-made sample is being shown
 */
export function mountConfirm(container, readResult, { onConfirm, onRetake, image = null, practice = false, sample = false } = {}) {
  const read = readResult || {};
  const uid = `cf${++mountCounter}`;
  let rows = (Array.isArray(read.courses) ? read.courses : []).slice(0, MAX_ROWS).map(newRow);
  if (practice) rows = [newRow()]; // never pre-fill someone else's grades: one empty row to type into
  if (!rows.length) rows.push(newRow());

  // Notes above the table. In practice mode the banner says it all, so the reader's own note is dropped.
  const warnings = practice ? [] : (Array.isArray(read.warnings) ? read.warnings.filter(Boolean).map(String) : []);
  const saysScale = warnings.some((w) => /convert|scale/i.test(w)); // the reader already explained it
  if (sample) warnings.unshift("This is a sample, so its story is ready-made. Upload your own screenshot for your real Wrapped.");
  if (!practice && read.confidence === "low") warnings.unshift("Parts of the screenshot were hard to read, so double-check these numbers.");
  if (!practice && !saysScale && read.gradeScale && SCALE_NAMES[read.gradeScale]) {
    warnings.push(`${sample ? "This school" : "Your school"} uses ${SCALE_NAMES[read.gradeScale]}; we turned them into percentages.`);
  }
  const count = rows.filter((r) => r.name).length;
  const headNote = practice
    ? "Type each course and its grade out of 100. Hours are optional."
    : `${count ? `We found <b>${count} course${count === 1 ? "" : "s"}</b>.` : "We couldn't find your courses."} Tap any box to fix it.`;

  container.innerHTML = `
    <header class="confirm-head">
      <p class="eyebrow">Step 2 of 3</p>
      <h2 id="confirm-title" tabindex="-1" data-focus>${practice ? "Type in your grades" : "Is this right?"}</h2>
      <p class="note">${headNote}</p>
    </header>
    ${practice ? `<p class="practice-banner" role="note"><b>Practice mode:</b> ${esc(PRACTICE_TEXT.replace(/^Practice mode:\s*/, ""))}</p>` : ""}
    ${image ? `
    <button type="button" class="shot" data-shot aria-haspopup="dialog">
      <img alt="" data-shot-img>
      <span class="shot-text"><b>${sample ? "The sample screenshot" : "Your screenshot"}</b><span>Tap to see it full size</span></span>
      <svg class="shot-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/></svg>
    </button>` : ""}
    ${warnings.length ? `<ul class="warnings">${warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
    <form class="sheet" novalidate>
      <table>
        <caption class="sr-only">Your courses. Edit the name, grade or hours of each course.</caption>
        <thead><tr>
          <th scope="col">Course</th>
          <th scope="col" class="num"><abbr title="Grade out of 100">Grade</abbr></th>
          <th scope="col" class="num"><abbr title="Hours in class">Hrs</abbr></th>
          <th scope="col"><span class="sr-only">Remove</span></th>
        </tr></thead>
        <tbody data-rows></tbody>
      </table>
      <button type="button" class="add-row" data-add>+ Add a course</button>
      <div class="extras">
        <label>Term <input type="text" data-term maxlength="40" placeholder="e.g. Fall 2026" autocomplete="off" value="${esc(practice ? "" : read.term)}"></label>
        <label>Missed classes <input type="text" data-absences inputmode="numeric" maxlength="3" placeholder="?" autocomplete="off" value="${esc(practice ? "" : show(read.absences))}"></label>
      </div>
      ${sample ? "" : `
      <fieldset class="styles">
        <legend>How do you study? <span>Optional</span></legend>
        <div class="chips">
          ${STYLES.map((s) => `
          <label class="chip${s.value ? "" : " chip-skip"}">
            <input type="radio" name="${uid}-style" value="${s.value}">
            <span>${s.emoji ? `<i aria-hidden="true">${s.emoji}</i> ` : ""}${s.word}</span>
          </label>`).join("")}
        </div>
      </fieldset>`}
      <p class="live-avg" data-avg-box aria-hidden="true" hidden><span>Average so far</span> <b data-avg></b></p>
    </form>
    <p class="form-error" role="alert" data-error></p>
    <div class="confirm-actions">
      <button type="button" class="btn btn-primary big" data-play>Play my Wrapped</button>
      <button type="button" class="btn btn-secondary small" data-retake>${practice || !sample ? "Retake screenshot" : "Upload my own instead"}</button>
    </div>
    ${image ? `
    <dialog class="shot-view" data-view aria-label="${sample ? "The sample screenshot" : "Your screenshot"}, full size">
      <img alt="${sample ? "The sample grades screenshot" : "Your grades screenshot"}" data-view-img>
      <button type="button" class="btn btn-primary small" data-view-close>Close</button>
    </dialog>` : ""}`;

  const form = container.querySelector("form");
  const tbody = container.querySelector("[data-rows]");
  const addBtn = container.querySelector("[data-add]");
  const errorEl = container.querySelector("[data-error]");
  const avgEl = container.querySelector("[data-avg]");
  const avgBox = container.querySelector("[data-avg-box]");
  const termInput = container.querySelector("[data-term]");
  const absInput = container.querySelector("[data-absences]");

  // ---- The screenshot: thumbnail + full-size view (a modal <dialog>: Esc closes, focus stays inside) ----
  if (image) {
    const shotBtn = container.querySelector("[data-shot]");
    const view = container.querySelector("[data-view]");
    container.querySelector("[data-shot-img]").src = image;
    container.querySelector("[data-view-img]").src = image;
    const close = () => view.open && view.close();
    shotBtn.addEventListener("click", () => {
      if (typeof view.showModal === "function") view.showModal();
      else window.open(image, "_blank", "noopener"); // very old browsers: open it in a new tab
    });
    container.querySelector("[data-view-close]").addEventListener("click", close);
    // A tap on the dark backdrop (outside the picture) closes it too
    view.addEventListener("click", (e) => { if (e.target === view) close(); });
    view.addEventListener("close", () => shotBtn.focus({ preventScroll: true }));
  }

  function render() {
    tbody.innerHTML = rows.map((row, i) => {
      const label = row.name || `Course ${i + 1}`;
      return `
        <tr data-id="${row.id}">
          <td><input type="text" data-k="name" maxlength="${MAX_NAME}" autocomplete="off" placeholder="Course name"
                aria-label="Course ${i + 1} name" value="${esc(row.name)}"></td>
          <td class="num"><input type="text" data-k="grade" inputmode="decimal" maxlength="5" autocomplete="off" placeholder="0–100"
                aria-label="${esc(label)} grade, 0 to 100" value="${esc(row.grade)}"></td>
          <td class="num"><input type="text" data-k="hours" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="?"
                aria-label="${esc(label)} hours in class (optional)" value="${esc(row.hours)}"></td>
          <td><button type="button" class="row-x" data-remove aria-label="Remove ${esc(label)}"${rows.length === 1 ? " disabled" : ""}>×</button></td>
        </tr>`;
    }).join("");
    addBtn.hidden = rows.length >= MAX_ROWS;
    updateAverage();
  }

  // A live average under the table: a tiny preview that makes editing feel worth it
  function updateAverage() {
    const grades = rows.map((r) => parseNumber(r.grade)).filter((g) => Number.isFinite(g) && g >= 0 && g <= 100);
    avgBox.hidden = !grades.length;
    const next = grades.length ? `${show(grades.reduce((a, b) => a + b, 0) / grades.length)}%` : "";
    if (avgEl.textContent !== next) {
      avgEl.textContent = next;
      // A tiny pop each time the number changes (restarting the CSS animation)
      avgEl.classList.remove("bump");
      void avgEl.offsetWidth;
      avgEl.classList.add("bump");
    }
  }

  // Typing in a cell updates our list and clears any red error on that cell
  tbody.addEventListener("input", (e) => {
    const inputEl = e.target.closest("input[data-k]");
    if (!inputEl) return;
    const row = rows.find((r) => r.id === inputEl.closest("tr").dataset.id);
    row[inputEl.dataset.k] = inputEl.value;
    inputEl.removeAttribute("aria-invalid");
    if (inputEl.dataset.k === "grade") updateAverage();
  });

  tbody.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove]");
    if (!btn || rows.length === 1) return;
    const index = rows.findIndex((r) => r.id === btn.closest("tr").dataset.id);
    rows.splice(index, 1);
    render();
    // Keep keyboard users in a sensible place: the next row's remove button, or "Add a course"
    const next = tbody.querySelectorAll("[data-remove]")[Math.min(index, rows.length - 1)];
    (next && !next.disabled ? next : addBtn).focus();
  });

  addBtn.addEventListener("click", () => {
    if (rows.length >= MAX_ROWS) return;
    rows.push(newRow()); // a new row has no field: the server/wrap-core works it out from the name
    render();
    tbody.querySelector("tr:last-child input")?.focus();
  });

  container.querySelector("[data-retake]").addEventListener("click", () => onRetake?.());

  // Checks every cell. Returns the WrapRequest, or null after marking the problems.
  function validate() {
    tbody.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    absInput.removeAttribute("aria-invalid");
    const problems = [];
    const courses = [];
    const mark = (rowId, key, message) => {
      const el = tbody.querySelector(`tr[data-id="${rowId}"] [data-k="${key}"]`);
      el?.setAttribute("aria-invalid", "true");
      problems.push({ el, message });
    };

    rows.forEach((row) => {
      const name = row.name.trim();
      const grade = parseNumber(row.grade);
      const hours = parseNumber(row.hours);
      if (!name && grade === null && hours === null) return; // a completely empty row is simply ignored
      if (!name) mark(row.id, "name", "Every course needs a name.");
      if (grade === null || !Number.isFinite(grade) || grade < 0 || grade > 100) {
        mark(row.id, "grade", "Grades must be a number from 0 to 100.");
      }
      if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > MAX_HOURS)) {
        mark(row.id, "hours", `Hours must be a number from 0 to ${MAX_HOURS}, or empty.`);
      }
      courses.push({
        name: name.slice(0, MAX_NAME),
        grade: Math.round(grade * 10) / 10,
        hours: hours === null ? null : Math.round(hours),
        field: row.field,
      });
    });

    const absences = parseNumber(absInput.value);
    if (absences !== null && (!Number.isInteger(absences) || absences < 0 || absences > MAX_ABSENCES)) {
      absInput.setAttribute("aria-invalid", "true");
      problems.push({ el: absInput, message: `Missed classes must be a whole number from 0 to ${MAX_ABSENCES}, or empty.` });
    }
    if (!problems.length && !courses.length) {
      const firstName = tbody.querySelector('[data-k="name"]');
      problems.push({ el: firstName || addBtn, message: "Add at least one course with its grade to play your Wrapped." });
    }

    if (problems.length) {
      errorEl.textContent = problems[0].message + (problems.length > 1 ? ` (${problems.length} boxes need a look.)` : "");
      problems[0].el?.focus();
      return null;
    }
    errorEl.textContent = "";
    const term = termInput.value.trim();
    const picked = form.querySelector(`input[name="${uid}-style"]:checked`)?.value || "";
    return {
      courses,
      absences,
      term: term || null,
      studyStyle: STYLES.some((s) => s.value && s.value === picked) ? picked : null,
      sample: false,
    };
  }

  function submit() {
    const request = validate();
    if (request) onConfirm?.(request);
  }
  container.querySelector("[data-play]").addEventListener("click", submit);
  form.addEventListener("submit", (e) => { // Enter inside a box also plays
    e.preventDefault();
    submit();
  });

  render();
}
