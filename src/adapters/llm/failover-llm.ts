// Bounded Free-Tier Failover LLM Adapter (S3-ARCH-03, ADR-001 Addendum v3)
// Primary: gemini_free (gemini-3.1-flash-lite, reasoning_effort="minimal")
// Secondary: groq_free (openai/gpt-oss-20b, 10 RPM / 100 RPD)
// Fail-closed fallback within <= 2500 ms total turn budget; zero vendor SDK imports.

import type { AnyQuotaGovernor } from "../../core/quota-governor.js";
import type { CallLocale, LlmAdapter, RetentionTier, TurnLog } from "../../ports/index.js";
import { safeFallback } from "../../voice/scripts.js";
import { OpenAiCompatLlmAdapter } from "./openai-compat-llm.js";

const MAX_TOTAL_BUDGET_MS = 2500;
const MIN_SECONDARY_BUDGET_MS = 150;

export class FailoverExhaustedError extends Error {
  readonly attempts: number;

  constructor(attempts: number) {
    super(`All LLM failover providers exhausted after ${attempts} attempt(s)`);
    this.name = "FailoverExhaustedError";
    this.attempts = attempts;
  }
}

export interface FailoverLlmOptions {
  readonly primary: LlmAdapter;
  readonly secondary?: LlmAdapter;
  readonly invokedPostRedactionGate: boolean;
  readonly telemetryEnabled?: boolean;
  readonly primaryBudgetRatio?: number;
  readonly fallbackOnExhaustion?: boolean;
  readonly cid?: string;
  readonly log?: (entry: TurnLog) => void;
  readonly now?: () => number;
}

export class FailoverLlmAdapter implements LlmAdapter {
  readonly retention: RetentionTier = "redacted_non_zdr";
  readonly telemetryEnabled = false as const;

  private readonly primary: LlmAdapter;
  private readonly secondary?: LlmAdapter;
  private readonly primaryBudgetRatio: number;
  private readonly fallbackOnExhaustion: boolean;
  private readonly cid: string;
  private readonly log?: (entry: TurnLog) => void;
  private readonly now: () => number;

  constructor(options: FailoverLlmOptions) {
    if (!options.invokedPostRedactionGate) {
      throw new Error(
        "FailoverLlmAdapter requires invocation strictly through createTurnHandler post-RedactionGate",
      );
    }
    if (options.telemetryEnabled === true) {
      throw new Error("FailoverLlmAdapter requires telemetryEnabled=false");
    }
    if (options.primary.retention === "zdr" || options.secondary?.retention === "zdr") {
      throw new Error("Enterprise ZDR endpoints are disabled in Phase 1 $0 pilot");
    }
    this.primary = options.primary;
    this.secondary = options.secondary;
    this.primaryBudgetRatio = Math.min(Math.max(options.primaryBudgetRatio ?? 0.62, 0.3), 0.85);
    this.fallbackOnExhaustion = options.fallbackOnExhaustion ?? false;
    this.cid = options.cid ?? "failover";
    this.log = options.log;
    this.now = options.now ?? Date.now;
  }

  async generate(redactedPrompt: string, locale: CallLocale, timeoutMs: number): Promise<string> {
    const startedAt = this.now();
    const totalBudget = Math.min(Math.max(1, Math.floor(timeoutMs)), MAX_TOTAL_BUDGET_MS);
    const primaryTimeout = this.secondary
      ? Math.max(1, Math.floor(totalBudget * this.primaryBudgetRatio))
      : totalBudget;

    let attempts = 0;

    // 1. Primary provider (gemini_free)
    try {
      attempts += 1;
      const reply = await this.primary.generate(redactedPrompt, locale, primaryTimeout);
      this.log?.({
        cid: this.cid,
        stage: "llm",
        status: "ok",
        ms: Math.max(0, Math.round(this.now() - startedAt)),
      });
      return reply;
    } catch {
      this.log?.({
        cid: this.cid,
        stage: "llm",
        status: "timeout",
        ms: Math.max(0, Math.round(this.now() - startedAt)),
      });
    }

    // 2. Secondary provider (groq_free) within remaining turn budget
    if (this.secondary) {
      const elapsed = Math.max(0, this.now() - startedAt);
      const remaining = totalBudget - elapsed;
      if (remaining >= MIN_SECONDARY_BUDGET_MS) {
        try {
          attempts += 1;
          const reply = await this.secondary.generate(redactedPrompt, locale, remaining);
          this.log?.({
            cid: this.cid,
            stage: "llm",
            status: "ok",
            ms: Math.max(0, Math.round(this.now() - startedAt)),
          });
          return reply;
        } catch {
          this.log?.({
            cid: this.cid,
            stage: "llm",
            status: "fail_closed",
            ms: Math.max(0, Math.round(this.now() - startedAt)),
          });
        }
      } else {
        this.log?.({
          cid: this.cid,
          stage: "llm",
          status: "fail_closed",
          ms: Math.max(0, Math.round(this.now() - startedAt)),
        });
      }
    }

    // 3. Fail-closed fallback
    if (this.fallbackOnExhaustion) {
      return safeFallback(locale);
    }
    throw new FailoverExhaustedError(attempts);
  }
}

export type LlmProviderId = "groq_free" | "gemini_free";

export interface GeminiGroqFailoverConfig {
  readonly primaryProvider?: LlmProviderId;
  readonly primaryBudgetRatio?: number;
  readonly geminiBaseUrl?: string;
  readonly geminiApiKey?: string;
  readonly geminiModel?: string;
  readonly geminiQuota?: AnyQuotaGovernor;
  readonly groqBaseUrl?: string;
  readonly groqApiKey?: string;
  readonly groqModel?: string;
  readonly groqQuota?: AnyQuotaGovernor;
  readonly invokedPostRedactionGate: boolean;
  readonly resolveSystemPrompt?: (locale: CallLocale) => string;
  readonly fallbackOnExhaustion?: boolean;
  readonly cid?: string;
  readonly log?: (entry: TurnLog) => void;
  readonly fetchImpl?: typeof fetch;
}

export function createGeminiGroqFailoverAdapter(
  config: GeminiGroqFailoverConfig,
): FailoverLlmAdapter {
  const geminiAdapter =
    config.geminiBaseUrl && config.geminiApiKey && config.geminiQuota
      ? new OpenAiCompatLlmAdapter({
          baseUrl: config.geminiBaseUrl,
          apiKey: config.geminiApiKey,
          model: config.geminiModel ?? "gemini-3.1-flash-lite",
          retention: "redacted_non_zdr",
          quotaGovernor: config.geminiQuota,
          invokedPostRedactionGate: config.invokedPostRedactionGate,
          resolveSystemPrompt: config.resolveSystemPrompt,
          telemetryEnabled: false,
          fetchImpl: config.fetchImpl,
        })
      : undefined;

  const groqAdapter =
    config.groqBaseUrl && config.groqApiKey && config.groqQuota
      ? new OpenAiCompatLlmAdapter({
          baseUrl: config.groqBaseUrl,
          apiKey: config.groqApiKey,
          model: config.groqModel ?? "openai/gpt-oss-20b",
          retention: "redacted_non_zdr",
          quotaGovernor: config.groqQuota,
          invokedPostRedactionGate: config.invokedPostRedactionGate,
          resolveSystemPrompt: config.resolveSystemPrompt,
          telemetryEnabled: false,
          fetchImpl: config.fetchImpl,
        })
      : undefined;

  const preferGroq = config.primaryProvider === "groq_free";
  const primary = preferGroq ? (groqAdapter ?? geminiAdapter) : (geminiAdapter ?? groqAdapter);
  const secondary = preferGroq
    ? groqAdapter
      ? geminiAdapter
      : undefined
    : geminiAdapter
      ? groqAdapter
      : undefined;

  if (!primary) {
    throw new Error("createGeminiGroqFailoverAdapter requires at least one configured LLM provider");
  }

  const defaultRatio = preferGroq ? 0.48 : 0.62;

  return new FailoverLlmAdapter({
    primary,
    secondary,
    primaryBudgetRatio: config.primaryBudgetRatio ?? defaultRatio,
    invokedPostRedactionGate: config.invokedPostRedactionGate,
    telemetryEnabled: false,
    fallbackOnExhaustion: config.fallbackOnExhaustion,
    cid: config.cid,
    log: config.log,
  });
}
