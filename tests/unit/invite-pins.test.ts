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
          { h: hashInvitePin("1234", PIN_MASTER_KEY), l: "pilot-4digit", e: "2099-01-01T00:00:00Z" },
          { h: hashInvitePin("9876543210", PIN_MASTER_KEY), l: "pilot-10digit", e: "2099-01-01T00:00:00Z" },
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
    expect(verifyInvitePin("1234", enc, PIN_MASTER_KEY)).toEqual({
      valid: true,
      label: "pilot-4digit",
    });
    expect(verifyInvitePin("9876543210#", enc, PIN_MASTER_KEY)).toEqual({
      valid: true,
      label: "pilot-10digit",
    });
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

    // 1. Closed-pilot inbound call under STATIC_IVR_ONLY="true" immediately plays upfront DTMF-only PIN gate (Ruling S9-1, #265)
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
    expect(inXml).toContain("closed pilot");
    expect(inXml).toContain("piloto cerrado");
    expect(inXml).toContain('<Gather input="dtmf" finishOnKey="#"');
    expect(inXml).not.toContain("numDigits=");
    expect(inXml).not.toContain("Press 1 for English");
    const pinUrl = extractActionUrl(inXml);
    expect(pinUrl).toContain("/webhooks/turn?st=");

    // 2. Valid PIN -> unlocks ivrOnlyOverride=true, triggers prewarm, plays Script A with consented=true (Ruling S9-2, #266)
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
    expect(pinXml).toContain("my name is Belen");
    expect(pinXml).toContain('speechTimeout="auto"');
    expect(pinXml).not.toContain('enhanced="true"');
    const turnUrl = extractActionUrl(pinXml);
    const turnSt = verifyTurnStateToken(
      new URL(turnUrl).searchParams.get("st"),
      TURN_SECRET,
      "CA_PIN_1",
    );
    expect(turnSt.ok).toBe(true);
    if (turnSt.ok) {
      expect(turnSt.payload.ivrOnlyOverride).toBe(true);
      expect(turnSt.payload.consented).toBe(true);
    }

    // 3. Caller immediately asks a substantive question -> reaches Groq primary inference directly under STATIC_IVR_ONLY="true"!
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

    // 6. Invalid PIN re-prompts in pinMode for attempts 1-2 (allowing recovery), then locks out on attempt 3
    const envRecover = makePinEnv(enc);
    const badOnceBody = "CallSid=CA_PIN_1&From=%2B17075550155&Digits=000001";
    const badOnceRes = await handleWorkerRequest(
      new Request(pinUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(pinUrl, badOnceBody),
        },
        body: badOnceBody,
      }),
      envRecover,
    );
    const badOnceXml = await badOnceRes.text();
    expect(badOnceXml).toContain("not recognized");
    expect(badOnceXml).toContain('<Gather input="dtmf" finishOnKey="#"');
    expect(badOnceXml).not.toContain("numDigits=");
    const retryPinUrl = extractActionUrl(badOnceXml);
    expect(retryPinUrl).toContain("/webhooks/turn?st=");
    const retryGoodBody = "CallSid=CA_PIN_1&From=%2B17075550155&Digits=654321";
    const retryGoodRes = await handleWorkerRequest(
      new Request(retryPinUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(retryPinUrl, retryGoodBody),
        },
        body: retryGoodBody,
      }),
      envRecover,
      undefined,
      fetchMock,
    );
    expect(await retryGoodRes.text()).toContain("my name is Belen");

    // 7. 3 failed PIN attempts lock out caller even if they later enter the valid PIN
    const envLock = makePinEnv(enc);
    let currentPinUrl = pinUrl;
    for (let i = 1; i <= 3; i += 1) {
      const badBody = `CallSid=CA_PIN_1&From=%2B17075550166&Digits=00000${i}`;
      const badRes = await handleWorkerRequest(
        new Request(currentPinUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signTwilio(currentPinUrl, badBody),
          },
          body: badBody,
        }),
        envLock,
      );
      const badXml = await badRes.text();
      if (i < 3) {
        expect(badXml).toContain("not recognized");
        currentPinUrl = extractActionUrl(badXml);
        expect(currentPinUrl).toContain("/webhooks/turn?st=");
      } else {
        expect(badXml).toContain("Sorry, I could not verify your PIN");
        expect(badXml).toContain("<Hangup/>");
      }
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
    const lockedGoodXml = await lockedGoodRes.text();
    expect(lockedGoodXml).toContain("Sorry, I could not verify your PIN");
    expect(lockedGoodXml).toContain("<Hangup/>");
  });
});
