-- BeaconStep Opt-In Single 24h SMS Micro-Nudge & PII-Free Delivery Telemetry
-- (S8-SMS-05, #159, Ruling S8-2).
-- Strictly expand-only and idempotent migration (safe for 5-minute wrangler rollback).
-- Hard ban on PII and free-text columns: stores only keyed anon_id, locale, status,
-- timestamps, and strictly numeric daily delivery/bounce/opt-out counts.

CREATE TABLE IF NOT EXISTS sms_micro_nudges (
  anon_id TEXT PRIMARY KEY,
  locale TEXT NOT NULL CHECK (locale IN ('en-US', 'es-US')),
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'sent', 'canceled', 'failed')),
  scheduled_for TEXT NOT NULL,
  sent_at TEXT,
  canceled_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sms_micro_nudges_due
  ON sms_micro_nudges (status, scheduled_for);

CREATE TABLE IF NOT EXISTS sms_delivery_telemetry (
  bucket_utc_date TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'sent',
      'delivered',
      'bounced',
      'landline_skipped',
      'opt_out',
      'nudge_sent',
      'nudge_canceled'
    )
  ),
  count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (bucket_utc_date, event_type)
);
