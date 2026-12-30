import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { evaluateSmsDeployGuard } from "../../scripts/check-sms-deploy-guard.mjs";
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
} from "../../src/adapters/store/d1-milestone-store.js";
import { D1SmsNudgeStore } from "../../src/adapters/store/d1-sms-nudge-store.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { dispatchDueMicroNudge } from "../../src/voice/sms-nudge.js";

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

function createFullSqliteD1(): D1DatabaseLike {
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

function signTwilio(url: string, params: Record<string, string>, token: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join("");
  return createHmac("sha1", token).update(`${url}${sorted}`, "utf8").digest("base64");
}

describe("Sprint 8 Offline SMS Launch Integration Suite (S8-QA-00, #248)", () => {
  it("verifies Ruling S8-1 deploy guard passes repo wrangler.toml and blocks unprovisioned SMS_ENABLED=true", () => {
    const repoToml = readFileSync(path.join(ROOT, "wrangler.toml"), "utf8");
    expect(
      evaluateSmsDeployGuard({
        tomlText: repoToml,
        targetEnv: "production",
        requireProvisionedSecrets: false,
      }).ok,
    ).toBe(true);

    const blocked = evaluateSmsDeployGuard({
      tomlText: `[vars]\nSMS_ENABLED = "true"\n`,
      targetEnv: "production",
      provisionedSecretNames: [],
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("verifies /webhooks/sms STOP cancels scheduled micro-nudge and records numeric opt_out telemetry", async () => {
    const db = createFullSqliteD1();
    const nowSec = Math.floor(Date.now() / 1000);
    const nudgeStore = new D1SmsNudgeStore(db, () => nowSec);
    const env: WorkerEnv = {
      PUBLIC_ORIGIN: "https://beaconstep.org",
      DB: db,
      DELETE_TOKEN_HMAC_KEY: "delete-key-0123456789abcdef012345",
      TURN_STATE_HMAC_KEY: "turn-key-0123456789abcdef01234567",
      ANON_ID_HMAC_KEY: "anon-key-0123456789abcdef01234567",
      WEB_SESSION_HMAC_KEY: "websess-key-0123456789abcdef01234",
      TWILIO_AUTH_TOKEN: "twilio-auth-token-0123456789abcdef",
      SMS_ENABLED: "true",
    };

    // Pre-schedule a micro-nudge for this caller
    const { deriveAnonId } = await import("../../src/security/caller-identity.js");
    const anonId = deriveAnonId("+17075550197", env.ANON_ID_HMAC_KEY!);
    await nudgeStore.scheduleOptInNudge(anonId, "en-US");

    // Send signed FCC STOP webhook
    const url = "https://beaconstep.org/webhooks/sms";
    const form = { From: "+17075550197", Body: "STOP" };
    const sig = signTwilio(url, form, env.TWILIO_AUTH_TOKEN!);
    const res = await handleWorkerRequest(
      new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body: new URLSearchParams(form).toString(),
      }),
      env,
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<Response/>");

    // Verify micro-nudge is canceled and cannot be dispatched even after 24h
    const record = await nudgeStore.getNudge(anonId);
    expect(record?.status).toBe("canceled");
    const sendMock = vi.fn(async () => "sent" as const);
    const futureStore = new D1SmsNudgeStore(db, () => nowSec + 90000);
    const outcome = await dispatchDueMicroNudge({
      smsEnabled: true,
      anonId,
      toE164: "+17075550197",
      nudgeStore: futureStore,
      sendSmsWithStatus: sendMock,
    });
    expect(outcome).toBe("skipped");
    expect(sendMock).not.toHaveBeenCalled();

    const today = new Date().toISOString().slice(0, 10);
    const telemetry = await nudgeStore.getTelemetrySummary(today);
    expect(telemetry.opt_out).toBe(1);
    expect(telemetry.nudge_canceled).toBe(1);
  });

  it("refuses live smoke execution when CI=true and OFFLINE_ONLY=true ($0 spend lock)", () => {
    let failed = false;
    try {
      execFileSync(process.execPath, [path.join(ROOT, "scripts/run-live-smoke.mjs")], {
        env: { ...process.env, CI: "true", OFFLINE_ONLY: "true", LIVE_SMOKE: "true" },
        stdio: "pipe",
      });
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
  });
});
