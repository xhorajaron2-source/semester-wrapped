// ai.mjs: the ONE place that talks to Netlify AI Gateway (Agent 10, CONTRACT §8).
//
// How the gateway works (verified on docs.netlify.com/build/ai-gateway, 2026-12-10):
// after the first production deploy Netlify injects OPENAI_API_KEY and
// OPENAI_BASE_URL into every Function. `new OpenAI()` from the official `openai`
// SDK reads both, so we need no keys of our own. chat.completions is the
// documented endpoint. Tokens are billed as credits: $1 of provider price = 180
// credits, and the Free plan has a HARD cap of 300 credits/month. That is why
// this file uses a cheap model, a small max_tokens, one overall timeout and at
// most ONE retry for bad JSON.
//
// Mock mode: if MOCK_AI=1, or the gateway env vars are missing (local dev, or
// before the first deploy), askJSON() returns canned answers from
// mock-fixtures.mjs instead. Zero credits, same shapes.

import { getFixture } from "./mock-fixtures.mjs";

// ---------------------------------------------------------------------------
// Model choice (prices from the Netlify AI pricing table, USD per 1M tokens):
//
//   gpt-6-luna    $0.10 in / $0.50 out  <- primary. Cheapest current OpenAI
//                 model on the gateway, used in Netlify's own quickstart.
//   gpt-4.1-mini  $0.40 in / $1.60 out  <- fallback. Long-proven vision +
//                 JSON mode on chat.completions, used only if the primary
//                 model rejects the request (400/404, e.g. no image input).
//
// We stay on OpenAI models because the contract uses the `openai` SDK and
// OPENAI_BASE_URL only routes to OpenAI models (Gemini/Claude have their own
// base URLs). Netlify's pricing table does not say which models accept
// images, so vision on gpt-6-luna is UNVERIFIED until the first deploy;
// the automatic fallback covers that case.
//
// Credit estimate per call (180 credits per $1):
//   read (1 screenshot ~1280px ≈ 1.5-2.5k image tokens + ~500 prompt,
//         ~500 output):  gpt-6-luna ≈ 0.0005 $ ≈ 0.1 credit
//                        gpt-4.1-mini ≈ 0.002 $ ≈ 0.35 credit
//   wrap (~1k in, ~700 out, text only):
//                        gpt-6-luna ≈ 0.00045 $ ≈ 0.08 credit
//                        gpt-4.1-mini ≈ 0.0015 $ ≈ 0.27 credit
//   => one full real run ≈ 0.2 credits (luna) / 0.6 credits (fallback),
//      i.e. roughly 500-1500 runs per 300-credit month (minus deploy costs).
//
// Override without code changes: set AI_VISION_MODEL / AI_TEXT_MODEL in the
// Netlify UI (NOT OPENAI_* vars: setting those overrides the gateway).
// ---------------------------------------------------------------------------
export const MODELS = {
  vision: process.env.AI_VISION_MODEL || "gpt-6-luna",
  text: process.env.AI_TEXT_MODEL || "gpt-6-luna",
};
const FALLBACK_MODEL = "gpt-4.1-mini";

// USD per 1M tokens [input, output], only used for the cost log line.
const PRICES = {
  "gpt-6-luna": [0.1, 0.5],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-5.4-nano": [0.2, 1.25],
};
const CREDITS_PER_USD = 180;

// The whole askJSON call (all attempts together) must finish in 25 s, so the
// browser's 40 s timeout in js/api.js always fires after ours.
const TIMEOUT_MS = 25_000;

// True when we should NOT call the real gateway.
function mockMode() {
  return process.env.MOCK_AI === "1" || !process.env.OPENAI_API_KEY || !process.env.OPENAI_BASE_URL;
}

// Can we reach the real AI? (false in mock mode). Callers may use it to skip
// AI work entirely, e.g. to go straight to a deterministic fallback.
export function aiAvailable() {
  return !mockMode();
}

// All failures leave this file as Error{code:"ai_unavailable"} so callers can
// map them to the §6 error code (or to their own fallback) with one check.
function aiError(message, cause) {
  const err = new Error(message);
  err.code = "ai_unavailable";
  err.status = 503;
  if (cause) err.cause = cause;
  return err;
}

// Turns the model's text into an object. Models sometimes wrap JSON in
// ```json fences or add a sentence around it, so we strip that first.
// Exported for tests.
export function parseJSONLoose(text) {
  if (typeof text !== "string") throw new Error("empty reply");
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1].trim();
  try {
    const v = JSON.parse(t);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch { /* try the brace slice below */ }
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a !== -1 && b > a) {
    const v = JSON.parse(t.slice(a, b + 1)); // throws if still invalid
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  }
  throw new Error("reply is not a JSON object");
}

// Newer OpenAI models (gpt-5*, gpt-6*, o-series) are reasoning models: they
// want reasoning_effort and may reject a custom temperature. "none" keeps
// them fast and cheap (no hidden thinking tokens), like Netlify's quickstart.
function isReasoningModel(model) {
  return /^(gpt-5|gpt-6|o\d)/.test(model);
}

// Lazily create the client so mock mode never needs the `openai` package.
let clientPromise = null;
function getClient() {
  if (!clientPromise) {
    clientPromise = import("openai").then(({ default: OpenAI }) =>
      // No args: the SDK reads the gateway's OPENAI_API_KEY/OPENAI_BASE_URL.
      // maxRetries 0: we control retries ourselves (each retry costs credits).
      new OpenAI({ maxRetries: 0, timeout: TIMEOUT_MS })
    );
  }
  return clientPromise;
}

function logUsage({ kind, model, usage, ms, attempt }) {
  const inT = usage?.prompt_tokens ?? 0;
  const outT = usage?.completion_tokens ?? 0;
  const [pi, po] = PRICES[model] || [0, 0];
  const credits = ((inT * pi + outT * po) / 1e6) * CREDITS_PER_USD;
  // One line per call so the Netlify function log doubles as a cost monitor.
  console.log(`[ai] kind=${kind} model=${model} attempt=${attempt} in=${inT} out=${outT} credits≈${credits.toFixed(4)} ms=${ms}`);
}

/**
 * Ask the model for a JSON object.
 * @param {object} o
 * @param {string} o.system         system prompt
 * @param {string} o.prompt         user prompt
 * @param {string|null} o.imageDataUrl  "data:image/jpeg;base64,..." for vision
 * @param {number} o.maxTokens      output cap (keeps cost predictable)
 * @param {number} o.temperature
 * @param {"read"|"wrap"} o.kind    which mock fixture to use in mock mode
 * @returns {Promise<object>} parsed JSON object
 * @throws Error with code "ai_unavailable"
 */
export async function askJSON({ system, prompt, imageDataUrl = null, maxTokens = 700, temperature = 0.7, kind } = {}) {
  if (mockMode()) {
    const fixture = getFixture(kind);
    if (!fixture) throw aiError(`No mock fixture for kind "${kind}"`);
    console.log(`[ai] kind=${kind} model=mock credits≈0`);
    await new Promise((r) => setTimeout(r, 300)); // feel a bit like a real call
    return fixture;
  }

  const deadline = Date.now() + TIMEOUT_MS;
  const client = await getClient().catch((e) => { clientPromise = null; throw aiError("openai SDK not installed", e); });

  // JSON mode requires the word "JSON" in the messages; this line guarantees it.
  const sys = `${system || ""}\nAnswer with one valid JSON object only. No markdown, no code fences.`.trim();
  const userContent = imageDataUrl
    ? [
        { type: "text", text: prompt || "" },
        // detail "high" so small table text in a screenshot stays readable;
        // the client already shrinks images to <=1280 px to bound the cost.
        { type: "image_url", image_url: { url: imageDataUrl, detail: "high" } },
      ]
    : prompt || "";
  const messages = [
    { role: "system", content: sys },
    { role: "user", content: userContent },
  ];

  let model = imageDataUrl ? MODELS.vision : MODELS.text;
  // Optional params we drop one by one if a model says it does not support them
  // (a rejected 400 request costs nothing).
  const dropped = new Set();
  let jsonRetryUsed = false;
  let attempt = 0;
  let lastErr = null;

  while (attempt < 6) {
    attempt++;
    const remaining = deadline - Date.now();
    if (remaining < 1000) break;

    const params = {
      model,
      messages,
      // max_completion_tokens is the current name; it works for old and new models.
      max_completion_tokens: maxTokens,
    };
    if (!dropped.has("response_format")) params.response_format = { type: "json_object" };
    if (isReasoningModel(model)) {
      if (!dropped.has("reasoning_effort")) params.reasoning_effort = "none";
    } else if (!dropped.has("temperature")) {
      params.temperature = temperature;
    }

    const t0 = Date.now();
    let res;
    try {
      res = await client.chat.completions.create(params, { timeout: remaining });
    } catch (err) {
      lastErr = err;
      const status = err?.status;
      const msg = String(err?.message || "").toLowerCase();
      console.log(`[ai] kind=${kind} model=${model} attempt=${attempt} error status=${status ?? "-"} ${String(err?.message || err).slice(0, 160)}`);
      if (status === 400) {
        // Unsupported optional parameter? Drop it and try again (free).
        const bad = ["response_format", "reasoning_effort", "temperature"].find((p) => msg.includes(p) && !dropped.has(p));
        if (bad) { dropped.add(bad); continue; }
      }
      if ((status === 400 || status === 404) && model !== FALLBACK_MODEL) {
        // Model missing or e.g. no image support: switch to the proven model once.
        model = FALLBACK_MODEL;
        dropped.clear();
        continue;
      }
      // 401/403 (gateway off), 429 (rate/credit limit), 5xx, timeout: give up.
      // Callers then show a friendly message or use their deterministic fallback.
      break;
    }

    logUsage({ kind, model, usage: res?.usage, ms: Date.now() - t0, attempt });
    const text = res?.choices?.[0]?.message?.content;
    try {
      return parseJSONLoose(text);
    } catch (err) {
      lastErr = err;
      if (jsonRetryUsed) break;
      // Retry ONCE with a nudge that shows the model its own broken answer.
      jsonRetryUsed = true;
      messages.push(
        { role: "assistant", content: String(text || "").slice(0, 4000) },
        { role: "user", content: "That was not valid JSON. Return valid JSON only: one object, no extra text." }
      );
    }
  }

  throw aiError("The AI is unavailable right now", lastErr);
}
