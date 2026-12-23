import { describe, expect, it, vi } from "vitest";
import {
  FailoverExhaustedError,
  FailoverLlmAdapter,
  createGeminiGroqFailoverAdapter,
} from "../../src/adapters/llm/failover-llm.js";
import { createQuotaGovernor } from "../../src/core/quota-governor.js";
import type { LlmAdapter, TurnLog } from "../../src/ports/index.js";
import { safeFallback } from "../../src/voice/scripts.js";

describe("FailoverLlmAdapter: Gemini -> Groq -> safeFallback (S3-ARCH-03)", () => {
  it("uses primary gemini_free on happy path and never calls secondary groq_free", async () => {
    const logs: TurnLog[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const target = String(url);
      if (target.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "Check your notice for room number." } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error("Secondary should not be called on primary success");
    });

    const adapter = createGeminiGroqFailoverAdapter({
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      geminiApiKey: "synthetic-gemini-key",
      geminiQuota: createQuotaGovernor({ service: "gemini_free", dailyLimit: 250 }),
      groqBaseUrl: "https://api.groq.com/openai/v1",
      groqApiKey: "synthetic-groq-key",
      groqQuota: createQuotaGovernor({ service: "groq_free", dailyLimit: 100 }),
      invokedPostRedactionGate: true,
      cid: "cid-ok-1",
      log: (entry) => logs.push(entry),
      fetchImpl: fetchMock,
    });

    expect(adapter.retention).toBe("redacted_non_zdr");
    expect(adapter.telemetryEnabled).toBe(false);

    const reply = await adapter.generate("What do I bring to traffic court?", "en-US", 2500);
    expect(reply).toBe("Check your notice for room number.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logs).toHaveLength(1);
    expect(Object.keys(logs[0] ?? {}).sort()).toEqual(["cid", "ms", "stage", "status"]);
    expect(logs[0]?.status).toBe("ok");
  });

  it("fails over to groq_free (openai/gpt-oss-20b) when primary hits QuotaExceededError or HTTP 429", async () => {
    const capturedModels: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const target = String(url);
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      capturedModels.push(String(body.model ?? ""));
      if (target.includes("generativelanguage.googleapis.com")) {
        return new Response("rate limited", { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Lleve su aviso de la corte y una identificación." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    // Case A: HTTP 429 on Gemini -> Groq succeeds
    const adapter429 = createGeminiGroqFailoverAdapter({
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      geminiApiKey: "synthetic-gemini-key",
      geminiQuota: createQuotaGovernor({ service: "gemini_free", dailyLimit: 250 }),
      groqBaseUrl: "https://api.groq.com/openai/v1",
      groqApiKey: "synthetic-groq-key",
      groqQuota: createQuotaGovernor({ service: "groq_free", dailyLimit: 100 }),
      invokedPostRedactionGate: true,
      fetchImpl: fetchMock,
    });

    const replyEs = await adapter429.generate("¿Qué debo llevar a la corte?", "es-US", 2500);
    expect(replyEs).toContain("aviso de la corte");
    expect(capturedModels).toEqual(["gemini-3.1-flash-lite", "openai/gpt-oss-20b"]);

    // Case B: QuotaExceededError at 95% on Gemini -> skips Gemini HTTP and uses Groq
    const exhaustedGemini = createQuotaGovernor({
      service: "gemini_free",
      dailyLimit: 20,
      initialUsed: 19,
    });
    const adapterQuota = createGeminiGroqFailoverAdapter({
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      geminiApiKey: "synthetic-gemini-key",
      geminiQuota: exhaustedGemini,
      groqBaseUrl: "https://api.groq.com/openai/v1",
      groqApiKey: "synthetic-groq-key",
      groqQuota: createQuotaGovernor({ service: "groq_free", dailyLimit: 100 }),
      invokedPostRedactionGate: true,
      fetchImpl: fetchMock,
    });

    const replyAfterQuota = await adapterQuota.generate("Where is clerk desk?", "en-US", 2500);
    expect(replyAfterQuota).toContain("aviso de la corte");
    expect(fetchMock).toHaveBeenCalledTimes(3); // 2 from Case A + 1 (Groq only) from Case B
  });

  it("bounds total timeout budget <= 2500ms and returns safeFallback or throws FailoverExhaustedError when both fail", async () => {
    const slowPrimary: LlmAdapter = {
      retention: "redacted_non_zdr",
      async generate(_prompt, _locale, timeoutMs) {
        expect(timeoutMs).toBeLessThanOrEqual(2500);
        throw new Error("primary_timeout");
      },
    };
    const failingSecondary: LlmAdapter = {
      retention: "redacted_non_zdr",
      async generate(_prompt, _locale, timeoutMs) {
        expect(timeoutMs).toBeLessThanOrEqual(2500);
        throw new Error("secondary_503");
      },
    };

    const throwingAdapter = new FailoverLlmAdapter({
      primary: slowPrimary,
      secondary: failingSecondary,
      invokedPostRedactionGate: true,
    });
    await expect(throwingAdapter.generate("Redacted prompt", "en-US", 5000)).rejects.toBeInstanceOf(
      FailoverExhaustedError,
    );

    const fallbackAdapter = new FailoverLlmAdapter({
      primary: slowPrimary,
      secondary: failingSecondary,
      invokedPostRedactionGate: true,
      fallbackOnExhaustion: true,
    });
    expect(await fallbackAdapter.generate("Redacted prompt", "es-US", 2500)).toBe(
      safeFallback("es-US"),
    );

    // Guard against unredacted usage or enabled telemetry
    expect(
      () =>
        new FailoverLlmAdapter({
          primary: slowPrimary,
          invokedPostRedactionGate: false,
        }),
    ).toThrow(/post-RedactionGate/);
    expect(
      () =>
        new FailoverLlmAdapter({
          primary: slowPrimary,
          invokedPostRedactionGate: true,
          telemetryEnabled: true,
        }),
    ).toThrow(/telemetryEnabled=false/);
  });

  it("never triggers Cloudflare Workers Illegal invocation when calling default globalThis.fetch", async () => {
    const originalFetch = globalThis.fetch;
    const strictWorkersFetch = function (
      this: unknown,
      _input: RequestInfo | URL,
      _init?: RequestInit,
    ): Promise<Response> {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Illegal invocation");
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: "Safe checklist from workers fetch." } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    } as typeof fetch;

    globalThis.fetch = strictWorkersFetch;
    try {
      const adapter = createGeminiGroqFailoverAdapter({
        geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        geminiApiKey: "synthetic-gemini-key",
        geminiQuota: createQuotaGovernor({ service: "gemini_free", dailyLimit: 250 }),
        groqBaseUrl: "https://api.groq.com/openai/v1",
        groqApiKey: "synthetic-groq-key",
        groqQuota: createQuotaGovernor({ service: "groq_free", dailyLimit: 100 }),
        invokedPostRedactionGate: true,
      });

      const reply = await adapter.generate("What documents help prepare for housing court?", "en-US", 2500);
      expect(reply).toBe("Safe checklist from workers fetch.");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("supports Groq-primary (groq_free -> gemini_free) failover with 0.48 budget ratio and Groq-only mode (S4-ARCH-03)", async () => {
    const calledUrls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const target = String(url);
      calledUrls.push(target);
      if (target.includes("api.groq.com") && calledUrls.length === 1) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "Groq primary checklist." } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (target.includes("api.groq.com")) {
        return new Response("rate limited", { status: 429 });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Gemini secondary fallback." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const groqPrimary = createGeminiGroqFailoverAdapter({
      primaryProvider: "groq_free",
      primaryBudgetRatio: 0.48,
      groqBaseUrl: "https://api.groq.com/openai/v1",
      groqApiKey: "synthetic-groq-key",
      groqQuota: createQuotaGovernor({ service: "groq_free", dailyLimit: 100 }),
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      geminiApiKey: "synthetic-gemini-key",
      geminiQuota: createQuotaGovernor({ service: "gemini_free", dailyLimit: 250 }),
      invokedPostRedactionGate: true,
      fetchImpl: fetchMock,
    });

    // Happy path hits Groq only
    expect(await groqPrimary.generate("What time does court open?", "en-US", 2500)).toBe(
      "Groq primary checklist.",
    );
    expect(calledUrls).toHaveLength(1);
    expect(calledUrls[0]).toContain("api.groq.com");

    // 429 on Groq fails over to Gemini
    expect(await groqPrimary.generate("Where do I check in?", "en-US", 2500)).toBe(
      "Gemini secondary fallback.",
    );
    expect(calledUrls[1]).toContain("api.groq.com");
    expect(calledUrls[2]).toContain("generativelanguage.googleapis.com");

    // Groq-only (no GEMINI_API_KEY) constructs cleanly
    const groqOnly = createGeminiGroqFailoverAdapter({
      primaryProvider: "groq_free",
      groqBaseUrl: "https://api.groq.com/openai/v1",
      groqApiKey: "synthetic-groq-key",
      groqQuota: createQuotaGovernor({ service: "groq_free", dailyLimit: 100 }),
      invokedPostRedactionGate: true,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: "Groq only reply." } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    });
    expect(await groqOnly.generate("Bring court paper?", "en-US", 2500)).toBe("Groq only reply.");
  });
});
