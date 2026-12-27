-- BeaconStep Unified Voice + Web Auth Schema (S7-AUTH-01, ADR-003, Rulings S7-2 & S7-3)
-- Strictly expand-only and idempotent migration (safe for 5-minute wrangler rollback).
-- Hard ban on PII and free-text columns: stores only keyed anon_id, salted PIN verifiers,
-- lockout counters, and hashed single-use web auth codes (10-minute TTL).

CREATE TABLE IF NOT EXISTS caller_auth_credentials (
  anon_id TEXT PRIMARY KEY,
  pin_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  admin_review_required INTEGER NOT NULL DEFAULT 0 CHECK (admin_review_required IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS web_auth_codes (
  code_hash TEXT PRIMARY KEY,
  anon_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('notes_auth', 'notes_summary')),
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_web_auth_codes_anon_id
  ON web_auth_codes (anon_id);

CREATE INDEX IF NOT EXISTS idx_web_auth_codes_expires_at
  ON web_auth_codes (expires_at);
