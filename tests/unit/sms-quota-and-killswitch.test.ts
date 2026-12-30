import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import type { D1DatabaseLike, D1PreparedStatementLike } from "../../src/adapters/store/d1-milestone-store.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { signTurnStateToken } from "../../src/security/turn-state.js";

const ROOT = process.cwd();
const MIGRATIONS = [
  "migrations/0001_milestones.sql",
  "migrations/0002_quota_counters.sql",
  "migrations/0003_short_note_codes.sql",
  "migrations/0004_county_resources.sql",
  "migrations/0005_verify_sonoma_schedules.sql",
  "migrations/0006_unified_auth.sql",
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

function signTwilio(url: string, params: Record<string, string>, token: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join("");
  return createHmac("sha1", token).update(`${url}${sorted}`, "utf8").digest("base64");
}

function makeEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    PUBLIC_ORIGIN: "https://pilot.beaconstep-staging.workers.dev",
    DB: createSqliteD1(),
    REDACTOR_BASE_URL: "https://redactor.example.invalid",
    REDACTOR_AUTH_TOKEN: "redactor-token-test-0123456789",
    DELETE_TOKEN_HMAC_KEY: "delete-key-0123456789abcdef012345",
    TURN_STATE_HMAC_KEY: "turn-key-0123456789abcdef01234567",
    ANON_ID_HMAC_KEY: "anon-key-0123456789abcdef01234567",
    WEB_SESSION_HMAC_KEY: "websess-key-0123456789abcdef01234",
    TWILIO_ACCOUNT_SID: "AC00000000000000000000000000000000",
    TWILIO_AUTH_TOKEN: "twilio-auth-token-0123456789abcdef",
    TWILIO_FROM_NUMBER: "+17075550100",
    GROQ_API_KEY: "groq-test-key",
    SMS_ENABLED: "true",
    STATIC_IVR_ONLY: "false",
    ...overrides,
  };
}

async function sendPress7ResourceRequest(
  env: WorkerEnv,
  callSid: string,
  fromNumber: string,
  fetchImpl: typeof fetch,
) {
  const nowSec = Math.floor(Date.now() / 1000);
  const st = signTurnStateToken(
    {
      v: 2,
      callSid,
      locale: "en-US",
      consented: true,
      retryCount: 0,
      lastAction: "speak",
      lastReplyKey: "continuePrompt",
      exp: nowSec + 300,
    },
    env.TURN_STATE_HMAC_KEY!,
  );
  const url = `https://pilot.beaconstep-staging.workers.dev/webhooks/turn?st=${encodeURIComponent(st)}`;
  const form: Record<string, string> = {
    CallSid: callSid,
    From: fromNumber,
    Digits: "7",
  };
  const body = new URLSearchParams(form).toString();
  const sig = signTwilio(url, form, env.TWILIO_AUTH_TOKEN!);
  return handleWorkerRequest(
    new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Twilio-Signature": sig,
      },
      body,
    }),
    env,
    undefined,
    fetchImpl,
  );
}

describe("SMS QuotaGovernor, Per-Caller Daily Cap, Kill Switch & PII-Free Logs (S8-SMS-03, #247)", () => {
  it("enforces instant SMS_ENABLED=false kill switch with zero Twilio calls and spoken /help fallback", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status: 201 }));
    const env = makeEnv({ SMS_ENABLED: "false" });
    const res = await sendPress7ResourceRequest(env, "CA_KILL_1", "+17075550191", fetchMock);
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("beaconstep.org/help");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces per-caller daily outbound SMS cap across calls and falls back cleanly", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status: 201 }));
    const env = makeEnv({ SMS_CALLER_DAILY_LIMIT: "1", SMS_DAILY_LIMIT: "100" });

    const first = await sendPress7ResourceRequest(env, "CA_CALLER_1", "+17075550192", fetchMock);
    expect(first.status).toBe(200);
    expect(await first.text()).toContain("just texted that verified number");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await sendPress7ResourceRequest(env, "CA_CALLER_2", "+17075550192", fetchMock);
    expect(second.status).toBe(200);
    expect(await second.text()).toContain("beaconstep.org/help");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("enforces global daily outbound SMS QuotaGovernor hard stop with PII-free allowlist logs", async () => {
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((msg: unknown) => {
      logs.push(String(msg));
    });
    try {
      const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status: 201 }));
      // QuotaGovernor hard stops at >= 95% of dailyLimit (limit=2 -> 2nd SMS hits 100% >= 95% and blocks)
      const env = makeEnv({ SMS_DAILY_LIMIT: "2", SMS_CALLER_DAILY_LIMIT: "10" });

      const first = await sendPress7ResourceRequest(env, "CA_QUOTA_1", "+17075550193", fetchMock);
      expect(await first.text()).toContain("just texted that verified number");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const second = await sendPress7ResourceRequest(env, "CA_QUOTA_2", "+17075550194", fetchMock);
      expect(await second.text()).toContain("beaconstep.org/help");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const serializedLogs = logs.join("\n");
      expect(serializedLogs).toContain('"cid":"sms_quota"');
      expect(serializedLogs).not.toContain("+17075550193");
      expect(serializedLogs).not.toContain("+17075550194");
      for (const line of logs) {
        const parsed = JSON.parse(line) as Record<string, unknown>;
        expect(Object.keys(parsed).sort()).toEqual(["cid", "ms", "stage", "status"]);
      }
    } finally {
      logSpy.mockRestore();
    }
  });
});
