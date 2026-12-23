// BeaconStep Deterministic Voice Turn Handler (ADR-001 Section 3, Rulings 5 & 10, S1-VOICE-02)
// Enforces: idempotency -> consent/Press 9 -> delete-data -> 2-retry loop -> UPL/injection gate
// -> fail-closed 400ms redaction & breaker -> 2500ms LLM on redacted text only.
// Zero vendor SDK imports and zero PII in TurnLog.

import type {
  CallLocale,
  LlmAdapter,
  MilestoneStore,
  RedactionGate,
  TurnLog,
} from "../ports/index.js";
import { validateLlmOutput } from "../security/injection-guard.js";
import { matchesDeleteDataTrigger } from "../voice/persona.js";
import { scripts } from "../voice/scripts.js";

export type TurnAction = "speak" | "upl_pivot" | "handoff" | "sms_guide" | "delete_data" | "repeat";

export interface TurnInput {
  readonly cid: string;
  readonly idemKey: string;
  readonly consented: boolean;
  readonly locale: CallLocale;
  readonly text: string;
  readonly dtmfDigit?: string;
  readonly retryCount?: number;
  readonly isReturnCaller?: boolean;
  readonly lastReply?: string;
}

export interface TurnOutput {
  readonly action: TurnAction;
  readonly reply: string;
  readonly retryCount: number;
  readonly sendSmsGuide?: boolean;
  readonly handoffScript?: string;
}

export interface TurnHandlerDeps {
  readonly store: MilestoneStore;
  readonly redactor: RedactionGate;
  readonly llm: LlmAdapter;
  readonly isLegalAdviceRequest: (text: string) => boolean;
  readonly isInjection?: (text: string) => boolean;
  readonly breakerOpen: () => boolean;
  readonly recordFailure: () => void;
  readonly recordSuccess?: () => void;
  readonly log: (entry: TurnLog) => void;
  readonly scriptC?: (locale: CallLocale) => string;
  readonly scriptD?: (locale: CallLocale) => string;
  readonly scriptE?: (locale: CallLocale) => string;
  readonly safeFallback?: (locale: CallLocale) => string;
  readonly deleteDataGuidance?: (locale: CallLocale) => string;
  readonly compiledPrompt?: string;
  readonly redactionTimeoutMs?: number;
  readonly llmTimeoutMs?: number;
  readonly idemTtlSec?: number;
  readonly now?: () => number;
}

export interface TurnHandler {
  handleTurn(input: TurnInput): Promise<TurnOutput>;
}

const DEFAULT_REDACTION_TIMEOUT_MS = 400;
const DEFAULT_LLM_TIMEOUT_MS = 2500;
const DEFAULT_IDEM_TTL_SEC = 3600;
const MAX_NO_INPUT_RETRIES = 2;

function localizedRetryPrompt(locale: CallLocale): string {
  if (locale === "es-US") {
    return "No pude escucharle con claridad. Tómese su tiempo y puede repetirlo, presionar 0 para apoyo humano o presionar 9 para nuestra guía escrita.";
  }
  return "I did not catch that clearly. Take your time and feel free to say it again, press 0 for human support, or press 9 for our written guide.";
}

function localizedLanguagePrompt(locale: CallLocale): string {
  if (locale === "es-US") {
    return "Continuamos en español. ¿Con qué le sería más útil empezar hoy?";
  }
  return "Continuing in English. What would be most helpful to look at today?";
}

export function createTurnHandler(deps: TurnHandlerDeps): TurnHandler {
  const getScriptD = deps.scriptD ?? scripts.scriptD;
  const getScriptE = deps.scriptE ?? scripts.scriptE;
  const getSafeFallback = deps.safeFallback ?? scripts.safeFallback;
  const getDeleteGuidance = deps.deleteDataGuidance ?? scripts.deleteDataGuidance;
  const redactionTimeoutMs = deps.redactionTimeoutMs ?? DEFAULT_REDACTION_TIMEOUT_MS;
  const llmTimeoutMs = deps.llmTimeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
  const idemTtlSec = deps.idemTtlSec ?? DEFAULT_IDEM_TTL_SEC;
  const now = deps.now ?? Date.now;

  async function handleTurn(input: TurnInput): Promise<TurnOutput> {
    const startedAt = now();
    const elapsedMs = (): number => Math.max(0, Math.round(now() - startedAt));
    const currentRetry = input.retryCount ?? 0;

    // Step 1: Idempotency check (duplicate delivery triggers zero SMS and zero LLM side effects)
    const existing = await deps.store.getIdemResult(input.idemKey);
    if (existing !== null) {
      return {
        action: "speak",
        reply: "",
        retryCount: currentRetry,
        sendSmsGuide: false,
      };
    }

    // Step 2: Upfront consent gate & Press 9 written-guide opt-out (Ruling S2-3: return Script E)
    if (!input.consented || input.dtmfDigit === "9") {
      await deps.store.saveIdemResult(input.idemKey, 200, idemTtlSec);
      deps.log({
        cid: input.cid,
        stage: "consent",
        status: "opt_out",
        ms: elapsedMs(),
      });
      const optOutScript = getScriptE(input.locale);
      return {
        action: "sms_guide",
        reply: optOutScript,
        handoffScript: optOutScript,
        retryCount: 0,
        sendSmsGuide: true,
      };
    }

    // Step 3: Spoken data-deletion request bypasses LLM completely
    if (matchesDeleteDataTrigger(input.text)) {
      deps.log({
        cid: input.cid,
        stage: "consent",
        status: "ok",
        ms: elapsedMs(),
      });
      return {
        action: "delete_data",
        reply: getDeleteGuidance(input.locale),
        retryCount: 0,
        sendSmsGuide: false,
      };
    }

    // Step 4: DTMF mirrors and bounded 2-retry loop for no-input / no-match (Ruling 5)
    if (input.dtmfDigit === "0") {
      deps.log({
        cid: input.cid,
        stage: "consent",
        status: "handoff",
        ms: elapsedMs(),
      });
      return {
        action: "handoff",
        reply: getScriptE(input.locale),
        retryCount: 0,
        sendSmsGuide: false,
      };
    }

    if (input.dtmfDigit === "8") {
      const repeated =
        typeof input.lastReply === "string" && input.lastReply.trim().length > 0
          ? input.lastReply.trim()
          : localizedRetryPrompt(input.locale);
      return {
        action: "repeat",
        reply: repeated,
        retryCount: currentRetry,
        sendSmsGuide: false,
      };
    }

    if (input.text.trim().length === 0) {
      if (input.dtmfDigit === "1" || input.dtmfDigit === "2") {
        const targetLocale: CallLocale = input.dtmfDigit === "2" ? "es-US" : "en-US";
        return {
          action: "speak",
          reply: localizedLanguagePrompt(targetLocale),
          retryCount: 0,
          sendSmsGuide: false,
        };
      }

      const nextRetry = currentRetry + 1;
      if (nextRetry <= MAX_NO_INPUT_RETRIES) {
        return {
          action: "repeat",
          reply: localizedRetryPrompt(input.locale),
          retryCount: nextRetry,
          sendSmsGuide: false,
        };
      }

      deps.log({
        cid: input.cid,
        stage: "consent",
        status: "handoff",
        ms: elapsedMs(),
      });
      return {
        action: "handoff",
        reply: getScriptE(input.locale),
        retryCount: nextRetry,
        sendSmsGuide: false,
      };
    }

    // Step 5: Prompt-injection and UPL legal-advice gate before redaction or LLM
    const injectionBlocked = deps.isInjection ? deps.isInjection(input.text) : false;
    const uplBlocked = deps.isLegalAdviceRequest(input.text);
    if (injectionBlocked || uplBlocked) {
      deps.log({
        cid: input.cid,
        stage: "upl_gate",
        status: "handoff",
        ms: elapsedMs(),
      });
      return {
        action: "upl_pivot",
        reply: getScriptD(input.locale),
        retryCount: 0,
        sendSmsGuide: false,
      };
    }

    // Step 6: Fail-closed RedactionGate (400 ms) + circuit breaker check
    if (deps.breakerOpen()) {
      deps.log({
        cid: input.cid,
        stage: "redaction",
        status: "fail_closed",
        ms: elapsedMs(),
      });
      return {
        action: "handoff",
        reply: getSafeFallback(input.locale),
        retryCount: 0,
        sendSmsGuide: false,
      };
    }

    let cleanText: string | null = null;
    try {
      const clean = await deps.redactor.redact(input.text, redactionTimeoutMs, input.locale);
      if (clean.ok && !deps.breakerOpen()) {
        cleanText = clean.text;
      }
    } catch {
      cleanText = null;
    }

    if (cleanText === null) {
      deps.log({
        cid: input.cid,
        stage: "redaction",
        status: "fail_closed",
        ms: elapsedMs(),
      });
      return {
        action: "handoff",
        reply: getSafeFallback(input.locale),
        retryCount: 0,
        sendSmsGuide: false,
      };
    }

    // Step 7: LLM call (2500 ms) with redacted text ONLY + deterministic post-LLM output guard
    try {
      const reply = await deps.llm.generate(cleanText, input.locale, llmTimeoutMs);
      const outputCheck = validateLlmOutput(reply, deps.compiledPrompt);
      if (!outputCheck.safe) {
        deps.log({
          cid: input.cid,
          stage: outputCheck.violation === "upl_advice" ? "upl_gate" : "llm",
          status: outputCheck.violation === "upl_advice" ? "handoff" : "fail_closed",
          ms: elapsedMs(),
        });
        return {
          action: outputCheck.violation === "upl_advice" ? "upl_pivot" : "handoff",
          reply:
            outputCheck.violation === "upl_advice"
              ? getScriptD(input.locale)
              : getSafeFallback(input.locale),
          retryCount: 0,
          sendSmsGuide: false,
        };
      }
      deps.recordSuccess?.();
      await deps.store.saveIdemResult(input.idemKey, 200, idemTtlSec);
      deps.log({
        cid: input.cid,
        stage: "llm",
        status: "ok",
        ms: elapsedMs(),
      });
      return {
        action: "speak",
        reply,
        retryCount: 0,
        sendSmsGuide: false,
      };
    } catch {
      deps.recordFailure();
      deps.log({
        cid: input.cid,
        stage: "llm",
        status: "timeout",
        ms: elapsedMs(),
      });
      return {
        action: "handoff",
        reply: getSafeFallback(input.locale),
        retryCount: 0,
        sendSmsGuide: false,
      };
    }
  }

  return { handleTurn };
}
