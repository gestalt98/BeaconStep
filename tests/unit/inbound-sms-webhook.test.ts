import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { deriveAnonId } from "../../src/security/caller-identity.js";
import { generateWebAuthCode, hashWebAuthCode } from "../../src/security/web-session.js";
import { inboundSmsAutoReply, isGsm7Safe } from "../../src/voice/scripts.js";
import { routeInboundSmsKeyword } from "../../src/voice/sms-keywords.js";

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
  it("keeps EN and ES auto-reply templates <= 160 GSM-7 chars with zero dashes (with and without phone number)", () => {
    for (const locale of ["en-US", "es-US"] as const) {
      for (const phone of [undefined, "(707) 555-0100"] as const) {
        const text = inboundSmsAutoReply(locale, phone);
        expect(text.length).toBeLessThanOrEqual(160);
        expect(isGsm7Safe(text)).toBe(true);
        expect(text).not.toContain("\u2014");
        expect(text).not.toContain("\u2013");
        expect(text).toContain("STOP");
        expect(text).toContain("988/911");
        if (phone) {
          expect(text).toContain(phone);
        }
      }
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
        ["", "Call Belen at (707) 555-0100"],
        ["?locale=es-US", "Llame a Belen al (707) 555-0100"],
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

  it("routes all bounded zero-LLM keywords <= 160 GSM-7 chars, purges #c=/#a= on all 7 FCC opt-out keywords, and erases D1 on DELETE/BORRAR (S7-SMS-02 #158)", async () => {
    const sqlite = new DatabaseSync(":memory:");
    for (const file of [
      "migrations/0001_milestones.sql",
      "migrations/0002_quota_counters.sql",
      "migrations/0003_short_note_codes.sql",
      "migrations/0006_unified_auth.sql",
    ]) {
      sqlite.exec(readFileSync(path.resolve(file), "utf8"));
    }
    const db = createSqliteD1Adapter(sqlite);
    const store = new D1MilestoneStore(db);
    const env: WorkerEnv = { ...makeEnv(), DB: db };
    const fetchSpy = vi.fn(async () => new Response("unexpected", { status: 500 }));

    // 1. All bounded keywords produce <= 160 GSM-7 replies with zero em/en-dashes
    for (const kw of ["STEPS", "PASOS", "HELP", "AYUDA", "LEGAL", "ABOGADO", "988", "CRISIS", "ES", "EN", "DELETE", "BORRAR"]) {
      const r = routeInboundSmsKeyword({ optOutType: "", rawBody: kw, detectedLocale: "en-US" });
      expect(r.reply, kw).not.toBeNull();
      expect(r.reply!.length, kw).toBeLessThanOrEqual(160);
      expect(isGsm7Safe(r.reply!), kw).toBe(true);
      expect(r.reply!).not.toContain("\u2014");
      expect(r.reply!).not.toContain("\u2013");
    }

    // 2. All 7 FCC opt-out keywords (+ Spanish ALTO/BAJA, hyphens/punctuation) return empty <Response/> and purge unconsumed #c=/#a= codes
    const fccVariants = [
      "STOP",
      "quit.",
      "END!",
      "  Revoke ",
      "OPT OUT",
      "opt-out",
      "Cancel",
      "UNSUBSCRIBE",
      "ALTO",
      "baja",
    ];
    for (let i = 0; i < fccVariants.length; i += 1) {
      const kw = fccVariants[i]!;
      const phone = `+170755501${String(10 + i).padStart(2, "0")}`;
      const anonId = deriveAnonId(phone, env.ANON_ID_HMAC_KEY!);
      const rawCode = generateWebAuthCode();
      const codeHash = hashWebAuthCode(rawCode);
      const expIso = new Date(Date.now() + 600_000).toISOString();
      await store.createWebAuthCode(codeHash, anonId, "notes_auth", expIso);
      await store.createNoteCode(`nc-${i}`, anonId, `jti-${i}`, expIso);

      const url = "https://beaconstep.org/webhooks/sms";
      const params = { From: phone, Body: kw, MessageSid: `SM_OPT_${i}` };
      const sig = computeTwilioSignature(env.TWILIO_AUTH_TOKEN!, url, params);
      const res = await handleWorkerRequest(
        new Request(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": sig,
          },
          body: new URLSearchParams(params).toString(),
        }),
        env,
        undefined,
        fetchSpy as unknown as typeof fetch,
      );
      expect(res.status, kw).toBe(200);
      const xml = await res.text();
      expect(xml, kw).toContain("<Response/>");
      expect(xml, kw).not.toContain("<Message>");
      expect((await store.consumeWebAuthCode(codeHash)).consumed, `${kw} purged web_auth_code`).toBe(false);
      expect(await store.resolveNoteCode(`nc-${i}`), `${kw} purged note_code`).toBeNull();
    }

    // 3. DELETE / BORRAR atomically erases all 4 D1 tables for the caller
    const delPhone = "+17075550195";
    const delAnonId = deriveAnonId(delPhone, env.ANON_ID_HMAC_KEY!);
    await store.upsertMilestone(delAnonId, "court_date_checked", "2027-04-01");
    await store.upsertCallerAuthCredential(delAnonId, "hmac_sha256_v1$salt$hash");
    const delUrl = "https://beaconstep.org/webhooks/sms";
    const delParams = { From: delPhone, Body: "  BORRAR! ", MessageSid: "SM_DEL_1" };
    const delSig = computeTwilioSignature(env.TWILIO_AUTH_TOKEN!, delUrl, delParams);
    const delRes = await handleWorkerRequest(
      new Request(delUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": delSig,
        },
        body: new URLSearchParams(delParams).toString(),
      }),
      env,
      undefined,
      fetchSpy as unknown as typeof fetch,
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.text()).toContain("borrados");
    expect(await store.listMilestoneSummaries(delAnonId)).toHaveLength(0);
    expect(await store.getCallerAuthCredential(delAnonId)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
