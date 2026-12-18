// Deterministic offline MockLlmAdapter (S1-LEAD-02) for $0 CI and smoke tests.

import type { CallLocale, LlmAdapter } from "../../ports/index.js";
import type { QuotaGovernor } from "../../core/quota-governor.js";

export interface RecordedLlmCall {
  readonly redactedPrompt: string;
  readonly locale: CallLocale;
  readonly timeoutMs: number;
}

export class MockLlmAdapter implements LlmAdapter {
  readonly retention = "local" as const;
  readonly telemetryEnabled = false as const;
  readonly calls: RecordedLlmCall[] = [];

  private readonly quotaGovernor?: QuotaGovernor;

  constructor(options?: { readonly quotaGovernor?: QuotaGovernor }) {
    this.quotaGovernor = options?.quotaGovernor;
  }

  async generate(redactedPrompt: string, locale: CallLocale, timeoutMs: number): Promise<string> {
    this.quotaGovernor?.consume(1);
    this.calls.push({ redactedPrompt, locale, timeoutMs });

    if (locale === "es-US") {
      return "Gracias por compartir su pregunta. Como paso general, revise la fecha en su aviso judicial y prepare una lista de preguntas para su oficina local de asistencia legal.";
    }
    return "Thank you for sharing that. As a general next step, check the date on your court notice and write down your questions for your local legal aid office.";
  }
}
