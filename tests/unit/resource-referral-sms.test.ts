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
import {
  formatResourceReferralSms,
  type CountyResourceRecord,
} from "../../src/core/county-resources.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { signTurnStateToken } from "../../src/security/turn-state.js";
import { isGsm7Safe } from "../../src/voice/scripts.js";

const TWILIO_TOKEN = "twilio-resource-sms-test-token";
const TURN_SECRET = "turn-state-resource-sms-secret-0123456789";
const ANON_SECRET = "anon-id-resource-sms-secret-0123456789";

function signTwilio(url: string, body: string): string {
  const params = new URLSearchParams(body);
  const sorted = [...params.keys()].sort();
  let payload = url;
  for (const key of sorted) {
    payload += key + (params.get(key) ?? "");
  }
  return createHmac("sha1", TWILIO_TOKEN).update(payload, "utf8").digest("base64");
}

function makeFullEnv(overrides: Partial<WorkerEnv> = {}): {
  env: WorkerEnv;
  db: ReturnType<typeof createSqliteD1Adapter>;
} {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0002_quota_counters.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0003_short_note_codes.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0004_county_resources.sql"), "utf8"));
  const db = createSqliteD1Adapter(sqlite);
  return {
    db,
    env: {
      DB: db,
      PUBLIC_ORIGIN: "https://staging.beaconstep.org",
      TWILIO_ACCOUNT_SID: "AC_TEST_RESOURCE_SMS",
      TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
      TWILIO_FROM_NUMBER: "+17075550100",
      TURN_STATE_HMAC_KEY: TURN_SECRET,
      ANON_ID_HMAC_KEY: ANON_SECRET,
      REDACTOR_BASE_URL: "https://redactor.staging.internal",
      REDACTOR_AUTH_TOKEN: "redactor-secret",
      GROQ_API_KEY: "groq-synthetic-key",
      SMS_ENABLED: "true",
      STATIC_IVR_ONLY: "false",
      ...overrides,
    },
  };
}

describe("S6-SMS-01 & S6-SMS-02: D1 Verified Resource SMS, Atomic Idempotency & Pre-Live Fixes (#156)", () => {
  it("loads only verified rows by id, enforces allowlist + <= 160 GSM-7 formatting, and fails closed on unverified rows", async () => {
    const { db } = makeFullEnv();
    const resourceStore = new D1CountyResourceStore(db);

    const verified = await resourceStore.getVerifiedResourceById("sonoma-legal-aid-main");
    expect(verified).not.toBeNull();
    expect(verified?.phone).toBe("(707) 542-1290");

    // Unverified and conflicting rows MUST return null
    expect(await resourceStore.getVerifiedResourceById("sonoma-housing-coordinated-entry")).toBeNull();
    expect(await resourceStore.getVerifiedResourceById("sonoma-human-services-adult-aging")).toBeNull();

    for (const locale of ["en-US", "es-US"] as const) {
      const msg = formatResourceReferralSms(verified!, locale);
      expect(msg).not.toBeNull();
      expect(msg!.length).toBeLessThanOrEqual(160);
      expect(isGsm7Safe(msg!)).toBe(true);
      expect(msg).toContain("(707) 542-1290");
      expect(msg).toContain("STOP");
      expect(msg).not.toContain("\u2014");
      expect(msg).not.toContain("\u2013");
    }

    // Reject unallowlisted phone numbers even if marked verified
    const unallowlisted: CountyResourceRecord = {
      ...verified!,
      id: "sonoma-unallowlisted",
      phone: "(707) 555-0199",
    };
    expect(formatResourceReferralSms(unallowlisted, "en-US")).toBeNull();

    // Reject missing last_verified_date
    const missingDate: CountyResourceRecord = {
      ...verified!,
      last_verified_date: null,
    };
    expect(formatResourceReferralSms(missingDate, "en-US")).toBeNull();
  });

  it("claims idempotency keys atomically via INSERT OR IGNORE", async () => {
    const { db } = makeFullEnv();
    const store = new D1MilestoneStore(db);
    expect(await store.claimIdemKey("sms_sent:atomic-1", 3600)).toBe(true);
    expect(await store.claimIdemKey("sms_sent:atomic-1", 3600)).toBe(false);
  });

  it("dispatches verified resource SMS on Press 7 and spoken EN/ES trigger, enforces Press 9 exit-only, and skips summary SMS on DTMF language switch", async () => {
    const { env } = makeFullEnv({ STATIC_IVR_ONLY: "true" });
    const sentBodies: string[] = [];

    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const target = String(url);
      if (target.includes("/Messages.json")) {
        const form = new URLSearchParams(String(init?.body ?? ""));
        sentBodies.push(form.get("Body") ?? "");
        return new Response(JSON.stringify({ sid: "SM_RES_1" }), { status: 201 });
      }
      return new Response(JSON.stringify({ text: "safe", entity_count: 0 }), { status: 200 });
    });

    // 1. Pre-consent Press 9 is strictly exit-only (zero SMS dispatched)
    const preConsentToken = signTurnStateToken(
      {
        v: 2,
        callSid: "CA_EXIT_ONLY",
        locale: "en-US",
        consented: false,
        retryCount: 0,
        lastAction: "opening",
        lastReplyKey: "scriptA",
        ivrOnlyOverride: true,
        pinMode: false,
        exp: Math.floor(Date.now() / 1000) + 600,
      },
      TURN_SECRET,
    );
    const exitUrl = `https://staging.beaconstep.org/webhooks/turn?st=${encodeURIComponent(preConsentToken)}`;
    const exitBody = "CallSid=CA_EXIT_ONLY&From=%2B17075550199&Digits=9";
    const exitRes = await handleWorkerRequest(
      new Request(exitUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(exitUrl, exitBody),
        },
        body: exitBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(exitRes.status).toBe(200);
    expect(await exitRes.text()).toContain("<Hangup/>");
    expect(sentBodies).toHaveLength(0);

    // 2. Mid-call DTMF 2 language switch does NOT dispatch premature summary SMS
    const consentedToken = signTurnStateToken(
      {
        v: 2,
        callSid: "CA_PIN_SMS",
        locale: "en-US",
        consented: true,
        retryCount: 0,
        lastAction: "consent_granted",
        lastReplyKey: "continuePrompt",
        ivrOnlyOverride: true,
        pinMode: false,
        lastResourceDomain: "legal_aid",
        exp: Math.floor(Date.now() / 1000) + 600,
      },
      TURN_SECRET,
    );
    const turnUrl = `https://staging.beaconstep.org/webhooks/turn?st=${encodeURIComponent(consentedToken)}`;
    const switchBody = "CallSid=CA_PIN_SMS&From=%2B17075550199&Digits=2";
    const switchRes = await handleWorkerRequest(
      new Request(turnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl, switchBody),
        },
        body: switchBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(switchRes.status).toBe(200);
    expect(sentBodies).toHaveLength(0);

    // 3. Consented PIN-unlocked Press 7 dispatches verified D1 resource SMS (<= 160 GSM-7)
    const press7Body = "CallSid=CA_PIN_SMS&From=%2B17075550199&Digits=7";
    const press7Res = await handleWorkerRequest(
      new Request(turnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl, press7Body),
        },
        body: press7Body,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(press7Res.status).toBe(200);
    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0]).toContain("(707) 542-1290");
    expect(sentBodies[0]!.length).toBeLessThanOrEqual(160);
    expect(isGsm7Safe(sentBodies[0]!)).toBe(true);

    // 4. Spoken ES resource request for crisis number ("envíeme ese número de crisis") dispatches 988
    const esToken = signTurnStateToken(
      {
        v: 2,
        callSid: "CA_PIN_SMS",
        locale: "es-US",
        consented: true,
        retryCount: 0,
        lastAction: "resource_sms",
        lastReplyKey: "continuePrompt",
        ivrOnlyOverride: true,
        pinMode: false,
        lastResourceDomain: "mental_health_crisis",
        exp: Math.floor(Date.now() / 1000) + 600,
      },
      TURN_SECRET,
    );
    const esUrl = `https://staging.beaconstep.org/webhooks/turn?st=${encodeURIComponent(esToken)}`;
    const spokenBody = "CallSid=CA_PIN_SMS&From=%2B17075550199&SpeechResult=Env%C3%ADeme+ese+n%C3%BAmero";
    const spokenRes = await handleWorkerRequest(
      new Request(esUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(esUrl, spokenBody),
        },
        body: spokenBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(spokenRes.status).toBe(200);
    expect(sentBodies).toHaveLength(2);
    expect(sentBodies[1]).toContain("988");
    expect(sentBodies[1]!.length).toBeLessThanOrEqual(160);
    expect(isGsm7Safe(sentBodies[1]!)).toBe(true);
  });

  it("suppresses /webhooks/sms auto-reply on OptOutType=STOP and auto-detects Spanish without logging body", async () => {
    const { env } = makeFullEnv();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const smsUrl = "https://staging.beaconstep.org/webhooks/sms";
      const stopBody = "From=%2B17075550199&Body=STOP&OptOutType=STOP";
      const stopRes = await handleWorkerRequest(
        new Request(smsUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signTwilio(smsUrl, stopBody),
          },
          body: stopBody,
        }),
        env,
      );
      expect(stopRes.status).toBe(200);
      const stopXml = await stopRes.text();
      expect(stopXml).toContain("<Response/>");
      expect(stopXml).not.toContain("<Message>");

      const esBody = "From=%2B17075550199&Body=Hola+necesito+ayuda+Maria+Lopez";
      const esRes = await handleWorkerRequest(
        new Request(smsUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signTwilio(smsUrl, esBody),
          },
          body: esBody,
        }),
        env,
      );
      expect(esRes.status).toBe(200);
      const esXml = await esRes.text();
      expect(esXml).toContain("Llame a Belen al (707) 555-0100");

      const logs = logSpy.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(logs).not.toContain("Maria Lopez");
      expect(logs).not.toContain("7075550199");
      expect(logs).toContain('"cid":"sms_optout"');
    } finally {
      logSpy.mockRestore();
    }
  });

  it("formats <= 160 GSM-7 referral SMS in EN and ES for all 15 verified Sonoma County rows after 0005_verify_sonoma_schedules.sql", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(readFileSync(path.resolve("migrations/0004_county_resources.sql"), "utf8"));
    sqlite.exec(readFileSync(path.resolve("migrations/0005_verify_sonoma_schedules.sql"), "utf8"));
    const resourceStore = new D1CountyResourceStore(createSqliteD1Adapter(sqlite));
    const verified = await resourceStore.listVerifiedResources("sonoma_ca");
    expect(verified).toHaveLength(15);

    for (const record of verified) {
      for (const locale of ["en-US", "es-US"] as const) {
        const msg = formatResourceReferralSms(record, locale);
        expect(msg, `SMS missing for ${record.id} (${locale})`).not.toBeNull();
        expect(msg!.length).toBeLessThanOrEqual(160);
        expect(isGsm7Safe(msg!)).toBe(true);
        expect(msg).toContain(record.phone);
        expect(msg).toContain("STOP");
      }
    }
  });
});
