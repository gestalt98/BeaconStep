-- BeaconStep Short SMS Capability Codes (S4-ARCH-02, ADR-001 Addendum v4, Ruling S4-5)
-- Strictly expand-only migration (safe for 5-minute wrangler rollback).
-- Stores SHA-256 hash of 16-char CSPRNG code only; zero raw codes, phone numbers, or PII.

CREATE TABLE IF NOT EXISTS note_codes (
  code_hash TEXT PRIMARY KEY,
  anon_id TEXT NOT NULL,
  jti TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_note_codes_expires_at ON note_codes (expires_at);
CREATE INDEX IF NOT EXISTS idx_note_codes_anon_id ON note_codes (anon_id);
