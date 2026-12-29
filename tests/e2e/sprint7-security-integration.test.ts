import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
import { D1CountyResourceStore } from "../../src/adapters/store/d1-resource-store.js";
import { COUNTY_RESOURCE_DOMAINS } from "../../src/core/county-resources.js";
import { handleWorkerRequest, type AssetsBindingLike, type WorkerEnv } from "../../src/index.js";
import { deriveAnonId } from "../../src/security/caller-identity.js";
import {
  clearInvitePinCache,
  encryptInvitePinRegistry,
  hashInvitePin,
} from "../../src/security/invite-pins.js";
import {
  WEB_SESSION_COOKIE_NAME,
  generateWebAuthCode,
  hashWebAuthCode,
} from "../../src/security/web-session.js";

const PUBLIC_ORIGIN = "https://beaconstep.org";
const TWILIO_TOKEN = "twilio-s7-e2e-auth-token";
const ANON_KEY = "anon-key-s7-e2e-0123456789abcdef";
const DELETE_KEY = "delete-key-s7-e2e-0123456789abcd";
const TURN_KEY = "turn-key-s7-e2e-0123456789abcdef";
const WEB_SESSION_KEY = "web-session-s7-e2e-0123456789abc";
const INVITE_KEY = "invite-pins-s7-e2e-0123456789abc";

function signTwilio(url: string, body: string): string {
  const params = new URLSearchParams(body);
  const sorted = [...params.keys()].sort();
  let payload = url;
  for (const key of sorted) {
    payload += key + (params.get(key) ?? "");
  }
  return createHmac("sha1", TWILIO_TOKEN).update(payload, "utf8").digest("base64");
}

function createDiskAssets(): AssetsBindingLike {
  return {
    async fetch(input: Request | string): Promise<Response> {
      const url = new URL(typeof input === "string" ? input : input.url);
      const filePath = path.join(process.cwd(), "web", url.pathname.replace(/^\/+/, ""));
      try {
        const bytes = readFileSync(filePath);
        const contentType = filePath.endsWith(".js")
          ? "application/javascript; charset=utf-8"
          : filePath.endsWith(".css")
            ? "text/css; charset=utf-8"
            : "text/html; charset=utf-8";
        return new Response(bytes, { status: 200, headers: { "Content-Type": contentType } });
      } catch {
        return new Response("Not Found", { status: 404 });
      }
    },
  };
}

function setupSprint7Env(): {
  env: WorkerEnv;
  store: D1MilestoneStore;
  resourceStore: D1CountyResourceStore;
  sqlite: DatabaseSync;
} {
  clearInvitePinCache();
  const sqlite = new DatabaseSync(":memory:");
  const migrations = [
    "migrations/0001_milestones.sql",
    "migrations/0002_quota_counters.sql",
    "migrations/0003_short_note_codes.sql",
    "migrations/0004_county_resources.sql",
    "migrations/0005_verify_sonoma_schedules.sql",
    "migrations/0006_unified_auth.sql",
  ];
  for (const file of migrations) {
    const sql = readFileSync(path.resolve(file), "utf8");
    sqlite.exec(sql);
  }
  // Re-apply 0005 and 0006 to guarantee idempotency
  sqlite.exec(readFileSync(path.resolve("migrations/0005_verify_sonoma_schedules.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0006_unified_auth.sql"), "utf8"));

  const db = createSqliteD1Adapter(sqlite);
  const store = new D1MilestoneStore(db);
  const resourceStore = new D1CountyResourceStore(db);
  const enc = encryptInvitePinRegistry(
    {
      v: 1,
      pins: [{ h: hashInvitePin("314159", INVITE_KEY), l: "pilot-s7-qa" }],
    },
    INVITE_KEY,
  );

  const env: WorkerEnv = {
    DB: db,
    ASSETS: createDiskAssets(),
    PUBLIC_ORIGIN,
    TWILIO_ACCOUNT_SID: "AC_S7_QA",
    TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
    TWILIO_FROM_NUMBER: "+17075550100",
    ANON_ID_HMAC_KEY: ANON_KEY,
    DELETE_TOKEN_HMAC_KEY: DELETE_KEY,
    TURN_STATE_HMAC_KEY: TURN_KEY,
    WEB_SESSION_HMAC_KEY: WEB_SESSION_KEY,
    INVITE_PINS_KEY: INVITE_KEY,
    INVITE_PINS_ENC: enc,
    STATIC_IVR_ONLY: "true",
    SMS_ENABLED: "true",
  };
  return { env, store, resourceStore, sqlite };
}

describe("S7-QA-01: Sprint 7 Cross-Cutting Offline Security, Migration, Cookie/CSRF/bfcache & FCC Integration (#207)", () => {
  it("applies migrations 0001..0006 idempotently with 15 verified Sonoma resources across all 7 domains and zero pre-login cookies on all 8 web routes", async () => {
    const { env, resourceStore } = setupSprint7Env();

    const verified = await resourceStore.listVerifiedResources("sonoma_ca");
    expect(verified).toHaveLength(15);
    const domains = new Set(verified.map((r) => r.domain));
    for (const domain of COUNTY_RESOURCE_DOMAINS) {
      expect(domains.has(domain)).toBe(true);
    }

    const publicRoutes = [
      "/",
      "/steps",
      "/notes",
      "/privacy",
      "/terms",
      "/sms",
      "/help",
      "/how-it-works",
      "/about",
    ];
    for (const route of publicRoutes) {
      const res = await handleWorkerRequest(new Request(`${PUBLIC_ORIGIN}${route}`), env);
      expect(res.status, route).toBe(200);
      expect(res.headers.get("Set-Cookie"), `${route} must set zero cookies pre-login`).toBeNull();
      if (route === "/notes") {
        expect(res.headers.get("Cache-Control")).toBe("no-store, max-age=0");
        expect(res.headers.get("Pragma")).toBe("no-cache");
      }
    }
  });

  it("enforces cross-channel voice+web lockout, single-use #a= exchange, FCC opt-out purge, and zero PII in logs", async () => {
    const { env, store, sqlite } = setupSprint7Env();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      const phone = "+17075550142";
      const anonId = deriveAnonId(phone, ANON_KEY);
      await store.upsertMilestone(anonId, "court_date_checked", "2027-05-01");

      // 1. Single-use #a= link exchange -> 200 + strict cookie, replay -> 410
      const authCode = generateWebAuthCode();
      await store.createWebAuthCode(
        hashWebAuthCode(authCode),
        anonId,
        "notes_auth",
        new Date(Date.now() + 600_000).toISOString(),
      );
      const authRes = await handleWorkerRequest(
        new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: PUBLIC_ORIGIN,
            "Sec-Fetch-Site": "same-origin",
          },
          body: JSON.stringify({ code: authCode }),
        }),
        env,
      );
      expect(authRes.status).toBe(200);
      expect(authRes.headers.get("Set-Cookie")).toContain(`${WEB_SESSION_COOKIE_NAME}=`);
      expect(authRes.headers.get("Cache-Control")).toBe("no-store, max-age=0");
      expect(authRes.headers.get("Pragma")).toBe("no-cache");

      const replayRes = await handleWorkerRequest(
        new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: PUBLIC_ORIGIN,
            "Sec-Fetch-Site": "same-origin",
          },
          body: JSON.stringify({ code: authCode }),
        }),
        env,
      );
      expect(replayRes.status).toBe(410);

      // 2. Shared D1 lockout across voice and web: 5 failures lock web auth pre-hash (429)
      for (let i = 0; i < 5; i += 1) {
        await store.recordCallerAuthFailure(anonId);
      }
      const lockedWeb = await handleWorkerRequest(
        new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: PUBLIC_ORIGIN,
            "Sec-Fetch-Site": "same-origin",
          },
          body: JSON.stringify({ phone, pin: "314159" }),
        }),
        env,
      );
      expect(lockedWeb.status).toBe(429);

      // 3. FCC opt-out keyword (OPT-OUT) purges active unconsumed #a= codes without LLM call
      const activeCode = generateWebAuthCode();
      const activeHash = hashWebAuthCode(activeCode);
      await store.createWebAuthCode(
        activeHash,
        anonId,
        "notes_auth",
        new Date(Date.now() + 600_000).toISOString(),
      );
      const smsUrl = `${PUBLIC_ORIGIN}/webhooks/sms`;
      const optOutBody = `From=${encodeURIComponent(phone)}&Body=opt-out!&MessageSid=SM_QA_OPT1`;
      const optOutRes = await handleWorkerRequest(
        new Request(smsUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signTwilio(smsUrl, optOutBody),
          },
          body: optOutBody,
        }),
        env,
      );
      expect(optOutRes.status).toBe(200);
      expect(await optOutRes.text()).toContain("<Response/>");
      expect((await store.consumeWebAuthCode(activeHash)).consumed).toBe(false);

      // 4. Inbound DELETE erases all 4 tables atomically
      const delBody = `From=${encodeURIComponent(phone)}&Body=DELETE&MessageSid=SM_QA_DEL1`;
      const delRes = await handleWorkerRequest(
        new Request(smsUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signTwilio(smsUrl, delBody),
          },
          body: delBody,
        }),
        env,
      );
      expect(delRes.status).toBe(200);
      for (const table of [
        "milestones",
        "note_codes",
        "caller_auth_credentials",
        "web_auth_codes",
      ] as const) {
        const cnt = sqlite
          .prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE anon_id = ?`)
          .get(anonId) as { cnt: number };
        expect(cnt.cnt, `${table} empty after SMS DELETE`).toBe(0);
      }

      // 5. Verify zero raw phone, PIN, or anonId leaked into logs
      const logs = logSpy.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(logs).not.toContain("7075550142");
      expect(logs).not.toContain("314159");
      expect(logs).not.toContain(anonId);
    } finally {
      logSpy.mockRestore();
    }
  });
});
