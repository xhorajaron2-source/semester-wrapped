// Node tests for lib/ai.mjs (run later with: node --test tests/).
// Everything runs in mock mode: no network, no AI credits.
import { test } from "node:test";
import assert from "node:assert/strict";

// Force mock mode BEFORE importing ai.mjs (MODELS reads env at import time).
process.env.MOCK_AI = "1";
delete process.env.OPENAI_API_KEY;
delete process.env.OPENAI_BASE_URL;

const { askJSON, aiAvailable, parseJSONLoose, MODELS } = await import("../netlify/functions/lib/ai.mjs");

test("aiAvailable() is false without gateway env / with MOCK_AI=1", () => {
  assert.equal(aiAvailable(), false);
});

test("MODELS has vision and text model ids", () => {
  assert.equal(typeof MODELS.vision, "string");
  assert.equal(typeof MODELS.text, "string");
});

test("askJSON kind=read returns the raw read shape", async () => {
  const r = await askJSON({ system: "s", prompt: "p", imageDataUrl: "data:image/jpeg;base64,AAAA", kind: "read" });
  assert.equal(r.notGrades, false);
  assert.ok(Array.isArray(r.courses) && r.courses.length > 0);
  for (const c of r.courses) {
    assert.equal(typeof c.name, "string");
    assert.equal(typeof c.grade, "number");
  }
});

test("askJSON kind=wrap returns the AI-written wrap parts", async () => {
  const w = await askJSON({ system: "s", prompt: "p", kind: "wrap" });
  assert.equal(typeof w.personaLine, "string"); // v3: the persona itself is picked in code; the AI only writes its line
  assert.ok(Array.isArray(w.blurbs));
  assert.equal(w.awards.length, 3);
  assert.ok(w.funFacts.length <= 3);
  assert.match(w.mood.color, /^#[0-9a-f]{6}$/i);
});

test("askJSON returns a fresh copy each call", async () => {
  const a = await askJSON({ kind: "wrap" });
  a.roast = "changed";
  const b = await askJSON({ kind: "wrap" });
  assert.notEqual(b.roast, "changed");
});

test("askJSON with an unknown kind throws ai_unavailable", async () => {
  await assert.rejects(askJSON({ kind: "nope" }), (e) => e.code === "ai_unavailable");
});

test("parseJSONLoose strips fences and surrounding text", () => {
  assert.deepEqual(parseJSONLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJSONLoose('Sure! {"a":2} Hope that helps'), { a: 2 });
  assert.throws(() => parseJSONLoose("not json"));
  assert.throws(() => parseJSONLoose("[1,2]"));
});
