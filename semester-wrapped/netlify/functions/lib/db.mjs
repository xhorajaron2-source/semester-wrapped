// lib/db.mjs — everything that touches Netlify Database lives here (v3).
//
// Netlify Database = managed Postgres. On Netlify, `@netlify/database` finds
// the right database by itself (production, or a branch for deploy previews),
// so no passwords or env vars are needed in code.
//   docs: https://docs.netlify.com/build/data-and-storage/netlify-database/api/
//
// What we store (v3.4): finished recaps, so share links (/?w=<id>) work. No cache:
// making your Wrapped again should give new awards and jokes. A recap contains
// course names, grades and the AI's text — never the screenshot, never a
// name or student ID. No "you vs everyone" any more.
//
// Golden rules of this file:
//   1. No function ever throws. On any DB error we log it and return null,
//      so a wrap still works (the share link just may not open later).
//   2. No database (local preview, tests, package missing) -> in-memory
//      fallback, so things still "work" while the function instance lives.
//   3. Keep usage tiny: single-row inserts and primary-key lookups only.

// ---------------------------------------------------------------------------
// Connecting (lazily, once per function instance)
// ---------------------------------------------------------------------------
let dbPromise = null; // resolves to a db client, or null = "use memory"

function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        // Dynamic import: if the package is missing (tests, browser), use memory.
        const mod = await import("@netlify/database");
        // getConnectionString() throws when we're not on Netlify / netlify dev.
        let configured = Boolean(globalThis.process?.env?.NETLIFY_DB_URL);
        if (!configured) {
          try { configured = Boolean(mod.getConnectionString()); } catch { configured = false; }
        }
        if (!configured) return null;
        return mod.getDatabase();
      } catch (err) {
        console.warn("[db] @netlify/database unavailable, using in-memory fallback:", err?.message);
        return null;
      }
    })();
  }
  return dbPromise;
}

// The DB sleeps after idle minutes; the first query can be slow. Cap each
// query so a sleepy DB never makes the whole request time out.
const QUERY_TIMEOUT_MS = 8000;
function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("db query timeout")), QUERY_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// In-memory fallback (lives only as long as this function instance)
// ---------------------------------------------------------------------------
const memory = { wraps: new Map() };
const MEMORY_MAX = 300;

function remember(map, key, value) {
  map.set(key, value);
  // Maps remember insertion order: drop the oldest when full.
  if (map.size > MEMORY_MAX) map.delete(map.keys().next().value);
}

// ---------------------------------------------------------------------------
// Input checks (never trust what callers pass)
// ---------------------------------------------------------------------------
const MAX_RESULT_BYTES = 60_000; // a WrapResult is ~3–6 KB; refuse anything weirdly big
export const ID_RE = /^[A-Za-z0-9_-]{6,32}$/;

const validId = (id) => typeof id === "string" && ID_RE.test(id);

// Result -> JSON string, or null if unusable/too big.
function toJson(result) {
  if (!result || typeof result !== "object") return null;
  const s = JSON.stringify(result);
  return s.length <= MAX_RESULT_BYTES ? s : null;
}

// JSONB normally comes back as an object; parse just in case it's a string.
function fromRow(rows) {
  const v = rows?.[0]?.result;
  if (!v) return null;
  return typeof v === "string" ? JSON.parse(v) : v;
}

// ---------------------------------------------------------------------------
// Saved recaps (share links)
// ---------------------------------------------------------------------------

// Returns true when stored, null on failure.
export async function saveWrap(id, result) {
  try {
    const s = toJson(result);
    if (!validId(id) || !s) return null;
    const db = await getDb();
    if (!db) {
      remember(memory.wraps, id, JSON.parse(s));
      return true;
    }
    // Values in ${} are sent as parameters (safe from SQL injection).
    await withTimeout(db.sql`
      INSERT INTO wraps (id, result) VALUES (${id}, ${s}::jsonb)
      ON CONFLICT (id) DO NOTHING`);
    return true;
  } catch (err) {
    console.error("[db] saveWrap failed:", err?.message);
    return null;
  }
}

// Returns the stored WrapResult, or null (unknown id or DB problem).
export async function getWrap(id) {
  try {
    if (!validId(id)) return null;
    const db = await getDb();
    if (!db) {
      const v = memory.wraps.get(id);
      return v ? JSON.parse(JSON.stringify(v)) : null;
    }
    return fromRow(await withTimeout(db.sql`SELECT result FROM wraps WHERE id = ${id} LIMIT 1`));
  } catch (err) {
    console.error("[db] getWrap failed:", err?.message);
    return null;
  }
}
