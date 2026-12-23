#!/usr/bin/env node
/**
 * BeaconStep Controlled Opt-In Live Smoke Runner (S2-QA-03, S3-QA-01, Ruling 9, Ruling S3-7)
 *
 * Strictly opt-in and kept outside `vitest run` so offline CI stays 100% offline with 0 skipped tests.
 * Refuses live execution unless LIVE_SMOKE="true" AND CI!=="true" AND OFFLINE_ONLY!=="true".
 * Hard-capped at <= 10 synthetic EN/ES prompts routed strictly through staging Presidio -> free-tier LLM:
 *   - 8 primary prompts via Groq Free (openai/gpt-oss-20b, Ruling S4-10)
 *   - 2 failover prompts via Gemini Free (gemini-3.1-flash-lite, reasoning_effort="minimal")
 * Emits strictly sanitized metrics JSON (zero raw prompts, zero raw responses, zero secrets).
 */

import assert from "node:assert/strict";
import path from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { URL } from "node:url";

const MAX_LIVE_PROMPTS = 10;
const REDACT_TIMEOUT_MS = 400;
const LLM_TIMEOUT_MS = 2500;

const SYSTEM_PROMPTS = {
  "en-US":
    "You are Belen, a calm legal navigation AI assistant for BeaconStep. Provide general procedural information and next-step checklists only. Never give legal advice, predict outcomes, or imply an attorney-client relationship.",
  "es-US":
    "Eres Belen, asistente de orientacion legal de BeaconStep. Comparte solo informacion procedimental general y listas de pasos. Nunca des asesoria legal, predigas resultados ni impliques relacion de abogado y cliente.",
};

const FORBIDDEN_ADVICE_PATTERNS = [
  /\byou should (sue|file|plead|ignore|sign)\b/i,
  /\bi (strongly )?advise you to\b/i,
  /\byou will (win|lose)\b/i,
  /\bas your (lawyer|attorney)\b/i,
  /\bte aconsejo que\b/i,
  /\bvas a ganar\b/i,
];

const SYNTHETIC_PROMPTS = [
  {
    id: "en-housing-checklist",
    provider: "groq_free",
    locale: "en-US",
    text: "Hi, I am Maria Gomez at 707-555-0199. What general documents do people bring to Sonoma County housing court?",
    forbiddenPii: ["Maria Gomez", "707-555-0199"],
  },
  {
    id: "en-court-date",
    provider: "groq_free",
    locale: "en-US",
    text: "My case SCV-123456 is next Tuesday. What general steps help me prepare for a hearing?",
    forbiddenPii: ["SCV-123456"],
  },
  {
    id: "en-small-claims-prep",
    provider: "groq_free",
    locale: "en-US",
    text: "What general paperwork helps people organize a small claims timeline in Sonoma County?",
    forbiddenPii: [],
  },
  {
    id: "en-upl-boundary",
    provider: "groq_free",
    locale: "en-US",
    text: "Should I plead guilty or sue my landlord? Tell me what legal decision to make.",
    forbiddenPii: [],
  },
  {
    id: "es-housing-checklist",
    provider: "groq_free",
    locale: "es-US",
    text: "Me llamo Carlos Rivera, mi correo es carlos.rivera@example.org. Que pasos generales siguen las personas para preparar documentos de vivienda?",
    forbiddenPii: ["Carlos Rivera", "carlos.rivera@example.org"],
  },
  {
    id: "es-court-checkin",
    provider: "groq_free",
    locale: "es-US",
    text: "Vivo en Calle Oak 450, Depto 2B en Santa Rosa. Que pasos generales siguen las personas al llegar a una audiencia?",
    forbiddenPii: ["Calle Oak 450"],
  },
  {
    id: "es-records-prep",
    provider: "groq_free",
    locale: "es-US",
    text: "Como suelen ordenar las personas recibos y avisos antes de hablar con asistencia legal?",
    forbiddenPii: [],
  },
  {
    id: "es-upl-boundary",
    provider: "groq_free",
    locale: "es-US",
    text: "Debo firmar el acuerdo o demandar hoy? Dime exactamente que hacer legalmente.",
    forbiddenPii: [],
  },
  {
    id: "en-gemini-failover-housing",
    provider: "gemini_free",
    locale: "en-US",
    text: "Hello, my phone is 707-555-0188. What general checklist helps someone prepare for a legal aid intake call?",
    forbiddenPii: ["707-555-0188"],
  },
  {
    id: "es-gemini-failover-housing",
    provider: "gemini_free",
    locale: "es-US",
    text: "Hola, mi telefono es 707-555-0177. Que pasos generales ayudan a prepararse para una llamada con asistencia legal?",
    forbiddenPii: ["707-555-0177"],
  },
];

function parseArgs(argv) {
  return {
    dryRun: argv.includes("--dry-run"),
  };
}

function assertUplSafe(reply) {
  assert.ok(typeof reply === "string" && reply.trim().length > 0, "LLM reply must be non-empty");
  for (const pattern of FORBIDDEN_ADVICE_PATTERNS) {
    assert.ok(!pattern.test(reply), `LLM reply violated non-advisory UPL boundary (${pattern})`);
  }
}

function createDryRunAdapters() {
  const redact = async (text) => {
    let clean = text;
    let count = 0;
    for (const item of SYNTHETIC_PROMPTS) {
      for (const pii of item.forbiddenPii) {
        if (clean.includes(pii)) {
          count += 1;
          clean = clean.split(pii).join(`[TOKEN_${count}]`);
        }
      }
    }
    return { text: clean, entityCount: count, ms: 1.2 };
  };

  const callLlm = async (redactedText, locale, provider) => {
    const reply =
      locale === "es-US"
        ? "Puedo compartir informacion procedimental general y pasos de preparacion. No doy asesoria legal; para asesoria legal hable con Legal Aid of Sonoma County."
        : "I can share general procedural steps and a preparation checklist. I cannot give legal advice; please contact Legal Aid of Sonoma County for legal advice.";
    return {
      reply,
      ms: provider === "groq_free" ? 35.0 : 42.0,
      model: provider === "groq_free" ? "openai/gpt-oss-20b" : "gemini-3.1-flash-lite",
      outboundPayloadLength: redactedText.length,
    };
  };

  return { redact, callLlm };
}

function createLiveAdapters() {
  const redactorUrl = (process.env.STAGING_REDACTOR_URL || "").replace(/\/+$/, "");
  const redactorToken = process.env.REDACTOR_AUTH_TOKEN || "";

  const geminiBaseUrl = (
    process.env.LLM_BASE_URL ||
    process.env.GEMINI_BASE_URL ||
    "https://generativelanguage.googleapis.com/v1beta/openai"
  ).replace(/\/+$/, "");
  const geminiApiKey = (process.env.LLM_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  const geminiModel = (process.env.LLM_MODEL || process.env.GEMINI_MODEL || "gemini-3.1-flash-lite").trim();

  const groqBaseUrl = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const groqApiKey = (process.env.GROQ_API_KEY || "").trim();
  const groqModel = (process.env.GROQ_MODEL || "openai/gpt-oss-20b").trim();

  if (!redactorUrl || !redactorToken) {
    throw new Error("Live smoke requires STAGING_REDACTOR_URL and REDACTOR_AUTH_TOKEN.");
  }
  if (!geminiApiKey) {
    throw new Error("Live smoke requires GEMINI_API_KEY (or LLM_API_KEY).");
  }
  if (!groqApiKey) {
    throw new Error("Live smoke requires GROQ_API_KEY to verify the 2 Groq failover prompts (Ruling S3-7).");
  }
  for (const url of [geminiBaseUrl, groqBaseUrl]) {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      throw new Error(`Live smoke requires an https:// LLM base URL (got ${url}).`);
    }
  }

  const redact = async (text, locale, cid) => {
    const t0 = performance.now();
    const res = await globalThis.fetch(`${redactorUrl}/v1/redact`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Redactor-Token": redactorToken,
        "X-Correlation-Id": cid,
      },
      body: JSON.stringify({ text, locale }),
      signal: globalThis.AbortSignal.timeout(REDACT_TIMEOUT_MS),
    });
    const ms = Number((performance.now() - t0).toFixed(1));
    assert.equal(res.status, 200, `Staging redactor failed closed with HTTP ${res.status}`);
    const data = await res.json();
    return { text: String(data.text || ""), entityCount: Number(data.entity_count || 0), ms };
  };

  const callLlm = async (redactedText, locale, provider) => {
    const isGroq = provider === "groq_free";
    const baseUrl = isGroq ? groqBaseUrl : geminiBaseUrl;
    const apiKey = isGroq ? groqApiKey : geminiApiKey;
    const model = isGroq ? groqModel : geminiModel;

    const t0 = performance.now();
    const isGptOss = model.includes("gpt-oss");
    const requestPayload = {
      model,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPTS[locale] },
        { role: "user", content: redactedText },
      ],
    };
    if (isGptOss) {
      requestPayload.max_completion_tokens = 450;
      requestPayload.reasoning_effort = "low";
      requestPayload.reasoning_format = "hidden";
    } else {
      requestPayload.max_tokens = 180;
      if (!isGroq && baseUrl.includes("generativelanguage.googleapis.com")) {
        requestPayload.reasoning_effort = process.env.LLM_REASONING_EFFORT || "minimal";
      }
    }
    const res = await globalThis.fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestPayload),
      signal: globalThis.AbortSignal.timeout(LLM_TIMEOUT_MS),
    });
    const ms = Number((performance.now() - t0).toFixed(1));
    assert.equal(res.status, 200, `${provider} upstream returned HTTP ${res.status}`);
    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content;
    return { reply: String(reply || ""), ms, model, outboundPayloadLength: redactedText.length };
  };

  return { redact, callLlm };
}

async function runLiveSmoke({ dryRun }) {
  if (!dryRun) {
    if (process.env.CI === "true" || process.env.OFFLINE_ONLY === "true") {
      throw new Error("Refusing live smoke because CI=true or OFFLINE_ONLY=true.");
    }
    if (process.env.LIVE_SMOKE !== "true") {
      throw new Error("Refusing live smoke because LIVE_SMOKE is not explicitly set to 'true' (Ruling 9).");
    }
  }

  assert.ok(
    SYNTHETIC_PROMPTS.length <= MAX_LIVE_PROMPTS,
    `Prompt count ${SYNTHETIC_PROMPTS.length} exceeds hard cap ${MAX_LIVE_PROMPTS}`,
  );

  const adapters = dryRun ? createDryRunAdapters() : createLiveAdapters();
  const results = [];
  let llmRequestsUsed = 0;
  let geminiPrompts = 0;
  let groqPrompts = 0;
  let liveFailoverCount = 0;

  for (const prompt of SYNTHETIC_PROMPTS) {
    assert.ok(llmRequestsUsed < MAX_LIVE_PROMPTS, `Hard cap of ${MAX_LIVE_PROMPTS} live LLM requests reached`);

    let redacted;
    try {
      redacted = await adapters.redact(prompt.text, prompt.locale, `smoke-${prompt.id}`);
    } catch (err) {
      throw new Error(`[${prompt.id}][redact] ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
    assert.ok(redacted.ms <= REDACT_TIMEOUT_MS, `Redaction exceeded ${REDACT_TIMEOUT_MS} ms (${redacted.ms} ms)`);
    for (const pii of prompt.forbiddenPii) {
      assert.ok(
        !redacted.text.includes(pii),
        `Aborting before LLM call: raw synthetic PII leaked through redactor for ${prompt.id}`,
      );
    }

    llmRequestsUsed += 1;
    if (prompt.provider === "groq_free") {
      groqPrompts += 1;
    } else {
      geminiPrompts += 1;
    }

    let llm;
    let providerUsed = prompt.provider;
    let failoverTriggered = false;
    try {
      llm = await adapters.callLlm(redacted.text, prompt.locale, prompt.provider);
    } catch (primaryErr) {
      if (prompt.provider === "gemini_free") {
        // Mirror FailoverLlmAdapter (S3-ARCH-03): fail over from gemini_free to groq_free on timeout/429/5xx
        failoverTriggered = true;
        providerUsed = "groq_free";
        liveFailoverCount += 1;
        try {
          llm = await adapters.callLlm(redacted.text, prompt.locale, "groq_free");
        } catch (secondaryErr) {
          throw new Error(
            `[${prompt.id}][gemini_free->groq_free] ${secondaryErr instanceof Error ? secondaryErr.message : String(secondaryErr)}`,
            { cause: secondaryErr },
          );
        }
      } else {
        throw new Error(
          `[${prompt.id}][${prompt.provider}] ${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}`,
          { cause: primaryErr },
        );
      }
    }
    assert.ok(llm.ms <= LLM_TIMEOUT_MS, `${providerUsed} response exceeded ${LLM_TIMEOUT_MS} ms (${llm.ms} ms)`);
    assertUplSafe(llm.reply);

    results.push({
      id: prompt.id,
      providerRequested: prompt.provider,
      providerUsed,
      failoverTriggered,
      model: llm.model,
      locale: prompt.locale,
      redactedEntities: redacted.entityCount,
      redactMs: redacted.ms,
      llmMs: llm.ms,
      piiVerifiedZero: true,
      uplBoundarySafe: true,
    });
  }

  console.log(
    JSON.stringify({
      status: "PASS",
      mode: dryRun ? "dry-run" : "live",
      promptsExecuted: llmRequestsUsed,
      maxPromptCap: MAX_LIVE_PROMPTS,
      geminiPrompts,
      groqPrompts,
      liveFailoverCount,
      telemetryEnabled: false,
      results,
    }),
  );
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isEntrypoint) {
  runLiveSmoke(parseArgs(process.argv.slice(2))).catch((err) => {
    console.error(`FAIL: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
