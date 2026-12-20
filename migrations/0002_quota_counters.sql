-- BeaconStep Global Quota Counters Migration (S3-ARCH-02, ADR-001 Addendum v3)
-- Expand-only schema for globally consistent daily QuotaGovernor counts across Cloudflare edge POPs.
-- Strictly zero PII columns.

CREATE TABLE IF NOT EXISTS quota_counters (
  service TEXT NOT NULL,
  bucket_utc_date TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (service, bucket_utc_date)
);

CREATE INDEX IF NOT EXISTS idx_quota_counters_bucket ON quota_counters (bucket_utc_date);
