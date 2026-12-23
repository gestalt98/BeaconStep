import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import { TwilioAdapter } from "../../src/adapters/telephony/twilio-adapter.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { signTurnStateToken } from "../../src/security/turn-state.js";
import { isGsm7Safe } from "../../src/voice/scripts.js";

const TWILIO_TOKEN = "twilio-handoff-sms-test-token";
const TURN_SECRET = "turn-state-handoff-secret-0123456789";
const ANON_SECRET = "anon-id-handoff-secret-0123456789";

function signTwilio(url: string, body: string): string {
  const params = new URLSearchParams(body);
  const sorted = [...params.keys()].sort();
  let payload = url;
  for (const key of sorted) {
    payload += key + (params.get(key) ?? "");
  }
  return createHmac("sha1", TWILIO_TOKEN).update(payload, "utf8").digest("base64");
}

function makeEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0002_quota_counters.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0003_short_note_codes.sql"), "utf8"));
  return {
    DB: createSqliteD1Adapter(sqlite),
    PUBLIC_ORIGIN: "https://staging.beaconstep.org",
    TWILIO_ACCOUNT_SID: "AC_TEST_ACCOUNT",
    TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
    TWILIO_FROM_NUMBER: "+17075550100",
    TURN_STATE_HMAC_KEY: TURN_SECRET,
    ANON_ID_HMAC_KEY: ANON_SECRET,
    REDACTOR_BASE_URL: "https://redactor.staging.internal",
    REDACTOR_AUTH_TOKEN: "redactor-secret",
    GROQ_API_KEY: "groq-synthetic-key",
    ...overrides,
  };
}

describe("Interim Warm Handoff (S4-VOICE-02) & SMS Companion (S4-VOICE-01)", () => {
  it("dials pilot coordinator with 18s timeout & accurate non-lawyer disclosure when WARM_HANDOFF_ENABLED='true', and falls back to Legal Aid directory on no-answer", async () => {
    const env = makeEnv({
      WARM_HANDOFF_ENABLED: "true",
      WARM_HANDOFF_TARGET_E164: "+17075550142",
    });
    const token = signTurnStateToken(
      {
        v: 1,
        callSid: "CA_HANDOFF",
        locale: "en-US",
        consented: true,
        retryCount: 0,
        lastAction: "opening",
        lastReplyKey: "scriptA",
        exp: Math.floor(Date.now() / 1000) + 600,
      },
      TURN_SECRET,
    );
    const turnUrl = `https://staging.beaconstep.org/webhooks/turn?st=${encodeURIComponent(token)}`;
    const body = "CallSid=CA_HANDOFF&From=%2B17075550199&Digits=0";
    const res = await handleWorkerRequest(
      new Request(turnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl, body),
        },
        body,
      }),
      env,
    );
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("BeaconStep pilot coordinator");
    expect(xml).toContain("not a lawyer");
    expect(xml).toContain('<Dial timeout="18" record="do-not-record"');
    expect(xml).toContain("<Number>+17075550142</Number>");
    expect(xml).toContain("/webhooks/handoff-status?locale=en-US");
    expect(xml).not.toContain("<Record");

    // Fallback on DialCallStatus=no-answer
    const statusUrl = "https://staging.beaconstep.org/webhooks/handoff-status?locale=en-US";
    const noAnswerBody = "CallSid=CA_HANDOFF&DialCallStatus=no-answer";
    const fallbackRes = await handleWorkerRequest(
      new Request(statusUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(statusUrl, noAnswerBody),
        },
        body: noAnswerBody,
      }),
      env,
    );
    const fallbackXml = await fallbackRes.text();
    expect(fallbackXml).toContain("Legal Aid of Sonoma County");
    expect(fallbackXml).toContain('7 0 7<break time="800ms"/> 5 4 2<break time="800ms"/> 1 2 9 0');

    // Completed call hangs up cleanly
    const doneBody = "CallSid=CA_HANDOFF&DialCallStatus=completed";
    const doneRes = await handleWorkerRequest(
      new Request(statusUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(statusUrl, doneBody),
        },
        body: doneBody,
      }),
      env,
    );
    expect(await doneRes.text()).toContain("<Hangup/>");
  });

  it("dispatches single-segment GSM-7 <= 160-char /notes#c= SMS once per call when SMS_ENABLED='true' and handles Twilio 21614 landline errors non-fatally", async () => {
    const env = makeEnv({ SMS_ENABLED: "true" });
    const sentSmsBodies: string[] = [];

    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const target = String(url);
      if (target.includes("/v1/redact")) {
        return new Response(JSON.stringify({ text: "What should I bring?", entity_count: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (target.includes("/Messages.json")) {
        const form = new URLSearchParams(String(init?.body ?? ""));
        sentSmsBodies.push(form.get("Body") ?? "");
        return new Response(JSON.stringify({ sid: "SM_SYNTHETIC_1" }), { status: 201 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Bring your court notice and a pen." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const token = signTurnStateToken(
      {
        v: 1,
        callSid: "CA_SMS_1",
        locale: "es-US",
        consented: true,
        retryCount: 0,
        lastAction: "opening",
        lastReplyKey: "scriptB",
        exp: Math.floor(Date.now() / 1000) + 600,
      },
      TURN_SECRET,
    );
    const turnUrl = `https://staging.beaconstep.org/webhooks/turn?st=${encodeURIComponent(token)}`;
    const body1 = "CallSid=CA_SMS_1&From=%2B17075550199&SpeechResult=Que+llevo+a+la+corte";
    const res1 = await handleWorkerRequest(
      new Request(turnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl, body1),
        },
        body: body1,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(res1.status).toBe(200);
    expect(sentSmsBodies).toHaveLength(1);
    const sms = sentSmsBodies[0]!;
    expect(sms).toMatch(/https:\/\/beaconstep\.org\/notes#c=[A-Za-z0-9_-]{16}/);
    expect(sms.length).toBeLessThanOrEqual(160);
    expect(isGsm7Safe(sms)).toBe(true);

    // Second turn on same callSid does NOT dispatch a duplicate summary SMS
    const body2 = "CallSid=CA_SMS_1&From=%2B17075550199&SpeechResult=Donde+esta+la+sala";
    await handleWorkerRequest(
      new Request(turnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl, body2),
        },
        body: body2,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(sentSmsBodies).toHaveLength(1);

    // Twilio 21614 landline error is handled non-fatally
    const landlineAdapter = new TwilioAdapter({
      accountSid: "AC_TEST",
      authToken: TWILIO_TOKEN,
      fromNumber: "+17075550100",
      fetchImpl: async () =>
        new Response(JSON.stringify({ code: 21614, message: "Not a valid mobile number" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    });
    await expect(
      landlineAdapter.sendSms("+17075550199", "Test guide", "idem-landline-1"),
    ).resolves.toBeUndefined();
  });
});
