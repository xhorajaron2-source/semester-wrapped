// api.js: the ONLY way the front end talks to the back end (CONTRACT §7, CHANGES-v3 §4–§6).
//
//   readGrades(dataUrl) -> ReadResult      POST /api/read-grades
//   wrap(request)       -> WrapResult      POST /api/wrap
//   getWrap(id)         -> WrapResult      GET  /api/wrap/:id   (a saved Wrapped, for share links)
//   isMock()            -> boolean
//   ApiError            {code, message}    thrown on every failure
//
// Mock ("practice") mode lets the whole app run on a plain static server
// (python -m http.server) where the Netlify Functions do not exist.
// It turns on when:
//   1. the URL has ?mock=1, OR
//   2. the page is served from localhost / 127.0.0.1 / file:, OR
//   3. a real call fails with a network error or a non-JSON 404 (functions
//      missing); we then remember it for the rest of the browser session.
// ?mock=0 forces REAL calls even on localhost (for `netlify dev`).
//
// v3: mock mode is HONEST. It cannot read a screenshot, so readGrades returns
// one empty row (the confirm screen explains why), and wrap() builds the story
// from EXACTLY the rows the student confirmed, using the same pure code the
// server uses (shared/wrap-core.mjs), with its kind template texts instead of AI.
// The ready-made samples never come through here: main.js loads them from js/sample.js.

const MOCK_DELAY_MS = 1200; // feels like the AI is "reading"
const REAL_TIMEOUT_MS = 40_000; // longer than the server's 25 s AI timeout
const SESSION_KEY = "sw-mock"; // sessionStorage flag for rule 3
const WRAPS_KEY = "sw-wraps"; // sessionStorage: wraps built in mock mode, so /?w=<id> works this session
const MAX_SAVED_WRAPS = 12;

// Resolved relative to THIS file, so it works from any page (index.html, tests/...).
const CORE_URL = new URL("../shared/wrap-core.mjs", import.meta.url).href;

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ApiError";
    this.code = code; // a server error code, or "timeout" / "network" / "not_found"
  }
}

// ---------------------------------------------------------------------------
// Mock switch
// ---------------------------------------------------------------------------
function queryMock() {
  try {
    return new URLSearchParams(location.search).get("mock");
  } catch {
    return null;
  }
}

function isLocalHost() {
  if (typeof location === "undefined") return true;
  if (location.protocol === "file:") return true;
  const h = location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || h === "";
}

function sessionFlag() {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false; // storage blocked (privacy mode): just don't remember
  }
}

let memoryFlag = false; // backup when sessionStorage is unavailable

function rememberMock() {
  memoryFlag = true;
  try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* ignore */ }
}

export function isMock() {
  const q = queryMock();
  if (q === "1") return true;
  if (q === "0") return false;
  return isLocalHost() || sessionFlag() || memoryFlag;
}

// ---------------------------------------------------------------------------
// Mock responses
// ---------------------------------------------------------------------------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (v) => JSON.parse(JSON.stringify(v));

// The shared wrap logic, loaded only when mock mode needs it (a dynamic import,
// so a problem in that file can never stop the rest of the app from starting).
let corePromise = null;
function loadCore() {
  corePromise ??= import(CORE_URL).catch((err) => {
    corePromise = null; // allow another try later
    console.warn("[api] could not load shared/wrap-core.mjs", err);
    throw new ApiError("server_error", "Practice mode couldn't load its story builder. Please reload and try again.");
  });
  return corePromise;
}

// Mock "reading": we can't read pictures without the live site, so hand back one
// empty row for the student to fill in. `practice: true` tells the confirm screen why.
async function mockReadGrades() {
  await wait(MOCK_DELAY_MS);
  return {
    courses: [{ name: "", grade: null, hours: null, field: null }],
    absences: null,
    term: null,
    gradeScale: "percent",
    confidence: "high",
    warnings: ["Practice mode: reading your screenshot needs the live site."],
    practice: true,
  };
}

// Wraps built in mock mode live in sessionStorage (this tab only) so /?w=<id> works.
const memoryWraps = new Map(); // backup when sessionStorage is unavailable
function savedWraps() {
  try {
    const all = JSON.parse(sessionStorage.getItem(WRAPS_KEY) || "{}");
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}
function saveWrap(result) {
  memoryWraps.set(result.id, clone(result));
  try {
    const all = savedWraps();
    delete all[result.id];
    all[result.id] = result;
    const ids = Object.keys(all);
    for (const old of ids.slice(0, Math.max(0, ids.length - MAX_SAVED_WRAPS))) delete all[old];
    sessionStorage.setItem(WRAPS_KEY, JSON.stringify(all));
  } catch { /* storage full or blocked: the memory copy still works until reload */ }
}

async function mockWrap(request) {
  const [core] = await Promise.all([loadCore(), wait(MOCK_DELAY_MS)]);
  let result;
  try {
    // Like the live site: every run is a new Wrapped (new id, new awards and roast).
    const clean = core.validateRequest(request);
    result = core.buildWrap(clean);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err?.code || "bad_request", err?.message || "Some of those rows don't look right. Check them and try again.");
  }
  saveWrap(result);
  return clone(result);
}

async function mockGetWrap(id) {
  await wait(300);
  const found = savedWraps()[id] || memoryWraps.get(id);
  if (!found) throw new ApiError("not_found", "We couldn't find that Wrapped.");
  return clone(found);
}

// ---------------------------------------------------------------------------
// Real calls
// ---------------------------------------------------------------------------
// Sentinel: "the functions are not there, use mock instead".
const FALL_BACK = Symbol("fallback");

async function request(path, { method = "GET", body } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REAL_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === "AbortError") {
      throw new ApiError("timeout", "That took too long. Please try again, or try a sample instead.");
    }
    // TypeError = network error (offline, CORS, no server): rule 3.
    if (queryMock() === "0") throw new ApiError("network", "Could not reach the server. Check your connection and try again.");
    return FALL_BACK;
  }
  clearTimeout(timer);

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  // A 404 WITH our JSON error body is a real answer (for example "no Wrapped with that id").
  // A 404 without it (the host's HTML page) means "functions not deployed": rule 3.
  if (res.status === 404 && !(data && typeof data.error === "string") && queryMock() !== "0") return FALL_BACK;

  if (!res.ok) {
    if (data && typeof data.error === "string") {
      throw new ApiError(data.error, data.message || "Something went wrong. Please try again.");
    }
    if (res.status === 404) throw new ApiError("not_found", "We couldn't find that.");
    if (res.status === 429) throw new ApiError("rate_limited", "Lots of students at once! Please wait a minute and try again.");
    if (res.status === 413) throw new ApiError("too_large", "That image is too big. Try a smaller screenshot.");
    throw new ApiError("server_error", "Something went wrong on our side. Please try again, or try a sample instead.");
  }
  if (!data || typeof data !== "object") {
    throw new ApiError("server_error", "The server sent an unexpected answer. Please try again.");
  }
  return data;
}

// Runs the real call, or the mock if we are (or just became) in mock mode.
async function call(path, opts, mockFn) {
  if (isMock()) return mockFn();
  const data = await request(path, opts);
  if (data === FALL_BACK) {
    rememberMock();
    console.info("[api] functions not reachable, switching to practice (mock) mode for this session");
    return mockFn();
  }
  return data;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export function readGrades(dataUrl) {
  return call("/api/read-grades", { method: "POST", body: { image: dataUrl, sample: false } }, mockReadGrades);
}

export function wrap(wrapRequest) {
  return call("/api/wrap", { method: "POST", body: wrapRequest }, () => mockWrap(wrapRequest));
}

// Ids are short and URL-safe (base36 / nanoid style); anything else can't exist.
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export async function getWrap(id) {
  const clean = String(id ?? "").trim();
  if (!ID_RE.test(clean)) throw new ApiError("not_found", "That link doesn't look right.");
  return call(`/api/wrap/${encodeURIComponent(clean)}`, { method: "GET" }, () => mockGetWrap(clean));
}
