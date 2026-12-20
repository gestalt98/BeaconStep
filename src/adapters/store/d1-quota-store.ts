// D1 / SQLite Global Quota Store Adapter (S3-ARCH-02, ADR-001 Addendum v3)
// Atomic UPSERT counters keyed by (service, bucket_utc_date); zero PII columns.

import type { QuotaStore } from "../../ports/index.js";
import type { D1DatabaseLike } from "./d1-milestone-store.js";

const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SERVICE_NAME_RE = /^[a-z0-9_.-]{1,64}$/i;

function assertValidKey(service: string, bucketUtcDate: string): void {
  if (!SERVICE_NAME_RE.test(service)) {
    throw new Error("Invalid quota service identifier");
  }
  if (!UTC_DATE_RE.test(bucketUtcDate)) {
    throw new Error("Invalid UTC date bucket format (expected YYYY-MM-DD)");
  }
}

export class D1QuotaStore implements QuotaStore {
  private readonly db: D1DatabaseLike;
  private readonly nowIso: () => string;

  constructor(db: D1DatabaseLike, nowIso: () => string = () => new Date().toISOString()) {
    this.db = db;
    this.nowIso = nowIso;
  }

  async getUsage(service: string, bucketUtcDate: string): Promise<number> {
    assertValidKey(service, bucketUtcDate);
    const row = await this.db
      .prepare("SELECT used FROM quota_counters WHERE service = ? AND bucket_utc_date = ?")
      .bind(service, bucketUtcDate)
      .first<{ used: number }>();
    if (!row || typeof row.used !== "number" || !Number.isFinite(row.used)) {
      return 0;
    }
    return Math.max(0, row.used);
  }

  async incrementUsage(service: string, bucketUtcDate: string, units: number): Promise<number> {
    assertValidKey(service, bucketUtcDate);
    if (!Number.isInteger(units) || units <= 0) {
      throw new Error("Quota increment units must be a positive integer");
    }
    const updatedAt = this.nowIso();
    const row = await this.db
      .prepare(
        "INSERT INTO quota_counters (service, bucket_utc_date, used, updated_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(service, bucket_utc_date) DO UPDATE " +
          "SET used = quota_counters.used + excluded.used, updated_at = excluded.updated_at " +
          "RETURNING used",
      )
      .bind(service, bucketUtcDate, units, updatedAt)
      .first<{ used: number }>();
    if (!row || typeof row.used !== "number" || !Number.isFinite(row.used)) {
      throw new Error("D1QuotaStore failed to return incremented quota count");
    }
    return row.used;
  }

  async pruneExpiredBuckets(retainFromUtcDate: string): Promise<number> {
    if (!UTC_DATE_RE.test(retainFromUtcDate)) {
      throw new Error("Invalid UTC retention date format (expected YYYY-MM-DD)");
    }
    const res = await this.db
      .prepare("DELETE FROM quota_counters WHERE bucket_utc_date < ?")
      .bind(retainFromUtcDate)
      .run();
    return res.meta?.changes ?? 0;
  }
}
