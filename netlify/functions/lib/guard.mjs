// lib/guard.mjs — small safety helpers shared by every function (Agent 9).
// Why: the free Netlify plan has a hard credit cap, so we must reject junk,
// oversized uploads and request floods *before* anything calls the AI Gateway.
// Every error goes out as the same JSON shape: { error: code, message }.

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

// A GuardError carries one of the contract's error codes (CONTRACT §6).
export class GuardError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "GuardError";
    this.code = code;
  }
}

// Map contract error codes to HTTP statuses. Unknown codes become 500.
const STATUS = {
  bad_request: 400,
  method_not_allowed: 405,
  forbidden: 403,
  too_large: 413,
  rate_limited: 429,
  not_grades: 422,
  ai_unavailable: 503,
  server_error: 500,
};

// Friendly default text, used when a thrown error has no message of its own.
const DEFAULT_MESSAGE = {
  bad_request: "That request didn't look right. Please try again.",
  method_not_allowed: "This endpoint doesn't support that method.",
  forbidden: "This request isn't allowed from here.",
  too_large: "That's too much to send at once. Try a smaller screenshot or fewer courses.",
  rate_limited: "Whoa, that's a lot of requests! Wait a minute and try again, or try the sample.",
  not_grades: "We couldn't find a list of grades in that image. Try another screenshot or the sample.",
  ai_unavailable: "Our AI is taking a nap right now. Please try again soon, or try the sample.",
  server_error: "Something went wrong on our side. Please try again, or try the sample.",
};

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

// json(status, body, extraHeaders) → Response with JSON body.
// no-store by default: results are personal, so browsers/CDN must not cache them.
export function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

// errorResponse(err) → JSON error Response following CONTRACT §6.
// Accepts GuardError, ApiError-like objects ({code, message}), or any Error.
// Unknown errors are logged but never leak stack traces to the user.
export function errorResponse(err) {
  const code = err && typeof err.code === "string" && STATUS[err.code] ? err.code : "server_error";
  if (code === "server_error") console.error("[guard] unexpected error:", err);
  // Only pass through our own messages; a raw internal message could leak details.
  const known = err && (err instanceof GuardError || err.name === "ApiError");
  const message = known && err.message && err.message !== code ? err.message : DEFAULT_MESSAGE[code];
  const headers = code === "rate_limited" ? { "retry-after": "60" } : {};
  return json(STATUS[code], { error: code, message }, headers);
}

// methodNotAllowed(allowed) → 405 JSON response. Callers do: if (req.method !== "POST") return methodNotAllowed("POST");
export function methodNotAllowed(allowed = "POST") {
  return json(405, { error: "method_not_allowed", message: DEFAULT_MESSAGE.method_not_allowed }, { allow: allowed });
}

// ---------------------------------------------------------------------------
// Request body
// ---------------------------------------------------------------------------

// readJsonBody(req, { maxBytes }) → parsed object, or throws GuardError.
// Default 2 MB: a compressed 1280px JPEG as base64 is ~1.5 MB at most.
export async function readJsonBody(req, { maxBytes = 2_000_000 } = {}) {
  // Cheap early reject using the declared length (can be missing or wrong, so we re-check below).
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new GuardError("too_large", DEFAULT_MESSAGE.too_large);

  let text;
  try {
    text = await req.text();
  } catch {
    throw new GuardError("bad_request", "We couldn't read that request.");
  }
  // Byte length, not character length (base64 is ASCII, but names may not be).
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new GuardError("too_large", DEFAULT_MESSAGE.too_large);
  }
  if (!text.trim()) throw new GuardError("bad_request", "The request was empty.");

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new GuardError("bad_request", "The request wasn't valid JSON.");
  }
  // We only ever expect a JSON object, never an array or a bare value.
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new GuardError("bad_request", "The request should be a JSON object.");
  }
  return body;
}

// ---------------------------------------------------------------------------
// Rate limiting (best effort)
// ---------------------------------------------------------------------------

// Module-level Map survives between calls while the function instance is warm.
// It is per-instance, so it is NOT a hard global limit — just a cheap brake
// against one browser hammering the AI. Key: "<key>|<ip>|<minute>" → count.
const buckets = new Map();
const MAX_BUCKETS = 5000; // keeps memory bounded if many IPs show up

// rateLimit(req, context, { key, perMinute }) → true if allowed, false if over the limit.
export function rateLimit(req, context, { key = "default", perMinute = 10 } = {}) {
  const ip =
    (context && context.ip) ||
    req.headers.get("x-nf-client-connection-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "unknown";
  const minute = Math.floor(Date.now() / 60_000);

  // Drop buckets from earlier minutes so the Map doesn't grow forever.
  if (buckets.size > MAX_BUCKETS) buckets.clear();
  for (const k of buckets.keys()) {
    if (!k.endsWith(`|${minute}`)) buckets.delete(k);
  }

  const bucketKey = `${key}|${ip}|${minute}`;
  const count = (buckets.get(bucketKey) || 0) + 1;
  buckets.set(bucketKey, count);
  return count <= perMinute;
}

// ---------------------------------------------------------------------------
// Origin check (basic, best effort)
// ---------------------------------------------------------------------------

// isAllowedOrigin(req) → true if the request comes from our own site,
// localhost, or a Netlify deploy preview. Requests with no Origin header
// (curl, server-to-server, same-origin GET in some browsers) are allowed:
// this is a speed bump against other websites spending our AI credits,
// not real authentication.
export function isAllowedOrigin(req) {
  const origin = req.headers.get("origin");
  if (!origin) return true;

  let originHost;
  try {
    originHost = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }

  // Same host as the function itself (works for custom domains too).
  let selfHost = "";
  try {
    selfHost = new URL(req.url).hostname.toLowerCase();
  } catch {
    /* ignore */
  }
  if (originHost === selfHost) return true;

  // Local development.
  if (originHost === "localhost" || originHost === "127.0.0.1" || originHost === "[::1]" || originHost === "::1") {
    return true;
  }

  // Netlify site URLs and deploy previews: <site>.netlify.app, deploy-preview-1--<site>.netlify.app
  if (originHost.endsWith(".netlify.app")) {
    // Only our own site's previews: they share the "<site>.netlify.app" suffix with selfHost.
    const siteName = selfHost.endsWith(".netlify.app") ? selfHost.slice(0, -".netlify.app".length).split("--").pop() : "";
    if (!siteName) return true; // custom domain: we can't tell the site name, so allow netlify.app
    const originSite = originHost.slice(0, -".netlify.app".length).split("--").pop();
    return originSite === siteName;
  }
  return false;
}
