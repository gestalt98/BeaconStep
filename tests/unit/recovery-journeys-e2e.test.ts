import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { D1JourneyStore } from "../../src/adapters/store/d1-journey-store.js";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import {
  detectRecoveryJourneysFromText,
  parseAndStripJourneyTags,
} from "../../src/core/recovery-journeys.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import { deriveAnonId } from "../../src/security/caller-identity.js";
import {
  clearInvitePinCache,
  encryptInvitePinRegistry,
  hashInvitePin,
} from "../../src/security/invite-pins.js";

const TWILIO_TOKEN = "twilio-journey-e2e-token";
const TURN_SECRET = "turn-secret-key-journey-0123456789";
const ANON_SECRET = "anon-secret-key-journey-0123456789";
const PIN_KEY = "pin-master-key-journey-0123456789abcdef";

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

function makeJourneyEnv(): WorkerEnv {
  clearInvitePinCache();
  const sqlite = new DatabaseSync(":memory:");
  for (const mig of [
    "migrations/0001_milestones.sql",
    "migrations/0002_quota_counters.sql",
    "migrations/0003_short_note_codes.sql",
    "migrations/0004_county_resources.sql",
    "migrations/0005_verify_sonoma_schedules.sql",
    "migrations/0006_unified_auth.sql",
    "migrations/0007_sms_nudge_telemetry.sql",
    "migrations/0009_caller_journeys.sql",
    "migrations/0010_recovery_journey_resources.sql",
  ]) {
    sqlite.exec(readFileSync(path.resolve(mig), "utf8"));
  }
  const enc = encryptInvitePinRegistry(
    { v: 1, pins: [{ h: hashInvitePin("24681099", PIN_KEY), l: "pilot-s9" }] },
    PIN_KEY,
  );
  return {
    DB: createSqliteD1Adapter(sqlite),
    PUBLIC_ORIGIN: "https://beaconstep.org",
    TWILIO_ACCOUNT_SID: "AC_S9_JOURNEY",
    TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
    TWILIO_FROM_NUMBER: "+17075550199",
    PILOT_INBOUND_DID: "+17075550199",
    TURN_STATE_HMAC_KEY: TURN_SECRET,
    ANON_ID_HMAC_KEY: ANON_SECRET,
    INVITE_PINS_KEY: PIN_KEY,
    INVITE_PINS_ENC: enc,
    STATIC_IVR_ONLY: "true",
    SMS_ENABLED: "true",
    REDACTOR_BASE_URL: "https://redactor.prod.internal",
    REDACTOR_AUTH_TOKEN: "redactor-token-s9",
    GROQ_API_KEY: "groq-synthetic-s9",
  };
}

describe("Sprint 9 Wave 2: Recovery Journeys v1 Option B Hybrid E2E (#271)", () => {
  it("parses and strips LLM journey/status tags fail-closed and detects multi-journey EN/ES stories", () => {
    const parsed = parseAndStripJourneyTags(
      "You can get a warm meal tonight and start your ID waiver at Caritas. [JOURNEYS:food,id_recovery,bogus_key] [STATUS:housing=completed,food=invalid]",
    );
    expect(parsed.spokenReply).toBe(
      "You can get a warm meal tonight and start your ID waiver at Caritas.",
    );
    expect(parsed.spokenReply).not.toContain("[JOURNEYS");
    expect(parsed.spokenReply).not.toContain("[STATUS");
    expect(parsed.journeys).toEqual(["food", "id_recovery"]);
    expect(parsed.statusUpdates).toEqual([{ journeyKey: "housing", status: "completed" }]);

    expect(
      detectRecoveryJourneysFromText(
        "Necesito comida caliente, recuperar mi identificacion y un celular gratuito.",
      ),
    ).toEqual(["food", "id_recovery", "free_cell_phone"]);
  });

  it("tracks multiple journeys in one call, dispatches verified referral SMS, remembers state on return call, and updates status via voice", async () => {
    const env = makeJourneyEnv();
    const sentSmsBodies: string[] = [];
    let llmTurnIndex = 0;

    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const target = String(url);
      if (target.includes("/v1/health")) {
        return new Response(JSON.stringify({ status: "ok", ner_loaded: true }), { status: 200 });
      }
      if (target.includes("/v1/redact")) {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
        return new Response(JSON.stringify({ text: parsed.text ?? "", entity_count: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (target.includes("/Messages.json")) {
        const form = new URLSearchParams(String(init?.body ?? ""));
        sentSmsBodies.push(form.get("Body") ?? "");
        return new Response(JSON.stringify({ sid: `SM_${sentSmsBodies.length}` }), { status: 201 });
      }
      llmTurnIndex += 1;
      const content =
        llmTurnIndex === 1
          ? "You can get a warm meal at Redwood Gospel Mission and start your ID waiver with DMV or Caritas. [JOURNEYS:food,id_recovery,free_cell_phone]"
          : "That is great news about your ID voucher. Let us check on your free phone next. [STATUS:id_recovery=completed]";
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    // Call 1: Inbound closed-pilot PIN -> 8-digit PIN -> direct voice story mentioning 3 journeys
    const inboundUrl = "https://beaconstep.org/webhooks/inbound";
    const inBody1 = "CallSid=CA_J1&From=%2B17075550188";
    const inRes1 = await handleWorkerRequest(
      new Request(inboundUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(inboundUrl, inBody1),
        },
        body: inBody1,
      }),
      env,
      undefined,
      fetchMock,
    );
    const pinUrl1 = extractActionUrl(await inRes1.text());

    const pinBody1 = "CallSid=CA_J1&From=%2B17075550188&Digits=24681099";
    const pinRes1 = await handleWorkerRequest(
      new Request(pinUrl1, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(pinUrl1, pinBody1),
        },
        body: pinBody1,
      }),
      env,
      undefined,
      fetchMock,
    );
    const turnUrl1 = extractActionUrl(await pinRes1.text());

    const storyBody =
      "CallSid=CA_J1&From=%2B17075550188&SpeechResult=I+need+a+warm+meal+tonight%2C+lost+my+ID%2C+and+need+a+free+cell+phone";
    const storyRes = await handleWorkerRequest(
      new Request(turnUrl1, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl1, storyBody),
        },
        body: storyBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const storyXml = await storyRes.text();
    expect(storyXml).toContain("Redwood Gospel Mission");
    expect(storyXml).not.toContain("[JOURNEYS:");

    // Verify all 3 verified referral SMS sent out of the call (within MAX_SMS_PER_CALL=3)
    expect(sentSmsBodies).toHaveLength(3);
    expect(sentSmsBodies.some((b) => b.includes("(707) 578-1830"))).toBe(true); // Warm meal
    expect(sentSmsBodies.some((b) => b.includes("(800) 777-0133"))).toBe(true); // CA DMV
    expect(sentSmsBodies.some((b) => b.includes("(877) 858-7463"))).toBe(true); // CA LifeLine

    // Verify D1 stored all 3 journeys for anonId
    const anonId = deriveAnonId("+17075550188", ANON_SECRET);
    const journeyStore = new D1JourneyStore(env.DB!);
    const afterCall1 = await journeyStore.listActiveJourneys(anonId);
    expect(afterCall1.map((j) => j.journeyKey)).toEqual(["food", "id_recovery", "free_cell_phone"]);
    expect(afterCall1.every((j) => j.status === "referral_sent")).toBe(true);

    // Call 2 (Return call): Belen remembers active journeys on PIN acceptance and updates status on voice reply
    const inBody2 = "CallSid=CA_J2&From=%2B17075550188";
    const inRes2 = await handleWorkerRequest(
      new Request(inboundUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(inboundUrl, inBody2),
        },
        body: inBody2,
      }),
      env,
      undefined,
      fetchMock,
    );
    const pinUrl2 = extractActionUrl(await inRes2.text());

    const pinBody2 = "CallSid=CA_J2&From=%2B17075550188&Digits=24681099";
    const pinRes2 = await handleWorkerRequest(
      new Request(pinUrl2, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(pinUrl2, pinBody2),
        },
        body: pinBody2,
      }),
      env,
      undefined,
      fetchMock,
    );
    const pinXml2 = await pinRes2.text();
    expect(pinXml2).toContain("Welcome back");
    expect(pinXml2).toContain("Last time we looked at");
    expect(pinXml2).toContain("getting your ID back");
    const turnUrl2 = extractActionUrl(pinXml2);

    const statusBody =
      "CallSid=CA_J2&From=%2B17075550188&SpeechResult=I+got+my+ID+voucher+already";
    const statusRes = await handleWorkerRequest(
      new Request(turnUrl2, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(turnUrl2, statusBody),
        },
        body: statusBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const statusXml = await statusRes.text();
    expect(statusXml).toContain("great news about your ID voucher");
    expect(statusXml).not.toContain("[STATUS:");

    const afterCall2 = await journeyStore.listActiveJourneys(anonId);
    expect(afterCall2.map((j) => j.journeyKey)).toEqual(["food", "free_cell_phone"]);
    const allAfterCall2 = await journeyStore.listAllJourneys(anonId);
    expect(allAfterCall2.find((j) => j.journeyKey === "id_recovery")?.status).toBe("completed");
  });
});
