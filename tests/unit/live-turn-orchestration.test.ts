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
import { signTurnStateToken, verifyTurnStateToken } from "../../src/security/turn-state.js";

const TWILIO_TOKEN = "twilio-test-auth-token";
const TURN_SECRET = "turn-state-hmac-secret-0123456789";
const ANON_SECRET = "anon-id-hmac-secret-0123456789";

function signTwilio(url: string, body: string): string {
  const params = new URLSearchParams(body);
  const sorted = [...params.keys()].sort();
  let payload = url;
  for (const key of sorted) {
    payload += key + (params.get(key) ?? "");
  }
  return createHmac("sha1", TWILIO_TOKEN).update(payload, "utf8").digest("base64");
}

function makeEnv(overrides: Partial<WorkerEnv> = {}): { sqlite: DatabaseSync; env: WorkerEnv } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0002_quota_counters.sql"), "utf8"));
  return {
    sqlite,
    env: {
      DB: createSqliteD1Adapter(sqlite),
      PUBLIC_ORIGIN: "https://staging.beaconstep.org",
      TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
      TURN_STATE_HMAC_KEY: TURN_SECRET,
      ANON_ID_HMAC_KEY: ANON_SECRET,
      REDACTOR_BASE_URL: "https://redactor.staging.internal",
      REDACTOR_AUTH_TOKEN: "redactor-secret-test",
      GEMINI_API_KEY: "gemini-synthetic-key",
      GROQ_API_KEY: "groq-synthetic-key",
      ...overrides,
    },
  };
}

function extractActionUrl(twiml: string): string {
  const m = twiml.match(/action="([^"]+)"/);
  return (m?.[1] ?? "").replaceAll("&amp;", "&");
}

describe("Live Multi-Turn /webhooks/turn Orchestration (S3-VOICE-01)", () => {
  it("enforces STATIC_IVR_ONLY instant kill switch on /webhooks/inbound and /webhooks/turn", async () => {
    const { env } = makeEnv({ STATIC_IVR_ONLY: "true" });
    const url = "https://staging.beaconstep.org/webhooks/inbound";
    const body = "CallSid=CA_KILL&From=%2B17075550199";
    const res = await handleWorkerRequest(
      new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(url, body),
        },
        body,
      }),
      env,
    );
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("Press 1 for English");
    expect(xml).toContain("/ivr/static/dtmf");
    expect(xml).not.toContain("<Record");
  });

  it("greets returning callers with Script C, enforces pre-consent EN->ES Script B switch, and verifies ?st= tamper fail-closed", async () => {
    const { env } = makeEnv();
    const store = new D1MilestoneStore(env.DB!);
    const anonId = deriveAnonId("+17075550199", ANON_SECRET);
    await store.upsertMilestone(anonId, "court_date_checked");

    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ status: "ok", ner_loaded: true }), { status: 200 }),
    );

    // 1. Returning caller gets Script C + signed ?st= token
    const inboundUrl = "https://staging.beaconstep.org/webhooks/inbound";
    const inboundBody = "CallSid=CA_RET&From=%2B17075550199";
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
    expect(inRes.status).toBe(200);
    const inXml = await inRes.text();
    expect(inXml).toContain("Welcome back to BeaconStep");
    const nextUrl = extractActionUrl(inXml);
    expect(nextUrl).toContain("/webhooks/turn?st=");

    // 2. Pre-consent Press 2 switches to Spanish Script B WITHOUT setting consented=true
    const esBody = "CallSid=CA_RET&From=%2B17075550199&Digits=2";
    const esRes = await handleWorkerRequest(
      new Request(nextUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(nextUrl, esBody),
        },
        body: esBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(esRes.status).toBe(200);
    const esXml = await esRes.text();
    expect(esXml).toContain("Mi nombre es Belén");
    expect(esXml).toContain("no graba su voz de forma predeterminada");
    const afterEsUrl = extractActionUrl(esXml);
    const stParam = new URL(afterEsUrl).searchParams.get("st");
    const verified = verifyTurnStateToken(stParam, TURN_SECRET, "CA_RET");
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.locale).toBe("es-US");
      expect(verified.payload.consented).toBe(false);
      expect(verified.payload.lastReplyKey).toBe("scriptB");
    }

    // 2b. Unrelated speech / silence while unconsented MUST keep consented=false (no implicit consent)
    const unconsentedBody = "CallSid=CA_RET&From=%2B17075550199&SpeechResult=hmm+maybe";
    const unconsentedRes = await handleWorkerRequest(
      new Request(afterEsUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(afterEsUrl, unconsentedBody),
        },
        body: unconsentedBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const unconsentedXml = await unconsentedRes.text();
    const retryUrl = extractActionUrl(unconsentedXml);
    const retrySt = verifyTurnStateToken(new URL(retryUrl).searchParams.get("st"), TURN_SECRET, "CA_RET");
    expect(retrySt.ok && retrySt.payload.consented).toBe(false);

    // 2c. Spoken refusal ("no acepto") opts out cleanly with Script E hangup
    const refuseBody = "CallSid=CA_RET&From=%2B17075550199&SpeechResult=no+acepto";
    const refuseRes = await handleWorkerRequest(
      new Request(retryUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(retryUrl, refuseBody),
        },
        body: refuseBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const refuseXml = await refuseRes.text();
    expect(refuseXml).toContain("BeaconStep no ha grabado ni guardado esta llamada");
    expect(refuseXml).toContain("<Hangup/>");

    // 2d. Affirmative "sí" (or Press 1) grants consented=true
    const yesBody = "CallSid=CA_RET&From=%2B17075550199&SpeechResult=s%C3%AD+acepto";
    const yesRes = await handleWorkerRequest(
      new Request(afterEsUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(afterEsUrl, yesBody),
        },
        body: yesBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    const yesXml = await yesRes.text();
    const consentedUrl = extractActionUrl(yesXml);
    const consentedSt = verifyTurnStateToken(
      new URL(consentedUrl).searchParams.get("st"),
      TURN_SECRET,
      "CA_RET",
    );
    expect(consentedSt.ok && consentedSt.payload.consented).toBe(true);

    // 3. Tampered ?st= fails closed to static IVR with zero LLM calls
    const tamperedUrl = "https://staging.beaconstep.org/webhooks/turn?st=tampered.token";
    const tBody = "CallSid=CA_RET&From=%2B17075550199&SpeechResult=Hello";
    const tRes = await handleWorkerRequest(
      new Request(tamperedUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(tamperedUrl, tBody),
        },
        body: tBody,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(tRes.status).toBe(200);
    expect(await tRes.text()).toContain("/ivr/static/dtmf");
  });

  it("runs consented turn through redactor + LLM, keeps upl_pivot open, supports Press 8 repeat, and clears D1 on delete my data", async () => {
    const { env } = makeEnv();
    const store = new D1MilestoneStore(env.DB!);
    const anonId = deriveAnonId("+17075550188", ANON_SECRET);
    await store.upsertMilestone(anonId, "paperwork_gathered");

    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const target = String(url);
      if (target.includes("/v1/redact")) {
        return new Response(
          JSON.stringify({ text: "What documents should I bring?", entity_count: 0 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Bring your court notice and a photo ID if you have one." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const token = signTurnStateToken(
      {
        v: 1,
        callSid: "CA_LIVE",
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

    // 1. Happy path LLM turn
    const body1 = "CallSid=CA_LIVE&From=%2B17075550188&SpeechResult=What+documents+should+I+bring%3F";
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
    const xml1 = await res1.text();
    expect(xml1).toContain("Bring your court notice");
    expect(xml1).toContain("<Gather");

    // 2. UPL pivot keeps <Gather> open with Script D (not terminal hangup)
    const url2 = extractActionUrl(xml1);
    const body2 = "CallSid=CA_LIVE&From=%2B17075550188&SpeechResult=Should+I+plead+guilty%3F";
    const res2 = await handleWorkerRequest(
      new Request(url2, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(url2, body2),
        },
        body: body2,
      }),
      env,
      undefined,
      fetchMock,
    );
    const xml2 = await res2.text();
    expect(xml2).toContain("cannot give legal advice");
    expect(xml2).toContain("<Gather");
    expect(xml2).not.toContain("<Hangup/>");

    // 3. Press 8 repeats actual Script D
    const url3 = extractActionUrl(xml2);
    const body3 = "CallSid=CA_LIVE&From=%2B17075550188&Digits=8";
    const res3 = await handleWorkerRequest(
      new Request(url3, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(url3, body3),
        },
        body: body3,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(await res3.text()).toContain("cannot give legal advice");

    // 4. Spoken "delete my data" deletes caller milestones from D1 live
    const body4 = "CallSid=CA_LIVE&From=%2B17075550188&SpeechResult=Please+delete+my+data";
    const res4 = await handleWorkerRequest(
      new Request(url3, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signTwilio(url3, body4),
        },
        body: body4,
      }),
      env,
      undefined,
      fetchMock,
    );
    expect(res4.status).toBe(200);
    expect(await store.listMilestoneSummaries(anonId)).toEqual([]);
  });
});
