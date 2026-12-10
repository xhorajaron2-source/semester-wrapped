// netlify/functions/get-wrap.mjs — GET /api/wrap/:id (v3)
//
// Opens a saved Wrapped for share links like https://<site>/?w=<id>.
// Returns the stored WrapResult, or 404 JSON if the id is unknown.
//
// Routing: Functions v2 `config.path` uses URLPattern syntax; named groups
// such as ":id" arrive on `context.params` (docs.netlify.com/build/functions/
// configuration, "Routing"). ":id" needs a non-empty segment, so this never
// catches POST /api/wrap, which wrap.mjs serves on its own exact path.

import { json, rateLimit } from "./lib/guard.mjs";
import { getWrap, ID_RE } from "./lib/db.mjs";

export const config = { path: "/api/wrap/:id" };

export default async (req, context) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return json(405, { error: "method_not_allowed", message: "Use GET to open a saved Wrapped." }, { allow: "GET" });
    }

    // Cheap brake against someone scanning ids (each lookup wakes the DB).
    if (!rateLimit(req, context, { key: "get-wrap", perMinute: 60 })) {
      return json(429, { error: "rate_limited", message: "Too many requests. Wait a minute and try again." }, { "retry-after": "60" });
    }

    // Prefer context.params; fall back to the last URL segment (tests, other runtimes).
    let id = context && context.params && context.params.id;
    if (!id) {
      try { id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).pop() || ""); } catch { id = ""; }
    }
    if (typeof id !== "string" || !ID_RE.test(id)) {
      return json(400, { error: "bad_request", message: "That share link doesn't look right." });
    }

    // getWrap never throws; null = unknown id (or the DB is asleep/unreachable).
    const result = await getWrap(id);
    if (!result) {
      return json(404, { error: "not_found", message: "We couldn't find that Wrapped. Make your own instead!" });
    }

    // A saved recap never changes, so browsers and the CDN may keep it 5 minutes.
    return json(200, result, {
      "cache-control": "public, max-age=300",
      "netlify-cdn-cache-control": "public, max-age=300",
    });
  } catch (err) {
    console.error("[get-wrap] failed:", err && err.message);
    return json(500, { error: "server_error", message: "Something went wrong on our side. Please try again." });
  }
};
