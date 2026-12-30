// D1 / SQLite Opt-In SMS Micro-Nudge & PII-Free Numeric Telemetry Store
// (S8-SMS-05, #159, Ruling S8-2). Parameterized SQL only; zero PII or free-text columns.

import type { CallLocale } from "../../ports/index.js";
import type { D1DatabaseLike } from "./d1-milestone-store.js";

export type SmsNudgeStatus = "scheduled" | "sent" | "canceled" | "failed";

export type SmsTelemetryEventType =
  | "sent"
  | "delivered"
  | "bounced"
  | "landline_skipped"
  | "opt_out"
  | "nudge_sent"
  | "nudge_canceled";

export interface SmsMicroNudgeRecord {
  readonly anonId: string;
  readonly locale: CallLocale;
  readonly status: SmsNudgeStatus;
  readonly scheduledForIso: string;
  readonly sentAtIso: string | null;
  readonly canceledAtIso: string | null;
  readonly updatedAtIso: string;
}

const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NUDGE_DELAY_SEC = 24 * 60 * 60;

export class D1SmsNudgeStore {
  private readonly db: D1DatabaseLike;
  private readonly nowSec: () => number;

  constructor(db: D1DatabaseLike, nowSec: () => number = () => Math.floor(Date.now() / 1000)) {
    this.db = db;
    this.nowSec = nowSec;
  }

  /**
   * Schedules at most one opt-in 24-hour follow-up micro-nudge per caller (hard 1-nudge cap).
   * If a nudge already exists in any state (scheduled, sent, canceled, failed), returns scheduled=false.
   */
  async scheduleOptInNudge(
    anonId: string,
    locale: CallLocale,
  ): Promise<{ readonly scheduled: boolean; readonly scheduledForIso: string | null }> {
    const now = this.nowSec();
    const updatedAt = new Date(now * 1000).toISOString();
    const scheduledForIso = new Date((now + NUDGE_DELAY_SEC) * 1000).toISOString();
    const res = await this.db
      .prepare(
        "INSERT OR IGNORE INTO sms_micro_nudges " +
          "(anon_id, locale, status, scheduled_for, sent_at, canceled_at, updated_at) " +
          "VALUES (?, ?, 'scheduled', ?, NULL, NULL, ?)",
      )
      .bind(anonId, locale, scheduledForIso, updatedAt)
      .run();
    const scheduled = (res.meta?.changes ?? 0) === 1;
    return { scheduled, scheduledForIso: scheduled ? scheduledForIso : null };
  }

  async getNudge(anonId: string): Promise<SmsMicroNudgeRecord | null> {
    const row = await this.db
      .prepare(
        "SELECT anon_id, locale, status, scheduled_for, sent_at, canceled_at, updated_at " +
          "FROM sms_micro_nudges WHERE anon_id = ?",
      )
      .bind(anonId)
      .first<{
        anon_id: string;
        locale: CallLocale;
        status: SmsNudgeStatus;
        scheduled_for: string;
        sent_at: string | null;
        canceled_at: string | null;
        updated_at: string;
      }>();
    if (!row || typeof row.anon_id !== "string") {
      return null;
    }
    return {
      anonId: row.anon_id,
      locale: row.locale,
      status: row.status,
      scheduledForIso: row.scheduled_for,
      sentAtIso: row.sent_at ?? null,
      canceledAtIso: row.canceled_at ?? null,
      updatedAtIso: row.updated_at,
    };
  }

  /**
   * Atomically claims a due scheduled micro-nudge (changes === 1) so it can be sent at most once.
   */
  async claimDueNudge(anonId: string): Promise<{ readonly claimed: boolean; readonly locale: CallLocale | null }> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    const existing = await this.getNudge(anonId);
    if (!existing || existing.status !== "scheduled" || existing.scheduledForIso > nowIso) {
      return { claimed: false, locale: null };
    }
    const res = await this.db
      .prepare(
        "UPDATE sms_micro_nudges SET status = 'sent', sent_at = ?, updated_at = ? " +
          "WHERE anon_id = ? AND status = 'scheduled' AND scheduled_for <= ?",
      )
      .bind(nowIso, nowIso, anonId, nowIso)
      .run();
    return { claimed: (res.meta?.changes ?? 0) === 1, locale: existing.locale };
  }

  async markNudgeFailed(anonId: string): Promise<void> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    await this.db
      .prepare("UPDATE sms_micro_nudges SET status = 'failed', updated_at = ? WHERE anon_id = ?")
      .bind(nowIso, anonId)
      .run();
  }

  async cancelNudge(anonId: string): Promise<boolean> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    const res = await this.db
      .prepare(
        "UPDATE sms_micro_nudges SET status = 'canceled', canceled_at = ?, updated_at = ? " +
          "WHERE anon_id = ? AND status = 'scheduled'",
      )
      .bind(nowIso, nowIso, anonId)
      .run();
    return (res.meta?.changes ?? 0) === 1;
  }

  async recordTelemetry(eventType: SmsTelemetryEventType, bucketUtcDate?: string): Promise<number> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    const dateKey = bucketUtcDate ?? nowIso.slice(0, 10);
    if (!UTC_DATE_RE.test(dateKey)) {
      throw new Error("Invalid UTC date bucket format (expected YYYY-MM-DD)");
    }
    const row = await this.db
      .prepare(
        "INSERT INTO sms_delivery_telemetry (bucket_utc_date, event_type, count, updated_at) " +
          "VALUES (?, ?, 1, ?) " +
          "ON CONFLICT(bucket_utc_date, event_type) DO UPDATE " +
          "SET count = sms_delivery_telemetry.count + 1, updated_at = excluded.updated_at " +
          "RETURNING count",
      )
      .bind(dateKey, eventType, nowIso)
      .first<{ count: number }>();
    return Number(row?.count ?? 1);
  }

  async getTelemetrySummary(bucketUtcDate: string): Promise<Record<SmsTelemetryEventType, number>> {
    if (!UTC_DATE_RE.test(bucketUtcDate)) {
      throw new Error("Invalid UTC date bucket format (expected YYYY-MM-DD)");
    }
    const summary: Record<SmsTelemetryEventType, number> = {
      sent: 0,
      delivered: 0,
      bounced: 0,
      landline_skipped: 0,
      opt_out: 0,
      nudge_sent: 0,
      nudge_canceled: 0,
    };
    const res = await this.db
      .prepare("SELECT event_type, count FROM sms_delivery_telemetry WHERE bucket_utc_date = ?")
      .bind(bucketUtcDate)
      .all<{ event_type: SmsTelemetryEventType; count: number }>();
    for (const row of res.results) {
      if (row.event_type in summary) {
        summary[row.event_type] = Number(row.count ?? 0);
      }
    }
    return summary;
  }
}
