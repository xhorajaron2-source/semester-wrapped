-- Semester Wrapped: first migration (v3, not deployed before, so rewritten freely).
-- Netlify applies every file in netlify/database/migrations/ automatically,
-- in name order, right before a deploy is published.
-- RULE: never edit this file after it has been deployed. Add 0002_<slug>.sql instead.
--
-- Privacy: we store the generated recap (course names, grades, the AI's text)
-- so share links work. Never the screenshot, never names, student IDs or IPs.

-- Saved recaps, one per finished Wrapped. id = random share id (/?w=<id>).
CREATE TABLE IF NOT EXISTS wraps (
  id         TEXT PRIMARY KEY,
  result     JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- (No cache table on purpose: making your Wrapped again should give new awards and jokes.)
