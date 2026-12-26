import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { inboundSmsAutoReply, isGsm7Safe } from "../../src/voice/scripts.js";

function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
): string {
  const sortedKeys = Object.keys(params).sort();
  let payload = url;
  for (const key of sortedKeys) {
    payload += `${key}${params[key]}`;
  }
  return createHmac("sha1", authToken).update(payload, "utf8").digest("base64");
}

function makeEnv(): WorkerEnv {
  return {
    PUBLIC_ORIGIN: "https://beaconstep.org",
    TWILIO_ACCOUNT_SID: "AC_TEST_SMS",
    TWILIO_AUTH_TOKEN: "test-twilio-auth-token-sms",
    TWILIO_FROM_NUMBER: "+17075550100",
    ANON_ID_HMAC_KEY: "anon-key-1",
    DELETE_TOKEN_HMAC_KEY: "delete-key-2",
    TURN_STATE_HMAC_KEY: "turn-key-3",
    INVITE_PINS_KEY: "invite-key-4",
  };
}

describe("S5-SMS-00: Stateless HMAC-verified /webhooks/sms zero-LLM inbound auto-reply", () => {
  it("keeps EN and ES auto-reply templates <= 160 GSM-7 chars with zero dashes", () => {
    for (const locale of ["en-US", "es-US"] as const) {
      const text = inboundSmsAutoReply(locale);
      expect(text.length).toBeLessThanOrEqual(160);
      expect(isGsm7Safe(text)).toBe(true);
      expect(text).not.toContain("\u2014");
      expect(text).not.toContain("\u2013");
      expect(text).toContain("STOP");
      expect(text).toContain("988/911");
    }
  });

  it("fails closed with HTTP 403 on missing or invalid Twilio HMAC signature", async () => {
    const req = new Request("https://beaconstep.org/webhooks/sms", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Twilio-Signature": "invalid-sig",
      },
      body: "From=%2B17075550199&Body=Hello+my+name+is+Jane+Doe",
    });

    const res = await handleWorkerRequest(req, makeEnv());
    expect(res.status).toBe(403);
  });

  it("returns bilingual <= 160-char TwiML with zero LLM calls and zero body logging", async () => {
    const fetchSpy = vi.fn(async () => new Response("unexpected", { status: 500 }));
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      for (const [query, expectedSnippet] of [
        ["", "BeaconStep does not read text replies yet"],
        ["?locale=es-US", "BeaconStep aun no lee mensajes"],
      ] as const) {
        const url = `https://beaconstep.org/webhooks/sms${query}`;
        const params = {
          From: "+17075550199",
          Body: "Sensitive PII Jane Doe case 123456",
          MessageSid: "SM00000000000000000000000000000001",
        };
        const sig = computeTwilioSignature("test-twilio-auth-token-sms", url, params);
        const body = new URLSearchParams(params).toString();

        const req = new Request(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": sig,
          },
          body,
        });

        const res = await handleWorkerRequest(req, makeEnv(), undefined, fetchSpy as unknown as typeof fetch);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("application/xml");
        const xml = await res.text();
        expect(xml).toContain("<Response>");
        expect(xml).toContain("<Message>");
        expect(xml).toContain(expectedSnippet);
      }

      // Zero outbound LLM or external HTTP calls
      expect(fetchSpy).not.toHaveBeenCalled();

      // Zero inbound message body or caller phone number logged
      const loggedText = logSpy.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(loggedText).not.toContain("Jane Doe");
      expect(loggedText).not.toContain("123456");
      expect(loggedText).not.toContain("7075550199");
      expect(loggedText).toContain('"cid":"sms_inbound"');
    } finally {
      logSpy.mockRestore();
    }
  });
});
