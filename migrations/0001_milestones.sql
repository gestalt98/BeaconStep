-- BeaconStep Minimized Milestone Schema (S1-ARCH-04, ADR-001)
-- Portable SQL for Cloudflare D1 and SQLite (expand-and-contract compatible).
-- Strictly zero columns for raw audio, transcripts, names, SSNs, or phone numbers.

CREATE TABLE IF NOT EXISTS milestones (
  anon_id TEXT NOT NULL,
  step TEXT NOT NULL,
  due_iso TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (anon_id, step)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idem_key TEXT PRIMARY KEY,
  status INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS delete_tokens (
  jti TEXT PRIMARY KEY,
  consumed_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_milestones_anon_id ON milestones (anon_id);
CREATE INDEX IF NOT EXISTS idx_idempotency_expires_at ON idempotency_keys (expires_at);
