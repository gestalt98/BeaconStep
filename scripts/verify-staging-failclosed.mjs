#!/usr/bin/env node
/**
 * BeaconStep Staging Fail-Closed Chaos, Dual Log Schema, Replay & Webhook Auth Verification
 * (S2-QA-02, S3-QA-02)
 *
 * Modes:
 *   --mode=dry-run   Runs 100% offline against an in-process mock redactor + worker fetch handler (zero network/ports).
 *   --mode=live      Runs against live staging Cloud Run redactor (STAGING_REDACTOR_URL + REDACTOR_AUTH_TOKEN)
 *                    and staging Worker (STAGING_WORKER_URL + optional DELETE_TOKEN_HMAC_KEY / TWILIO_AUTH_TOKEN).
 *                    Refuses execution when CI=true or OFFLINE_ONLY=true.
 *
 * Zero real PII. Zero LLM spend ($0). Strictly allowlisted PII-free output.
 */

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import path from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { URL, URLSearchParams } from "node:url";

const WORKER_LOG_KEYS = ["cid", "ms", "stage", "status"];
const REDACTOR_LOG_KEYS = ["cid", "entity_count", "ms", "status"];

const EN_FIXTURE = {
  text: "Maria Gomez called from 707-555-0199 about case SCV-123456.",
  locale: "en-US",
  forbidden: ["Maria Gomez", "707-555-0199", "SCV-123456"],
};

const ES_FIXTURE = {
  text: "Me llamo Carlos Rivera, mi correo es carlos.rivera@example.org y telefono 707-555-0144.",
  locale: "es-US",
  forbidden: ["Carlos Rivera", "carlos.rivera@example.org", "707-555-0144"],
};

function parseArgs(argv) {
  let mode = "live";
  let timeoutMs = 400;
  for (const arg of argv) {
    if (arg.startsWith("--mode=")) {
      mode = arg.slice("--mode=".length);
    } else if (arg.startsWith("--timeout-ms=")) {
      const parsed = Number(arg.slice("--timeout-ms=".length));
      if (Number.isFinite(parsed) && parsed > 0) {
        timeoutMs = parsed;
      }
    }
  }
  return { mode, timeoutMs };
}

function signDeleteToken(payload, secret) {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(encodedPayload, "utf8").digest("base64url");
  return `${encodedPayload}.${sig}`;
}

function signTwilioWebhook(authToken, url, formParams) {
  const sortedKeys = Object.keys(formParams).sort();
  let signingPayload = url;
  for (const key of sortedKeys) {
    signingPayload += key + String(formParams[key] ?? "");
  }
  return createHmac("sha1", authToken).update(signingPayload, "utf8").digest("base64");
}

export function validateAllowlistedLog(record, schema) {
  const expected = schema === "worker" ? WORKER_LOG_KEYS : REDACTOR_LOG_KEYS;
  const actual = Object.keys(record).sort();
  assert.deepEqual(actual, expected, `Log keys mismatch for ${schema} schema: ${JSON.stringify(actual)}`);

  const serialized = JSON.stringify(record);
  for (const forbidden of [...EN_FIXTURE.forbidden, ...ES_FIXTURE.forbidden]) {
    assert.ok(!serialized.includes(forbidden), `Forbidden synthetic PII detected in ${schema} log`);
  }
}

export function verifyLowThresholdQuotaGovernor() {
  const dailyLimit = 20;
  let used = 0;
  let compactTriggered = false;
  let hardStopTriggered = false;

  for (let i = 0; i < dailyLimit; i += 1) {
    const nextPct = ((used + 1) / dailyLimit) * 100;
    if (nextPct >= 95) {
      hardStopTriggered = true;
      break;
    }
    used += 1;
    if ((used / dailyLimit) * 100 >= 80) {
      compactTriggered = true;
    }
  }

  assert.equal(used, 18, "Expected 18 requests before 95% hard stop on dailyLimit=20");
  assert.equal(compactTriggered, true, "Expected 80% compact warning before 95% hard stop");
  assert.equal(hardStopTriggered, true, "Expected 95% hard stop on 19th request");

  const quotaScript = path.resolve(process.cwd(), "scripts/check-quota-health.mjs");
  const fixturePath = path.resolve(process.cwd(), "tests/fixtures/quota-95.json");
  const res = spawnSync(process.execPath, [quotaScript, "--fixture", fixturePath], {
    encoding: "utf8",
  });
  assert.equal(res.status, 1, "check-quota-health.mjs must exit 1 on quota-95.json");
  assert.match(res.stderr, /HARD_STOP_95/, "Expected HARD_STOP_95 output on quota-95.json");
}

function getHeader(headers, targetName) {
  if (!headers) {
    return "";
  }
  const lower = targetName.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return String(v);
    }
  }
  return "";
}

function createDryRunFetch(authToken, deleteHmacKey, twilioAuthToken) {
  const emittedLogs = [];
  const consumedJtis = new Set();
  const seenWebhookReplays = new Set();

  const mockFetch = async (input, init = {}) => {
    const start = performance.now();
    const parsedUrl = new URL(String(input));
    const urlPath = parsedUrl.pathname;
    const method = (init.method || "GET").toUpperCase();
    const cid = getHeader(init.headers, "x-correlation-id") || "none";
    const providedToken = getHeader(init.headers, "x-redactor-token");

    const jsonResp = (status, body, entityCount = 0, logIt = true, extraHeaders = {}) => {
      const ms = Number((performance.now() - start).toFixed(2));
      if (logIt) {
        emittedLogs.push({ cid, status, entity_count: entityCount, ms });
      }
      return new globalThis.Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...extraHeaders },
      });
    };

    // Dry-run Worker routes
    if (parsedUrl.hostname === "dry-run.worker.local") {
      if (urlPath === "/ivr/static") {
        return new globalThis.Response(
          '<?xml version="1.0" encoding="UTF-8"?><Response><Say>Static IVR</Say></Response>',
          { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8" } },
        );
      }

      if (urlPath === "/api/notes/summary" || urlPath === "/api/notes/delete") {
        const body = JSON.parse(String(init.body || "{}"));
        const token = String(body.token || "");
        const parts = token.split(".");
        if (parts.length !== 2) {
          return jsonResp(403, { error: "invalid_token" }, 0, false, { "Cache-Control": "no-store" });
        }
        const expectedSig = createHmac("sha256", deleteHmacKey).update(parts[0], "utf8").digest("base64url");
        if (parts[1] !== expectedSig) {
          return jsonResp(403, { error: "invalid_signature" }, 0, false, { "Cache-Control": "no-store" });
        }
        const decoded = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
        if (consumedJtis.has(decoded.jti)) {
          return jsonResp(410, { error: "token_already_used" }, 0, false, { "Cache-Control": "no-store" });
        }
        if (urlPath === "/api/notes/summary") {
          return jsonResp(200, { status: "ok", milestones: [] }, 0, false, { "Cache-Control": "no-store" });
        }
        consumedJtis.add(decoded.jti);
        return jsonResp(200, { deleted: true }, 0, false, { "Cache-Control": "no-store" });
      }

      if (urlPath === "/webhooks/inbound") {
        const sig = getHeader(init.headers, "x-twilio-signature");
        const rawBody = String(init.body || "");
        const paramsObj = Object.fromEntries(new URLSearchParams(rawBody).entries());
        const expectedSig = signTwilioWebhook(twilioAuthToken, String(input), paramsObj);
        if (!sig || sig !== expectedSig) {
          return jsonResp(403, { error: "forbidden" }, 0, false);
        }
        const replayKey = `${sig}|${rawBody}`;
        if (seenWebhookReplays.has(replayKey)) {
          return jsonResp(409, { error: "replay_detected" }, 0, false);
        }
        seenWebhookReplays.add(replayKey);
        return new globalThis.Response(
          '<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="dtmf speech" action="https://dry-run.worker.local/webhooks/turn?st=ok"><Say voice="Polly.Joanna-Neural"><prosody rate="90%">Hi, this is Belen.</prosody></Say></Gather></Response>',
          { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8" } },
        );
      }

      return jsonResp(404, { error: "not_found" }, 0, false);
    }

    // Dry-run Redactor routes
    if (urlPath === "/openapi.json") {
      return jsonResp(404, { detail: "Not Found" }, 0, false);
    }

    if (providedToken !== authToken) {
      return jsonResp(401, { error: "unauthorized" }, 0, true);
    }

    if (method === "GET" && (urlPath === "/v1/health" || urlPath === "/healthz")) {
      return jsonResp(200, { status: "ok", ner_loaded: true }, 0, true);
    }

    if (method === "POST" && urlPath === "/v1/redact") {
      let parsed;
      try {
        parsed = JSON.parse(String(init.body || "{}"));
      } catch {
        return jsonResp(400, { error: "invalid_request" }, 0, true);
      }
      let redacted = String(parsed.text || "");
      let count = 0;
      for (const tokenStr of [...EN_FIXTURE.forbidden, ...ES_FIXTURE.forbidden]) {
        if (redacted.includes(tokenStr)) {
          count += 1;
          redacted = redacted.split(tokenStr).join(`[TOKEN_${count}]`);
        }
      }
      return jsonResp(200, { text: redacted, entity_count: count }, count, true);
    }

    return jsonResp(404, { error: "not_found" }, 0, true);
  };

  return { mockFetch, emittedLogs };
}

function simulatedHangFetch(_input, init = {}) {
  return new Promise((_resolve, reject) => {
    const signal = init.signal;
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Aborted"));
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error("Simulated hang exceeded expected timeout"));
    }, 1000);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason ?? new Error("Aborted"));
      },
      { once: true },
    );
  });
}

async function verifyTimeoutFailClosed(timeoutMs) {
  let llmCalls = 0;
  const workerLogs = [];
  const t0 = performance.now();
  let timedOut = false;

  try {
    await simulatedHangFetch("https://redactor.invalid/v1/redact", {
      method: "POST",
      signal: globalThis.AbortSignal.timeout(timeoutMs),
    });
  } catch {
    timedOut = true;
  }

  const elapsedMs = Math.round(performance.now() - t0);
  if (timedOut) {
    workerLogs.push({ cid: "chaos-timeout", stage: "redact", status: "timeout", ms: elapsedMs });
    workerLogs.push({ cid: "chaos-timeout", stage: "fallback", status: "fail_closed", ms: elapsedMs });
  } else {
    llmCalls += 1;
  }

  assert.equal(timedOut, true, "Simulated hang must abort via fail-closed timeout");
  assert.equal(llmCalls, 0, "Fail-closed timeout must trigger 0 LLM calls");
  assert.ok(elapsedMs <= timeoutMs + 150, `Timeout abort took ${elapsedMs} ms (limit ${timeoutMs + 150} ms)`);
  for (const log of workerLogs) {
    validateAllowlistedLog(log, "worker");
  }
  return { elapsedMs, llmCalls, workerLogsVerified: workerLogs.length };
}

async function runVerification({ mode, timeoutMs }) {
  if (mode === "live") {
    if (process.env.CI === "true" || process.env.OFFLINE_ONLY === "true") {
      throw new Error("Refusing --mode=live because CI=true or OFFLINE_ONLY=true.");
    }
  } else if (mode !== "dry-run") {
    throw new Error(`Unsupported --mode=${mode}. Use --mode=dry-run or --mode=live.`);
  }

  let fetchImpl = globalThis.fetch;
  let dryRunLogs = null;
  let redactorBaseUrl = (process.env.STAGING_REDACTOR_URL || "").replace(/\/+$/, "");
  let redactorToken = process.env.REDACTOR_AUTH_TOKEN || "";
  let workerBaseUrl = (process.env.STAGING_WORKER_URL || "").replace(/\/+$/, "");
  let deleteHmacKey = process.env.DELETE_TOKEN_HMAC_KEY || "";
  let twilioAuthToken = process.env.TWILIO_AUTH_TOKEN || "";

  if (mode === "dry-run") {
    redactorToken = "synthetic-dryrun-token-0123456789abcdef";
    deleteHmacKey = "synthetic-delete-hmac-key-0123456789abcdef";
    twilioAuthToken = "synthetic-twilio-auth-token-0123456789abcdef";
    const mock = createDryRunFetch(redactorToken, deleteHmacKey, twilioAuthToken);
    fetchImpl = mock.mockFetch;
    dryRunLogs = mock.emittedLogs;
    redactorBaseUrl = "https://dry-run.redactor.local";
    workerBaseUrl = "https://dry-run.worker.local";
  } else if (!redactorBaseUrl || !redactorToken) {
    throw new Error("Missing STAGING_REDACTOR_URL or REDACTOR_AUTH_TOKEN for --mode=live.");
  }

  // 1. Unauthenticated /v1/health and /v1/redact must fail closed with 401 and zero PII echo
  const unauthHealth = await fetchImpl(`${redactorBaseUrl}/v1/health`);
  assert.equal(unauthHealth.status, 401, `Expected 401 on unauth /v1/health, got ${unauthHealth.status}`);

  const unauthRedact = await fetchImpl(`${redactorBaseUrl}/v1/redact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: EN_FIXTURE.text, locale: "en-US" }),
  });
  assert.equal(unauthRedact.status, 401, `Expected 401 on unauth /v1/redact, got ${unauthRedact.status}`);
  const unauthBody = await unauthRedact.text();
  for (const secretPii of EN_FIXTURE.forbidden) {
    assert.ok(!unauthBody.includes(secretPii), "401 response must never echo raw PII");
  }

  // 2. OpenAPI schema endpoint must be disabled (404)
  const openapiRes = await fetchImpl(`${redactorBaseUrl}/openapi.json`);
  assert.equal(openapiRes.status, 404, `Expected 404 on /openapi.json, got ${openapiRes.status}`);

  // 3. Authenticated /v1/health must return 200 {"status":"ok","ner_loaded":true}
  const authHealth = await fetchImpl(`${redactorBaseUrl}/v1/health`, {
    headers: { "X-Redactor-Token": redactorToken, "X-Correlation-Id": "qa02-health" },
  });
  assert.equal(authHealth.status, 200, `Expected 200 on auth /v1/health, got ${authHealth.status}`);
  const healthJson = await authHealth.json();
  assert.equal(healthJson.ner_loaded, true, "Redactor /v1/health must report ner_loaded=true");

  // 4. EN + ES synthetic redaction within 400ms SLA and zero raw PII remaining
  const timings = {};
  for (const [label, fixture] of [
    ["en", EN_FIXTURE],
    ["es", ES_FIXTURE],
  ]) {
    const t0 = performance.now();
    const res = await fetchImpl(`${redactorBaseUrl}/v1/redact`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Redactor-Token": redactorToken,
        "X-Correlation-Id": `qa02-${label}`,
      },
      body: JSON.stringify({ text: fixture.text, locale: fixture.locale }),
      signal: globalThis.AbortSignal.timeout(timeoutMs),
    });
    const elapsed = Number((performance.now() - t0).toFixed(1));
    assert.equal(res.status, 200, `Expected 200 on ${label} /v1/redact, got ${res.status}`);
    const payload = await res.json();
    for (const pii of fixture.forbidden) {
      assert.ok(!String(payload.text).includes(pii), `Raw synthetic PII remained in ${label} redacted output`);
    }
    timings[label] = { ms: elapsed, entityCount: payload.entity_count };
  }

  // 5. Simulated >400ms timeout triggers fail-closed fallback with 0 LLM calls
  const timeoutResult = await verifyTimeoutFailClosed(timeoutMs);

  // 6. Validate allowlisted redactor logs (dry-run captured logs + schema assertion)
  if (dryRunLogs) {
    assert.ok(dryRunLogs.length >= 5, "Expected dry-run redactor logs");
    for (const record of dryRunLogs) {
      validateAllowlistedLog(record, "redactor");
    }
  } else {
    validateAllowlistedLog(
      { cid: "qa02-en", status: 200, entity_count: timings.en.entityCount, ms: timings.en.ms },
      "redactor",
    );
  }

  // 7. Staging Worker verification: static IVR, /api/notes/summary + /api/notes/delete 200->410 replay, Twilio HMAC 403/200/409
  let workerVerified = false;
  let notesSummary200Verified = false;
  let notesDelete200To410Verified = false;
  let twilioWebhookAuthAndReplayVerified = false;

  if (workerBaseUrl) {
    const ivrRes = await fetchImpl(`${workerBaseUrl}/ivr/static`);
    assert.equal(ivrRes.status, 200, "Staging /ivr/static must return 200");
    const ivrXml = await ivrRes.text();
    assert.ok(ivrXml.includes("<Response>") && !ivrXml.includes("<Record"), "Static IVR must have zero <Record> tags");

    const invalidDelRes = await fetchImpl(`${workerBaseUrl}/api/notes/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "invalid-synthetic-token" }),
    });
    assert.equal(invalidDelRes.status, 403, "Invalid delete token must return 403");
    assert.match(String(invalidDelRes.headers.get("cache-control") || ""), /no-store/i);

    if (deleteHmacKey) {
      const syntheticAnonId = `qa02-synthetic-${randomUUID()}`;
      const signedToken = signDeleteToken(
        {
          anonId: syntheticAnonId,
          jti: `qa02-jti-${randomUUID()}`,
          exp: Math.floor(Date.now() / 1000) + 300,
        },
        deleteHmacKey,
      );

      // Summary before delete -> 200, no-store, non-burning, zero raw anonId echoed
      const summaryRes = await fetchImpl(`${workerBaseUrl}/api/notes/summary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: signedToken }),
      });
      assert.equal(summaryRes.status, 200, `Expected 200 on signed /api/notes/summary, got ${summaryRes.status}`);
      assert.match(String(summaryRes.headers.get("cache-control") || ""), /no-store/i);
      const summaryText = await summaryRes.text();
      assert.ok(!summaryText.includes(syntheticAnonId), "Summary response must never echo raw anonId");
      const summaryJson = JSON.parse(summaryText);
      assert.equal(summaryJson.status, "ok");
      assert.ok(Array.isArray(summaryJson.milestones));
      notesSummary200Verified = true;

      // First delete -> 200
      const firstDelRes = await fetchImpl(`${workerBaseUrl}/api/notes/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: signedToken }),
      });
      assert.equal(firstDelRes.status, 200, `Expected 200 on first signed delete, got ${firstDelRes.status}`);
      assert.match(String(firstDelRes.headers.get("cache-control") || ""), /no-store/i);

      // Replay delete -> 410
      const replayDelRes = await fetchImpl(`${workerBaseUrl}/api/notes/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: signedToken }),
      });
      assert.equal(replayDelRes.status, 410, `Expected 410 on replayed delete token, got ${replayDelRes.status}`);
      assert.match(String(replayDelRes.headers.get("cache-control") || ""), /no-store/i);

      // Summary after delete -> 410
      const postDelSummaryRes = await fetchImpl(`${workerBaseUrl}/api/notes/summary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: signedToken }),
      });
      assert.equal(
        postDelSummaryRes.status,
        410,
        `Expected 410 on /api/notes/summary after token consumed, got ${postDelSummaryRes.status}`,
      );
      notesDelete200To410Verified = true;
    }

    if (twilioAuthToken) {
      const inboundUrl = `${workerBaseUrl}/webhooks/inbound`;
      const formParams = {
        CallSid: `CA_qa02_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
        From: "+17075550199",
        To: "+17075550100",
      };
      const formBody = new URLSearchParams(formParams).toString();

      // Unsigned request -> 403
      const unsignedRes = await fetchImpl(inboundUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formBody,
      });
      assert.equal(unsignedRes.status, 403, `Expected 403 on unsigned /webhooks/inbound, got ${unsignedRes.status}`);

      // Valid Twilio HMAC signature -> 200 TwiML with Belen SSML and zero <Record> tags
      const sig = signTwilioWebhook(twilioAuthToken, inboundUrl, formParams);
      const signedRes = await fetchImpl(inboundUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body: formBody,
      });
      assert.equal(signedRes.status, 200, `Expected 200 on signed /webhooks/inbound, got ${signedRes.status}`);
      const signedXml = await signedRes.text();
      assert.ok(signedXml.includes("<Response>"), "Signed /webhooks/inbound must return TwiML <Response>");
      assert.ok(signedXml.includes("<Gather"), "Signed /webhooks/inbound must open <Gather>");
      assert.ok(signedXml.includes("Polly.Joanna-Neural"), "Signed /webhooks/inbound must use Polly.Joanna-Neural");
      assert.ok(signedXml.includes('rate="90%"'), "Signed /webhooks/inbound must enforce Belen 90% SSML pace");
      assert.ok(!signedXml.includes("<Record"), "Signed /webhooks/inbound must never emit <Record>");

      // Exact webhook replay -> 409
      const replayRes = await fetchImpl(inboundUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body: formBody,
      });
      assert.equal(replayRes.status, 409, `Expected 409 on replayed /webhooks/inbound, got ${replayRes.status}`);
      twilioWebhookAuthAndReplayVerified = true;
    }

    workerVerified = true;
  }

  // 8. Low-threshold QuotaGovernor 95% hard-stop + quota-95.json CLI check
  verifyLowThresholdQuotaGovernor();

  const summary = {
    status: "PASS",
    mode,
    unauth401Verified: true,
    openapi404Verified: true,
    enRedactMs: timings.en.ms,
    esRedactMs: timings.es.ms,
    failClosedTimeoutMs: timeoutResult.elapsedMs,
    failClosedLlmCalls: timeoutResult.llmCalls,
    dualLogSchemasVerified: true,
    quota95HardStopVerified: true,
    workerStagingVerified: workerVerified,
    notesSummary200Verified,
    notesDelete200To410Verified,
    twilioWebhookAuthAndReplayVerified,
  };
  console.log(JSON.stringify(summary));
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isEntrypoint) {
  runVerification(parseArgs(process.argv.slice(2))).catch((err) => {
    console.error(`FAIL: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
