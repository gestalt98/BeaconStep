import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { assertDistinctHmacKeys } from "../../src/security/caller-identity.js";
import {
  clearInvitePinCache,
  encryptInvitePinRegistry,
  hashInvitePin,
  verifyInvitePin,
} from "../../src/security/invite-pins.js";
import { verifyTurnStateToken } from "../../src/security/turn-state.js";

const TWILIO_TOKEN = "twilio-pin-test-auth-token";
const TURN_SECRET = "turn-state-secret-key-0123456789";
const ANON_SECRET = "anon-id-secret-key-0123456789";
const PIN_MASTER_KEY = "invite-pins-master-key-0123456789abcdef";

function signTwilio(url: string, body: string): string {
  const params = new URLSearchParams(body);
  const sorted = [...params.keys()].sort();
  let payload = url;
  for (const key of sorted) {
    payload += key + (params.get(key) ?? "");
  }
  return createHmac("sha1", TWILIO_TOKEN).update(payload, "utf8").digest("base64");
}

function extractActionUrl(twiml: string): string {
  const m = twiml.match(/action="([^"]+)"/);
  return (m?.[1] ?? "").replaceAll("&amp;", "&");
}

function makePinEnv(enc: string, overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0002_quota_counters.sql"), "utf8"));
  return {
    DB: createSqliteD1Adapter(sqlite),
    PUBLIC_ORIGIN: "https://beaconstep.org",
    TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
    TURN_STATE_HMAC_KEY: TURN_SECRET,
    ANON_ID_HMAC_KEY: ANON_SECRET,
    INVITE_PINS_KEY: PIN_MASTER_KEY,
    INVITE_PINS_ENC: enc,
    STATIC_IVR_ONLY: "true",
    REDACTOR_BASE_URL: "https://redactor.prod.internal",
    REDACTOR_AUTH_TOKEN: "redactor-token-test",
    GROQ_API_KEY: "groq-synthetic-key",
    ...overrides,
  };
}

describe("Encrypted Invite PIN Registry & Quiet '*' DTMF Gate (S4-VOICE-04)", () => {
  it("encrypts with AES-256-GCM + HKDF subkeys, rejects tamper/expired/revoked PINs, and enforces key separation", () => {
    clearInvitePinCache();
    const enc = encryptInvitePinRegistry(
      {
        v: 1,
        pins: [
          { h: hashInvitePin("246810", PIN_MASTER_KEY), l: "pilot-active", e: "2099-01-01T00:00:00Z" },
          { h: hashInvitePin("111111", PIN_MASTER_KEY), l: "pilot-expired", e: "2020-01-01T00:00:00Z" },
          { h: hashInvitePin("222222", PIN_MASTER_KEY), l: "pilot-revoked", r: true },
        ],
      },
      PIN_MASTER_KEY,
    );

    expect(Buffer.byteLength(enc, "utf8")).toBeLessThanOrEqual(4800);
    expect(verifyInvitePin("246810", enc, PIN_MASTER_KEY)).toEqual({
      valid: true,
      label: "pilot-active",
    });
    expect(verifyInvitePin("246810#", enc, PIN_MASTER_KEY).valid).toBe(true);
    expect(verifyInvitePin("111111", enc, PIN_MASTER_KEY).valid).toBe(false);
    expect(verifyInvitePin("222222", enc, PIN_MASTER_KEY).valid).toBe(false);
    expect(verifyInvitePin("999999", enc, PIN_MASTER_KEY).valid).toBe(false);

    // Tampered ciphertext fails closed
    const parts = enc.split(".");
    const flippedCt = `${parts[1]![0] === "A" ? "B" : "A"}${parts[1]!.slice(1)}`;
    const tampered = `${parts[0]}.${flippedCt}.${parts[2]}`;
    expect(verifyInvitePin("246810", tampered, PIN_MASTER_KEY).valid).toBe(false);

    // Key separation guard catches reused INVITE_PINS_KEY
    expect(() =>
      assertDistinctHmacKeys({
        anonIdKey: PIN_MASTER_KEY,
        invitePinsKey: PIN_MASTER_KEY,
      }),
    ).toThrow(/must be distinct/);
  });

  it("unlocks unfettered Groq inference behind quiet '*' DTMF under STATIC_IVR_ONLY='true' while preserving full disclosure and 3-strike lockout", async () => {
    clearInvitePinCache();
    const enc = encryptInvitePinRegistry(
      {
        v: 1,
        pins: [{ h: hashInvitePin("654321", PIN_MASTER_KEY), l: "pilot-01" }],
      },
      PIN_MASTER_KEY,
    );
    const env = makePinEnv(enc);

    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const target = String(url);
      if (target.includes("/v1/health")) {
        return new Response(JSON.stringify({ status: "ok", ner_loaded: true }), { status: 200 });
      }
      if (target.includes("/v1/redact")) {
        return new Response(JSON.stringify({ text: "What should I bring to court?", entity_count: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Bring your court notice, a photo ID if you have one, and a pen." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    // 1. Public inbound call under STATIC_IVR_ONLY="true" plays zero-AI IVR with zero mention of '*' or PIN
    const inboundUrl = "https://beaconstep.org/webhooks/inbound";
    const inboundBody = "CallSid=CA_PIN_1&From=%2B17075550177";
    const inRes = await handleWorkerRequest(
      new Request(inboundUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(inboundUrl, inboundBody),
        },
        body: inboundBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const inXml = await inRes.text();
    expect(inXml).toContain("Press 1 for English");
    expect(inXml.toLowerCase()).not.toContain("pin");
    expect(inXml).not.toContain("star");
    const step1Url = extractActionUrl(inXml);
    expect(step1Url).toContain("/webhooks/turn?st=");

    // 1b. Pressing '1' on static IVR keeps /webhooks/turn?st= alive so '*' still works on the next menu
    const oneBody = "CallSid=CA_PIN_1&From=%2B17075550177&Digits=1";
    const oneRes = await handleWorkerRequest(
      new Request(step1Url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(step1Url, oneBody),
        },
        body: oneBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const afterOneUrl = extractActionUrl(await oneRes.text());
    expect(afterOneUrl).toContain("/webhooks/turn?st=");

    // 2. Tester presses quiet '*' on the follow-up menu -> receives DTMF-only <Gather input="dtmf" finishOnKey="#">
    const starBody = "CallSid=CA_PIN_1&From=%2B17075550177&Digits=*";
    const starRes = await handleWorkerRequest(
      new Request(afterOneUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(afterOneUrl, starBody),
        },
        body: starBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const starXml = await starRes.text();
    expect(starXml).toContain('<Gather input="dtmf" finishOnKey="#"');
    const pinUrl = extractActionUrl(starXml);

    // 3. Valid PIN -> unlocks ivrOnlyOverride=true, triggers prewarm, plays Script A with consented=false
    const pinBody = "CallSid=CA_PIN_1&From=%2B17075550177&Digits=654321";
    const pinRes = await handleWorkerRequest(
      new Request(pinUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(pinUrl, pinBody),
        },
        body: pinBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const pinXml = await pinRes.text();
    expect(pinXml).toContain("My name is Belen");
    const consentUrl = extractActionUrl(pinXml);
    const consentSt = verifyTurnStateToken(
      new URL(consentUrl).searchParams.get("st"),
      TURN_SECRET,
      "CA_PIN_1",
    );
    expect(consentSt.ok).toBe(true);
    if (consentSt.ok) {
      expect(consentSt.payload.ivrOnlyOverride).toBe(true);
      expect(consentSt.payload.consented).toBe(false);
    }

    // 4. Affirmative opt-in (Press 1) -> consented=true, still preserving ivrOnlyOverride=true
    const agreeBody = "CallSid=CA_PIN_1&From=%2B17075550177&Digits=1";
    const agreeRes = await handleWorkerRequest(
      new Request(consentUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(consentUrl, agreeBody),
        },
        body: agreeBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const turnUrl = extractActionUrl(await agreeRes.text());

    // 5. Substantive question reaches Groq primary inference under STATIC_IVR_ONLY="true"!
    const qBody = "CallSid=CA_PIN_1&From=%2B17075550177&SpeechResult=What+should+I+bring+to+court%3F";
    const qRes = await handleWorkerRequest(
      new Request(turnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl, qBody),
        },
        body: qBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const qXml = await qRes.text();
    expect(qXml).toContain("Bring your court notice");

    // 6. 3 failed PIN attempts lock out caller even if they later enter the valid PIN
    const envLock = makePinEnv(enc);
    for (let i = 1; i <= 3; i += 1) {
      const badBody = `CallSid=CA_PIN_1&From=%2B17075550166&Digits=00000${i}`;
      const badRes = await handleWorkerRequest(
        new Request(pinUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signTwilio(pinUrl, badBody),
          },
          body: badBody,
        }),
        envLock,
      );
      expect(await badRes.text()).toContain("/ivr/static/dtmf");
    }
    const lockedGoodBody = "CallSid=CA_PIN_1&From=%2B17075550166&Digits=654321";
    const lockedGoodRes = await handleWorkerRequest(
      new Request(pinUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(pinUrl, lockedGoodBody),
        },
        body: lockedGoodBody,
      }),
      envLock,
    );
    expect(await lockedGoodRes.text()).toContain("/ivr/static/dtmf");
  });
});
