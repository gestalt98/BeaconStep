import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
  type NodeSqliteDatabaseLike,
} from "../../src/adapters/store/d1-milestone-store.js";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (location: string) => NodeSqliteDatabaseLike & { exec(sql: string): void };
};
import {
  createNotesDeleteHandler,
  signDeleteCapabilityToken,
} from "../../src/routes/notes-delete.js";
import {
  QuotaExceededError,
  createQuotaGovernor,
  type QuotaAlertEvent,
} from "../../src/core/quota-governor.js";
import { OpenAiCompatLlmAdapter } from "../../src/adapters/llm/openai-compat-llm.js";
import { MockLlmAdapter } from "../../src/adapters/llm/mock-llm.js";
import { createHttpRedactionGate } from "../../src/adapters/redaction/http-redaction-gate.js";
import { LocalDidMockAdapter } from "../../src/adapters/telephony/mock-adapter.js";
import { createTurnHandler } from "../../src/core/turn-handler.js";
import { createPiiFreeLogger } from "../../src/observability/logger.js";
import {
  detectPromptInjection,
  isLegalAdviceRequest,
} from "../../src/security/injection-guard.js";
import { safeFallback, scriptD } from "../../src/voice/scripts.js";

function buildInMemoryStore(nowSec = () => 1_800_000_000) {
  const sqlite = new DatabaseSync(":memory:");
  const migrationSql = readFileSync(
    path.resolve("migrations/0001_milestones.sql"),
    "utf8",
  );
  sqlite.exec(migrationSql);
  const store = new D1MilestoneStore(createSqliteD1Adapter(sqlite), nowSec);
  return { sqlite, store };
}

describe("Wave 2 Storage & Delete Route (S1-ARCH-04)", () => {
  it("upserts milestones, enforces idempotency TTL, and deletes caller data once via signed token", async () => {
    let now = 1_800_000_000;
    const { store } = buildInMemoryStore(() => now);
    const secret = "test-delete-signing-secret";
    const handler = createNotesDeleteHandler({
      store,
      tokenSecret: secret,
      nowSec: () => now,
    });

    await store.upsertMilestone("anon-caller-42", "Bring court notice", "2027-01-15");
    await store.saveIdemResult("idem-1", 200, 60);
    expect(await store.getIdemResult("idem-1")).toEqual({ status: 200 });
    expect(await store.listMilestones("anon-caller-42")).toHaveLength(1);

    const token = signDeleteCapabilityToken(
      { anonId: "anon-caller-42", exp: now + 300, jti: "jti-once-1" },
      secret,
    );

    const res1 = await handler(
      new Request("https://beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }),
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.text();
    expect(body1).toContain('"deleted":true');
    expect(body1).not.toContain("anon-caller-42");
    expect(await store.listMilestones("anon-caller-42")).toHaveLength(0);

    // Replay must fail closed (410)
    const resReplay = await handler(
      new Request("https://beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }),
    );
    expect(resReplay.status).toBe(410);

    // Expired token must fail closed (410)
    const expiredToken = signDeleteCapabilityToken(
      { anonId: "anon-caller-42", exp: now - 10, jti: "jti-expired" },
      secret,
    );
    const resExpired = await handler(
      new Request("https://beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: expiredToken }),
      }),
    );
    expect(resExpired.status).toBe(410);

    // Tampered token must fail closed (403)
    const resTampered = await handler(
      new Request("https://beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: `${token}tampered` }),
      }),
    );
    expect(resTampered.status).toBe(403);

    // Raw anonId in query or body must be rejected (400)
    const resRawQuery = await handler(
      new Request("https://beaconstep.org/api/notes/delete?anonId=anon-caller-42", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }),
    );
    expect(resRawQuery.status).toBe(400);

    // TTL expiration on idempotency key
    now += 61;
    expect(await store.getIdemResult("idem-1")).toBeNull();
  });
});

describe("Wave 2 QuotaGovernor & OpenAiCompatLlmAdapter (S1-LEAD-02)", () => {
  it("transitions cleanly across 49%, 50%, 80%, and hard-stops at 95%", () => {
    const alerts: QuotaAlertEvent[] = [];
    const gov = createQuotaGovernor({
      service: "gemini_free",
      dailyLimit: 100,
      onAlert: (e) => alerts.push(e),
    });

    for (let i = 0; i < 49; i += 1) {
      expect(gov.consume(1)).toBe("normal");
    }
    expect(alerts).toHaveLength(0);
    expect(gov.isCompactMode()).toBe(false);

    expect(gov.consume(1)).toBe("warning_50");
    expect(alerts.at(-1)?.level).toBe("warning_50");

    for (let i = 0; i < 29; i += 1) {
      gov.consume(1);
    }
    expect(gov.consume(1)).toBe("compact_80");
    expect(gov.isCompactMode()).toBe(true);
    expect(alerts.at(-1)?.level).toBe("compact_80");

    for (let i = 0; i < 14; i += 1) {
      gov.consume(1);
    }
    expect(() => gov.consume(1)).toThrow(QuotaExceededError);
    expect(alerts.at(-1)?.level).toBe("hard_stop_95");
    expect(() => gov.consume(1)).toThrow(QuotaExceededError);
  });

  it("blocks non-ZDR construction outside RedactionGate and aborts on timeout", async () => {
    const gov = createQuotaGovernor({ service: "gemini_free", dailyLimit: 100 });
    expect(
      () =>
        new OpenAiCompatLlmAdapter({
          baseUrl: "https://example.invalid/v1",
          apiKey: "test-key",
          model: "gemini-free",
          retention: "redacted_non_zdr",
          quotaGovernor: gov,
          invokedPostRedactionGate: false,
        }),
    ).toThrow(/post-RedactionGate/i);

    const slowFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    ) as unknown as typeof fetch;

    const adapter = new OpenAiCompatLlmAdapter({
      baseUrl: "https://example.invalid/v1",
      apiKey: "test-key",
      model: "gemini-free",
      retention: "redacted_non_zdr",
      quotaGovernor: gov,
      invokedPostRedactionGate: true,
      fetchImpl: slowFetch,
    });

    await expect(adapter.generate("Where is the clerk window?", "en-US", 40)).rejects.toThrow();
    expect(adapter.telemetryEnabled).toBe(false);
  });
});

describe("Checkpoint CP-2: Offline E2E Smoke & SDK Telemetry Audit", () => {
  it("wires telephony mock -> turn handler -> redactor -> quota governor -> mock LLM -> SQLite store", async () => {
    const { store } = buildInMemoryStore();
    const telephony = new LocalDidMockAdapter();
    const gov = createQuotaGovernor({ service: "gemini_free", dailyLimit: 100 });
    const llm = new MockLlmAdapter({ quotaGovernor: gov });
    const logs: string[] = [];

    const redactorFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          text: "My name is [TOKEN_1] and my court case is [TOKEN_2]. What should I bring?",
          entity_count: 2,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const redactor = createHttpRedactionGate({
      endpointUrl: "http://redactor.local/v1/redact",
      authToken: "test-redactor-secret",
      fetchImpl: redactorFetch,
    });

    const turnHandler = createTurnHandler({
      redactor,
      llm,
      store,
      breakerOpen: () => redactor.isOpen(),
      recordFailure: () => {},
      log: createPiiFreeLogger((line) => logs.push(line)),
      scriptD,
      safeFallback,
      isLegalAdviceRequest,
      isInjection: (t) => detectPromptInjection(t).blocked,
    });

    const result = await turnHandler.handleTurn({
      cid: "cid-e2e-1",
      idemKey: "idem-e2e-1",
      consented: true,
      locale: "en-US",
      text: "My name is Alex Rivera and my court case is SCR-445566. What should I bring?",
    });

    expect(result.action).toBe("speak");
    expect(llm.calls).toHaveLength(1);
    expect(llm.calls[0]?.redactedPrompt).not.toContain("Alex Rivera");
    expect(llm.calls[0]?.redactedPrompt).not.toContain("SCR-445566");
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toContain("Alex Rivera");

    // Duplicate webhook retry produces zero side effects
    const dup = await turnHandler.handleTurn({
      cid: "cid-e2e-1",
      idemKey: "idem-e2e-1",
      consented: true,
      locale: "en-US",
      text: "My name is Alex Rivera and my court case is SCR-445566. What should I bring?",
    });
    expect(dup.reply).toBe("");
    expect(llm.calls).toHaveLength(1);
    expect(telephony.sentSms).toHaveLength(0);

    // SDK telemetry audit: zero vendor SDKs in package.json, ZDR disabled in config
    const pkg = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const banned of ["openai", "@google/generative-ai", "groq-sdk", "twilio", "@deepgram/sdk"]) {
      expect(allDeps[banned]).toBeUndefined();
    }
    const zdrConfig = JSON.parse(
      readFileSync(path.resolve("config/zdr-providers.example.json"), "utf8"),
    ) as { sdkTelemetryAudit: { thirdPartyTelemetryDisabled: boolean } };
    expect(zdrConfig.sdkTelemetryAudit.thirdPartyTelemetryDisabled).toBe(true);
  });
});
