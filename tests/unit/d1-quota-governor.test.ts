import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { OpenAiCompatLlmAdapter } from "../../src/adapters/llm/openai-compat-llm.js";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import { D1QuotaStore } from "../../src/adapters/store/d1-quota-store.js";
import {
  QuotaExceededError,
  createPersistentQuotaGovernor,
  type QuotaAlertEvent,
} from "../../src/core/quota-governor.js";

function createMigratedSqliteDb(): DatabaseSync {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0002_quota_counters.sql"), "utf8"));
  return sqlite;
}

describe("D1QuotaStore & Persistent QuotaGovernor (S3-ARCH-02)", () => {
  it("applies expand-only 0002_quota_counters.sql cleanly and enforces 50%/80%/95% thresholds across multiple POP instances", async () => {
    const sqlite = createMigratedSqliteDb();
    const d1 = createSqliteD1Adapter(sqlite);
    const store = new D1QuotaStore(d1, () => "2026-12-20T12:00:00.000Z");

    const alerts: QuotaAlertEvent[] = [];
    const fixedDate = () => new Date("2026-12-20T12:00:00.000Z");

    // Two distinct Worker POP instances backed by the same shared D1 database
    const popA = createPersistentQuotaGovernor({
      service: "groq_free",
      dailyLimit: 20,
      store,
      nowDate: fixedDate,
      onAlert: (e) => alerts.push(e),
    });
    const popB = createPersistentQuotaGovernor({
      service: "groq_free",
      dailyLimit: 20,
      store,
      nowDate: fixedDate,
      onAlert: (e) => alerts.push(e),
    });

    // Concurrent multi-POP increments: 5 from POP A + 5 from POP B = 10/20 (50% warning)
    await Promise.all([
      ...Array.from({ length: 5 }, () => popA.consume(1)),
      ...Array.from({ length: 5 }, () => popB.consume(1)),
    ]);
    expect(await popA.getUsed()).toBe(10);
    expect(await popB.getUsed()).toBe(10);
    expect(await popA.getLevel()).toBe("warning_50");
    expect(await popB.isCompactMode()).toBe(false);

    // Push to 16/20 (80% compact mode) across POP B
    for (let i = 0; i < 6; i += 1) {
      await popB.consume(1);
    }
    expect(await popA.getUsed()).toBe(16);
    expect(await popA.getLevel()).toBe("compact_80");
    expect(await popA.isCompactMode()).toBe(true);

    // Push to 18/20 (90% still allowed), then 19/20 (95% hard stop)
    await popA.consume(1);
    await popB.consume(1);
    expect(await popA.getUsed()).toBe(18);

    await expect(popA.consume(1)).rejects.toBeInstanceOf(QuotaExceededError);
    // Subsequent call on POP B is immediately blocked without incrementing past 19
    await expect(popB.consume(1)).rejects.toBeInstanceOf(QuotaExceededError);
    expect(await popB.getUsed()).toBe(19);
    expect(alerts.some((e) => e.level === "warning_50")).toBe(true);
    expect(alerts.some((e) => e.level === "compact_80")).toBe(true);
    expect(alerts.some((e) => e.level === "hard_stop_95")).toBe(true);
  });

  it("rolls over cleanly at UTC midnight and prunes expired daily buckets", async () => {
    const sqlite = createMigratedSqliteDb();
    const d1 = createSqliteD1Adapter(sqlite);
    const store = new D1QuotaStore(d1);

    let currentIso = "2026-12-20T23:59:59.000Z";
    const gov = createPersistentQuotaGovernor({
      service: "gemini_free",
      dailyLimit: 10,
      store,
      nowDate: () => new Date(currentIso),
    });

    for (let i = 0; i < 9; i += 1) {
      await gov.consume(1);
    }
    expect(await gov.getUsed()).toBe(9);
    await expect(gov.consume(1)).rejects.toBeInstanceOf(QuotaExceededError);

    // Advance 1 second across UTC midnight
    currentIso = "2026-12-21T00:00:00.000Z";
    expect(await gov.getUsed()).toBe(0);
    expect(await gov.consume(1)).toBe("normal");
    expect(await gov.getUsed()).toBe(1);

    const pruned = await store.pruneExpiredBuckets("2026-12-21");
    expect(pruned).toBe(1);
    expect(await store.getUsage("gemini_free", "2026-12-20")).toBe(0);
    expect(await store.getUsage("gemini_free", "2026-12-21")).toBe(1);
  });

  it("integrates seamlessly with OpenAiCompatLlmAdapter including compact max_tokens at 80%", async () => {
    const sqlite = createMigratedSqliteDb();
    const d1 = createSqliteD1Adapter(sqlite);
    const store = new D1QuotaStore(d1);
    const gov = createPersistentQuotaGovernor({
      service: "gemini_free",
      dailyLimit: 10,
      store,
      nowDate: () => new Date("2026-12-20T15:00:00.000Z"),
    });
    await store.incrementUsage("gemini_free", "2026-12-20", 7);

    const capturedBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      capturedBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "General procedural step." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new OpenAiCompatLlmAdapter({
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: "synthetic-key",
      model: "gemini-3.1-flash-lite",
      retention: "redacted_non_zdr",
      quotaGovernor: gov,
      invokedPostRedactionGate: true,
      fetchImpl: fetchMock,
    });

    // 8th call hits 80% compact mode -> max_tokens=120
    const reply = await adapter.generate("How do I check my hearing date?", "en-US", 1500);
    expect(reply).toBe("General procedural step.");
    expect(capturedBodies[0]?.max_tokens).toBe(120);
    expect(await gov.getUsed()).toBe(8);
  });
});
