// S1-QA-03: Fail-closed fault injection, circuit breaker, QuotaGovernor, and cold-start pre-warm resilience.

import { describe, expect, it } from "vitest";
import { MockLlmAdapter } from "../../src/adapters/llm/mock-llm.js";
import { createHttpRedactionGate, MAX_REDACTION_SLA_MS } from "../../src/adapters/redaction/http-redaction-gate.js";
import { buildInboundTwiml, prewarmRedactor, TwilioAdapter } from "../../src/adapters/telephony/twilio-adapter.js";
import { createQuotaGovernor, QuotaExceededError, type QuotaAlertEvent } from "../../src/core/quota-governor.js";
import { createTurnHandler } from "../../src/core/turn-handler.js";
import { createPiiFreeLogger } from "../../src/observability/logger.js";
import type { CallLocale, LlmAdapter, MilestoneStore, TurnLog } from "../../src/ports/index.js";

const SAFE_FALLBACK_EN =
  "I am having a quick technical issue right now. Please reach Sonoma County Legal Aid at (707) 542-1290 or press 0 for human support.";
const SAFE_FALLBACK_ES =
  "Tengo un problema tecnico en este momento. Puede llamar a Asistencia Legal del Condado de Sonoma o presionar 0 para apoyo humano.";

function safeFallback(locale: CallLocale): string {
  return locale === "es-US" ? SAFE_FALLBACK_ES : SAFE_FALLBACK_EN;
}

function createMemoryStore(): MilestoneStore {
  const idem = new Map<string, number>();
  return {
    async upsertMilestone(): Promise<void> {
      return undefined;
    },
    async deleteCallerData(): Promise<void> {
      return undefined;
    },
    async getIdemResult(idemKey: string): Promise<{ status: number } | null> {
      const status = idem.get(idemKey);
      return status === undefined ? null : { status };
    },
    async saveIdemResult(idemKey: string, status: number): Promise<void> {
      idem.set(idemKey, status);
    },
  };
}

function createAbortAwareHangFetch(): typeof fetch {
  return (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(signal.reason ?? new DOMException("Timed out", "TimeoutError"));
        return;
      }
      signal?.addEventListener(
        "abort",
        () => {
          reject(signal.reason ?? new DOMException("Timed out", "TimeoutError"));
        },
        { once: true },
      );
    });
}

describe("S1-QA-03: Fail-closed redaction, breaker, LLM timeout, QuotaGovernor, and pre-warm resilience", () => {
  it.each([
    {
      name: "HTTP 401 unauthorized",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })) as typeof fetch,
    },
    {
      name: "HTTP 500 missing spaCy model (model_unavailable)",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: "model_unavailable" }), { status: 500 })) as typeof fetch,
    },
    {
      name: "HTTP 200 malformed JSON",
      fetchImpl: (async () => new Response("{malformed-json", { status: 200 })) as typeof fetch,
    },
    {
      name: "Presidio >400ms hang timeout",
      fetchImpl: createAbortAwareHangFetch(),
    },
  ])("fails closed within 500ms with 0 LLM calls on $name", async ({ fetchImpl }) => {
    const llm = new MockLlmAdapter();
    const logs: TurnLog[] = [];
    const redactor = createHttpRedactionGate({
      endpointUrl: "http://redactor.local",
      authToken: "qa-token",
      fetchImpl,
    });
    const handler = createTurnHandler({
      store: createMemoryStore(),
      redactor,
      llm,
      isLegalAdviceRequest: () => false,
      breakerOpen: () => redactor.isOpen(),
      recordFailure: () => undefined,
      log: createPiiFreeLogger((line) => logs.push(JSON.parse(line) as TurnLog)),
      safeFallback,
      redactionTimeoutMs: MAX_REDACTION_SLA_MS,
    });

    const t0 = performance.now();
    const out = await handler.handleTurn({
      cid: "cid-fault-1",
      idemKey: "idem-fault-1",
      consented: true,
      locale: "en-US",
      text: "My name is Jordan Mercer and my case is SCR-765432-1.",
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(500);
    expect(out.action).toBe("handoff");
    expect(out.reply).toBe(SAFE_FALLBACK_EN);
    expect(llm.calls).toHaveLength(0);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.stage).toBe("redaction");
    expect(logs[0]?.status).toBe("fail_closed");
  });

  it("short-circuits with 0 fetch and 0 LLM calls when circuit breaker is open", async () => {
    let fetchCalls = 0;
    const redactor = createHttpRedactionGate({
      endpointUrl: "http://redactor.local",
      authToken: "qa-token",
      failureThreshold: 2,
      cooldownMs: 30_000,
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(JSON.stringify({ error: "model_unavailable" }), { status: 500 });
      },
    });
    const llm = new MockLlmAdapter();
    const handler = createTurnHandler({
      store: createMemoryStore(),
      redactor,
      llm,
      isLegalAdviceRequest: () => false,
      breakerOpen: () => redactor.isOpen(),
      recordFailure: () => undefined,
      log: () => undefined,
      safeFallback,
    });

    await handler.handleTurn({ cid: "c1", idemKey: "k1", consented: true, locale: "en-US", text: "Hello" });
    await handler.handleTurn({ cid: "c2", idemKey: "k2", consented: true, locale: "en-US", text: "Hello" });
    expect(redactor.isOpen()).toBe(true);
    expect(fetchCalls).toBe(2);

    const out = await handler.handleTurn({
      cid: "c3",
      idemKey: "k3",
      consented: true,
      locale: "es-US",
      text: "Necesito informacion general sobre horarios.",
    });

    expect(fetchCalls).toBe(2);
    expect(llm.calls).toHaveLength(0);
    expect(out.action).toBe("handoff");
    expect(out.reply).toBe(SAFE_FALLBACK_ES);
  });

  it("records failure and returns calm safeFallback on LLM 2500ms timeout or error", async () => {
    const seenTimeouts: number[] = [];
    let failureCount = 0;
    const logs: TurnLog[] = [];
    const failingLlm: LlmAdapter = {
      retention: "local",
      async generate(_prompt: string, _locale: CallLocale, timeoutMs: number): Promise<string> {
        seenTimeouts.push(timeoutMs);
        throw new DOMException("LLM upstream timed out at 2500ms", "TimeoutError");
      },
    };
    const handler = createTurnHandler({
      store: createMemoryStore(),
      redactor: { async redact(raw: string) { return { ok: true, text: raw, entityCount: 0 }; } },
      llm: failingLlm,
      isLegalAdviceRequest: () => false,
      breakerOpen: () => false,
      recordFailure: () => { failureCount += 1; },
      log: createPiiFreeLogger((line) => logs.push(JSON.parse(line) as TurnLog)),
      safeFallback,
    });

    const out = await handler.handleTurn({
      cid: "cid-llm-timeout",
      idemKey: "idem-llm-timeout",
      consented: true,
      locale: "en-US",
      text: "Where is the Sonoma court self-help center located?",
    });

    expect(seenTimeouts).toEqual([2500]);
    expect(failureCount).toBe(1);
    expect(out.action).toBe("handoff");
    expect(out.reply).toBe(SAFE_FALLBACK_EN);
    expect(logs[0]?.stage).toBe("llm");
    expect(logs[0]?.status).toBe("timeout");
  });

  it("enforces QuotaGovernor 50% warning, 80% compact mode, and >=95% hard stop with 0 LLM calls past 95%", async () => {
    const alerts: QuotaAlertEvent[] = [];
    const governor = createQuotaGovernor({
      service: "gemini-free-tier",
      dailyLimit: 20,
      onAlert: (ev) => alerts.push(ev),
    });
    const llm = new MockLlmAdapter({ quotaGovernor: governor });
    let failureCount = 0;
    const handler = createTurnHandler({
      store: createMemoryStore(),
      redactor: { async redact(raw: string) { return { ok: true, text: raw, entityCount: 0 }; } },
      llm,
      isLegalAdviceRequest: () => false,
      breakerOpen: () => false,
      recordFailure: () => { failureCount += 1; },
      log: () => undefined,
      safeFallback,
    });

    for (let i = 1; i <= 18; i += 1) {
      const res = await handler.handleTurn({
        cid: `cid-q-${i}`,
        idemKey: `idem-q-${i}`,
        consented: true,
        locale: "en-US",
        text: "What are general self-help hours?",
      });
      expect(res.action).toBe("speak");
      if (i === 10) {
        expect(governor.getLevel()).toBe("warning_50");
        expect(governor.isCompactMode()).toBe(false);
      }
      if (i === 16) {
        expect(governor.getLevel()).toBe("compact_80");
        expect(governor.isCompactMode()).toBe(true);
      }
    }

    expect(llm.calls).toHaveLength(18);
    expect(alerts.map((a) => a.level)).toEqual(["warning_50", "compact_80"]);

    // 19th unit reaches 95% (19/20 = 95%) -> QuotaExceededError, 0 outbound LLM calls recorded!
    const hardStopTurn = await handler.handleTurn({
      cid: "cid-q-19",
      idemKey: "idem-q-19",
      consented: true,
      locale: "en-US",
      text: "What are general self-help hours?",
    });
    expect(hardStopTurn.action).toBe("handoff");
    expect(hardStopTurn.reply).toBe(SAFE_FALLBACK_EN);
    expect(llm.calls).toHaveLength(18);
    expect(failureCount).toBe(1);
    expect(alerts.map((a) => a.level)).toEqual(["warning_50", "compact_80", "hard_stop_95"]);

    // Direct call past 95% throws QuotaExceededError and records 0 additional outbound LLM calls.
    await expect(llm.generate("General hours?", "en-US", 2500)).rejects.toThrow(QuotaExceededError);
    expect(llm.calls).toHaveLength(18);
  });

  it("keeps GET /healthz pre-warm non-blocking and PII-free on failure, and fails closed on cold-start overrun (Ruling 11)", async () => {
    const capturedRequests: Array<{ url: string; method: string; body: unknown; headers: Record<string, string> }> = [];
    const pendingBackground: Promise<unknown>[] = [];
    const adapter = new TwilioAdapter({
      accountSid: "AC00000000000000000000000000000000",
      authToken: "qa-twilio-token",
      fromNumber: "+17075550100",
      fetchImpl: async (input, init) => {
        capturedRequests.push({
          url: String(input),
          method: init?.method ?? "GET",
          body: init?.body ?? null,
          headers: (init?.headers ?? {}) as Record<string, string>,
        });
        throw new Error("ECONNREFUSED cold-start container waking");
      },
    });

    const prewarmPromise = adapter.prewarmRedactor({
      healthzUrl: "http://redactor.local/healthz",
      authToken: "qa-token",
      timeoutMs: 250,
      waitUntil: (p) => pendingBackground.push(p),
    });

    // Script A/B greeting TwiML renders immediately without awaiting or throwing on pre-warm failure.
    const twiml = buildInboundTwiml({
      greeting: "Hello, I am Belen with BeaconStep. This call is not recorded.",
      locale: "en-US",
      actionUrl: "https://voice.beaconstep.test/turn",
    });
    expect(twiml).toContain('<Say voice="Polly.Joanna-Neural" language="en-US">');
    expect(twiml).not.toContain("<Record");
    expect(pendingBackground).toHaveLength(1);
    await expect(prewarmPromise).resolves.toBe(false);

    // Pre-warm ping strictly uses GET /healthz with zero body and zero caller PII.
    expect(capturedRequests).toHaveLength(1);
    expect(capturedRequests[0]?.method).toBe("GET");
    expect(capturedRequests[0]?.url).toBe("http://redactor.local/healthz");
    expect(capturedRequests[0]?.body).toBeNull();
    expect(JSON.stringify(capturedRequests[0])).not.toMatch(/555-01|Jordan|SCR-|900-00/);

    // Standalone prewarmRedactor also returns false cleanly on HTTP 503 model_unavailable.
    const ok503 = await prewarmRedactor({
      healthzUrl: "http://redactor.local/healthz",
      authToken: "qa-token",
      fetchImpl: async () => new Response(JSON.stringify({ error: "model_unavailable" }), { status: 503 }),
    });
    expect(ok503).toBe(false);

    // Subsequent cold-start overrun (>400ms hang) on /v1/redact fails closed without calling LLM.
    const llm = new MockLlmAdapter();
    const coldGate = createHttpRedactionGate({
      endpointUrl: "http://redactor.local",
      authToken: "qa-token",
      fetchImpl: createAbortAwareHangFetch(),
    });
    const handler = createTurnHandler({
      store: createMemoryStore(),
      redactor: coldGate,
      llm,
      isLegalAdviceRequest: () => false,
      breakerOpen: () => coldGate.isOpen(),
      recordFailure: () => undefined,
      log: () => undefined,
      safeFallback,
    });

    const t0 = performance.now();
    const out = await handler.handleTurn({
      cid: "cid-cold-overrun",
      idemKey: "idem-cold-overrun",
      consented: true,
      locale: "es-US",
      text: "Me llamo Sofia Ramirez y llamo desde 707-555-0142.",
    });
    expect(performance.now() - t0).toBeLessThan(500);
    expect(out.action).toBe("handoff");
    expect(out.reply).toBe(SAFE_FALLBACK_ES);
    expect(llm.calls).toHaveLength(0);
  });
});
