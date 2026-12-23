// Thin OpenAI-compatible LLM adapter (S1-LEAD-02, ADR-001).
// Zero vendor SDK imports (openai, @google/generative-ai, groq-sdk disallowed).
// Enforces redacted-only non-ZDR guard, QuotaGovernor hard stop, and 2500ms timeout.

import type { CallLocale, LlmAdapter, RetentionTier } from "../../ports/index.js";
import type { AnyQuotaGovernor } from "../../core/quota-governor.js";

export interface OpenAiCompatLlmOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly model: string;
  readonly retention: RetentionTier;
  readonly quotaGovernor: AnyQuotaGovernor;
  readonly invokedPostRedactionGate: boolean;
  readonly resolveSystemPrompt?: (locale: CallLocale) => string;
  readonly telemetryEnabled?: boolean;
  readonly fetchImpl?: typeof fetch;
}

function isAllowedLlmBaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:") {
      return true;
    }
    if (parsed.protocol === "http:") {
      const host = parsed.hostname.toLowerCase();
      return host === "localhost" || host === "127.0.0.1" || host.endsWith(".local");
    }
    return false;
  } catch {
    return false;
  }
}

const SYSTEM_PROMPTS: Record<CallLocale, string> = {
  "en-US":
    "You are Belen, a calm legal navigation AI assistant for BeaconStep. Provide general procedural information and next-step checklists only. Never give legal advice, predict outcomes, or imply an attorney-client relationship.",
  "es-US":
    "Eres Belen, asistente de orientacion legal de BeaconStep. Comparte solo informacion procedimental general y listas de pasos. Nunca des asesoria legal, predigas resultados ni impliques relacion de abogado y cliente.",
};

export class OpenAiCompatLlmAdapter implements LlmAdapter {
  readonly retention: RetentionTier;
  readonly telemetryEnabled = false as const;

  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly quotaGovernor: AnyQuotaGovernor;
  private readonly resolveSystemPrompt: (locale: CallLocale) => string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiCompatLlmOptions) {
    if (options.retention === "redacted_non_zdr" && !options.invokedPostRedactionGate) {
      throw new Error(
        "Non-ZDR LlmAdapter requires invocation strictly through createTurnHandler post-RedactionGate",
      );
    }
    if (options.retention === "zdr") {
      throw new Error("Enterprise ZDR endpoints are disabled in Phase 1 $0 pilot");
    }
    if (options.telemetryEnabled === true) {
      throw new Error("OpenAiCompatLlmAdapter requires telemetryEnabled=false");
    }
    if (!options.baseUrl || !options.apiKey || !options.model) {
      throw new Error("OpenAiCompatLlmAdapter requires baseUrl, apiKey, and model");
    }
    if (!isAllowedLlmBaseUrl(options.baseUrl)) {
      throw new Error("OpenAiCompatLlmAdapter requires an https:// baseUrl for non-local hosts");
    }

    this.retention = options.retention;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey.trim();
    this.model = options.model;
    this.quotaGovernor = options.quotaGovernor;
    this.resolveSystemPrompt =
      options.resolveSystemPrompt ?? ((locale: CallLocale) => SYSTEM_PROMPTS[locale]);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async generate(redactedPrompt: string, locale: CallLocale, timeoutMs: number): Promise<string> {
    const alertLevel = await this.quotaGovernor.consume(1);

    const boundedTimeout = Math.min(Math.max(1, timeoutMs), 2500);
    const maxTokens = alertLevel === "compact_80" || alertLevel === "hard_stop_95" ? 120 : 240;

    const isGeminiEndpoint = this.baseUrl.includes("generativelanguage.googleapis.com");
    const isGroqGptOss = this.model.includes("gpt-oss");
    const requestPayload: Record<string, unknown> = {
      model: this.model,
      temperature: 0.2,
      messages: [
        { role: "system", content: this.resolveSystemPrompt(locale) },
        { role: "user", content: redactedPrompt },
      ],
    };
    if (isGroqGptOss) {
      requestPayload.max_completion_tokens = Math.max(maxTokens, 450);
      requestPayload.reasoning_effort = "low";
      requestPayload.reasoning_format = "hidden";
    } else {
      requestPayload.max_tokens = maxTokens;
      if (isGeminiEndpoint) {
        requestPayload.reasoning_effort = "minimal";
      }
    }

    const fetchFn = this.fetchImpl;
    const response = await fetchFn(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestPayload),
      signal: AbortSignal.timeout(boundedTimeout),
    });

    if (!response.ok) {
      throw new Error(`LLM upstream failed with status ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      throw new Error("LLM returned empty content");
    }
    return content.trim();
  }
}
