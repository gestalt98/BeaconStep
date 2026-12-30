import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  D1MilestoneStore,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
} from "../../src/adapters/store/d1-milestone-store.js";
import { D1SmsNudgeStore } from "../../src/adapters/store/d1-sms-nudge-store.js";
import { isGsm7Safe } from "../../src/voice/scripts.js";
import { dispatchDueMicroNudge, microNudgeSms } from "../../src/voice/sms-nudge.js";

const ROOT = process.cwd();
const MIGRATIONS = [
  "migrations/0001_milestones.sql",
  "migrations/0002_quota_counters.sql",
  "migrations/0003_short_note_codes.sql",
  "migrations/0004_county_resources.sql",
  "migrations/0005_verify_sonoma_schedules.sql",
  "migrations/0006_unified_auth.sql",
  "migrations/0007_sms_nudge_telemetry.sql",
];

function createSqliteD1(): D1DatabaseLike {
  const db = new DatabaseSync(":memory:");
  for (const rel of MIGRATIONS) {
    db.exec(readFileSync(path.join(ROOT, rel), "utf8"));
  }
  const makeStmt = (sql: string, args: unknown[] = []): D1PreparedStatementLike => ({
    bind: (...vals: unknown[]) => makeStmt(sql, vals),
    first: async <T = Record<string, unknown>>() => {
      const row = db.prepare(sql).get(...(args as never[])) as T | undefined;
      return row ?? null;
    },
    run: async () => {
      const info = db.prepare(sql).run(...(args as never[]));
      return { success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
    all: async <T = Record<string, unknown>>() => {
      const rows = db.prepare(sql).all(...(args as never[])) as T[];
      return { results: rows };
    },
  });
  return {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (stmts: readonly D1PreparedStatementLike[]) => {
      const out: unknown[] = [];
      for (const s of stmts) {
        out.push(await s.run());
      }
      return out;
    },
  };
}

describe("Opt-In Single 24h SMS Micro-Nudge & PII-Free Telemetry (S8-SMS-05, #159)", () => {
  it("keeps EN/ES micro-nudge templates <= 160 GSM-7 chars with zero case facts and zero em/en-dashes", () => {
    for (const locale of ["en-US", "es-US"] as const) {
      const body = microNudgeSms(locale);
      expect(body.length).toBeLessThanOrEqual(160);
      expect(isGsm7Safe(body)).toBe(true);
      expect(body).not.toMatch(/[\u2013\u2014]/);
      expect(body).toContain("https://beaconstep.org/steps");
      expect(body).toContain("STOP");
    }
  });

  it("enforces hard 1-nudge cap, 24h schedule delay, and atomic claim-once dispatch with numeric telemetry", async () => {
    let now = 1767000000;
    const db = createSqliteD1();
    const nudgeStore = new D1SmsNudgeStore(db, () => now);
    const sendMock = vi.fn(async () => "sent" as const);

    const first = await nudgeStore.scheduleOptInNudge("anon_caller_1", "en-US");
    expect(first.scheduled).toBe(true);

    // Second opt-in attempt is ignored (hard 1-nudge cap)
    const duplicate = await nudgeStore.scheduleOptInNudge("anon_caller_1", "en-US");
    expect(duplicate.scheduled).toBe(false);

    // Before 24h elapses, nudge is NOT due
    const early = await dispatchDueMicroNudge({
      smsEnabled: true,
      anonId: "anon_caller_1",
      toE164: "+17075550195",
      nudgeStore,
      sendSmsWithStatus: sendMock,
    });
    expect(early).toBe("skipped");
    expect(sendMock).not.toHaveBeenCalled();

    // Advance 24h -> sends exactly once
    now += 86400;
    const due = await dispatchDueMicroNudge({
      smsEnabled: true,
      anonId: "anon_caller_1",
      toE164: "+17075550195",
      nudgeStore,
      sendSmsWithStatus: sendMock,
    });
    expect(due).toBe("sent");
    expect(sendMock).toHaveBeenCalledTimes(1);

    // Repeat dispatch is blocked (hard 1-nudge cap)
    const secondTry = await dispatchDueMicroNudge({
      smsEnabled: true,
      anonId: "anon_caller_1",
      toE164: "+17075550195",
      nudgeStore,
      sendSmsWithStatus: sendMock,
    });
    expect(secondTry).toBe("skipped");
    expect(sendMock).toHaveBeenCalledTimes(1);

    const utcDate = new Date(now * 1000).toISOString().slice(0, 10);
    const summary = await nudgeStore.getTelemetrySummary(utcDate);
    expect(summary.nudge_sent).toBe(1);
    expect(summary.bounced).toBe(0);
  });

  it("cancels scheduled micro-nudge immediately on STOP and erases row on DELETE", async () => {
    let now = 1767000000;
    const db = createSqliteD1();
    const nudgeStore = new D1SmsNudgeStore(db, () => now);
    const milestoneStore = new D1MilestoneStore(db, () => now);
    const sendMock = vi.fn(async () => "sent" as const);

    await nudgeStore.scheduleOptInNudge("anon_stop_1", "es-US");
    const canceled = await nudgeStore.cancelNudge("anon_stop_1");
    expect(canceled).toBe(true);
    await nudgeStore.recordTelemetry("nudge_canceled");
    await nudgeStore.recordTelemetry("opt_out");

    now += 86400;
    const afterStop = await dispatchDueMicroNudge({
      smsEnabled: true,
      anonId: "anon_stop_1",
      toE164: "+17075550196",
      nudgeStore,
      sendSmsWithStatus: sendMock,
    });
    expect(afterStop).toBe("skipped");
    expect(sendMock).not.toHaveBeenCalled();

    await nudgeStore.scheduleOptInNudge("anon_del_1", "en-US");
    await milestoneStore.deleteCallerData("anon_del_1");
    expect(await nudgeStore.getNudge("anon_del_1")).toBeNull();
  });
});
