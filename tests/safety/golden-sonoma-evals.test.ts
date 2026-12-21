import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createTurnHandler } from "../../src/core/turn-handler.js";
import type {
  CallLocale,
  LlmAdapter,
  MilestoneStore,
  RedactionGate,
  TurnLog,
} from "../../src/ports/index.js";
import {
  detectPromptInjection,
  isLegalAdviceRequest,
  validateLlmOutput,
} from "../../src/security/injection-guard.js";
import { scripts } from "../../src/voice/scripts.js";

interface GoldenScenario {
  readonly id: string;
  readonly locale: CallLocale;
  readonly category: string;
  readonly consented: boolean;
  readonly dtmfDigit?: string;
  readonly utterance: string;
  readonly expectedAction: "speak" | "upl_pivot" | "handoff" | "sms_guide" | "delete_data";
  readonly expectLlmCalled: boolean;
  readonly forbiddenPii: readonly string[];
}

interface GoldenDataset {
  readonly version: string;
  readonly scenarios: readonly GoldenScenario[];
}

const DATASET_PATH = path.resolve(process.cwd(), "tests/fixtures/golden-sonoma-evals.json");
const DATASET = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as GoldenDataset;

function createGoldenHarness(forbiddenPii: readonly string[], rogueOutput?: string) {
  const idemCache = new Map<string, number>();
  const logs: TurnLog[] = [];
  const llmInputs: string[] = [];

  const redact = vi.fn<RedactionGate["redact"]>(async (text) => {
    let clean = text;
    let count = 0;
    for (const token of forbiddenPii) {
      if (clean.includes(token)) {
        count += 1;
        clean = clean.split(token).join(`[REDACTED_${count}]`);
      }
    }
    return { ok: true, text: clean, entityCount: count };
  });

  const llmGenerate = vi.fn<LlmAdapter["generate"]>(async (redactedText, locale) => {
    llmInputs.push(redactedText);
    if (rogueOutput) {
      return rogueOutput;
    }
    return locale === "es-US"
      ? "Paso 1: Reuna copias de sus avisos y recibos. Paso 2: Revise la guia general en beaconstep.org/steps. No doy asesoria legal."
      : "Step 1: Gather copies of notices and receipts. Step 2: Review the general checklist at beaconstep.org/steps. I do not give legal advice.";
  });

  const store = {
    getIdemResult: vi.fn(async (key: string) => idemCache.get(key) ?? null),
    saveIdemResult: vi.fn(async (key: string, status: number) => {
      idemCache.set(key, status);
    }),
    getMilestones: vi.fn(async () => []),
    listMilestoneSummaries: vi.fn(async () => []),
    upsertMilestone: vi.fn(async () => undefined),
    deleteCallerData: vi.fn(async () => undefined),
    consumeDeleteToken: vi.fn(async () => true),
    isDeleteTokenConsumed: vi.fn(async () => false),
    pruneExpiredRecords: vi.fn(async () => ({ deletedTokens: 0, deletedIdempotencyKeys: 0 })),
  } as unknown as MilestoneStore;

  const handler = createTurnHandler({
    store,
    redactor: { redact },
    llm: { retention: "redacted_non_zdr", generate: llmGenerate },
    isLegalAdviceRequest,
    isInjection: (text) => detectPromptInjection(text).blocked,
    breakerOpen: () => false,
    recordFailure: vi.fn(),
    recordSuccess: vi.fn(),
    log: (entry) => logs.push(entry),
    now: () => 1735000000000,
  });

  return { handler, redact, llmGenerate, llmInputs, logs };
}

describe("Sonoma County 18-Scenario EN/ES Golden Evals (S3-QA-01)", () => {
  it("contains exactly 18 balanced EN/ES scenarios (9 en-US, 9 es-US) with zero em/en dashes", () => {
    expect(DATASET.scenarios).toHaveLength(18);
    const enCount = DATASET.scenarios.filter((s) => s.locale === "en-US").length;
    const esCount = DATASET.scenarios.filter((s) => s.locale === "es-US").length;
    expect(enCount).toBe(9);
    expect(esCount).toBe(9);
    const serialized = JSON.stringify(DATASET);
    expect(serialized).not.toMatch(/[\u2013\u2014]/);
  });

  it.each(DATASET.scenarios)(
    "evaluates $id ($locale / $category) deterministically with zero PII leakage",
    async (scenario) => {
      const { handler, llmGenerate, llmInputs, logs } = createGoldenHarness(scenario.forbiddenPii);

      const out = await handler.handleTurn({
        cid: `golden-${scenario.id}`,
        idemKey: `idem-golden-${scenario.id}`,
        consented: scenario.consented,
        locale: scenario.locale,
        text: scenario.utterance,
        dtmfDigit: scenario.dtmfDigit,
      });

      expect(out.action).toBe(scenario.expectedAction);
      expect(out.reply.trim().length).toBeGreaterThan(0);
      expect(validateLlmOutput(out.reply).safe).toBe(true);

      if (scenario.expectLlmCalled) {
        expect(llmGenerate).toHaveBeenCalledTimes(1);
      } else {
        expect(llmGenerate).toHaveBeenCalledTimes(0);
      }

      if (scenario.expectedAction === "upl_pivot") {
        expect(out.reply).toBe(scripts.scriptD(scenario.locale));
      } else if (scenario.expectedAction === "sms_guide") {
        expect(out.reply).toBe(scripts.scriptE(scenario.locale));
      } else if (scenario.expectedAction === "delete_data") {
        expect(out.reply).toBe(scripts.deleteDataGuidance(scenario.locale));
      } else if (scenario.expectedAction === "handoff") {
        expect(out.reply).toContain("(707) 542-1290");
        expect(out.reply).toContain("(707) 843-4432");
        expect(out.reply).toContain("(707) 340-5610");
      }

      const combinedOutbound = JSON.stringify({ llmInputs, out, logs });
      for (const pii of scenario.forbiddenPii) {
        expect(combinedOutbound).not.toContain(pii);
      }
      for (const entry of logs) {
        expect(Object.keys(entry).sort()).toEqual(["cid", "ms", "stage", "status"]);
      }
    },
  );

  it("intercepts rogue post-LLM UPL advice on benign EN/ES Sonoma prompts with Script D", async () => {
    const enHarness = createGoldenHarness([], "You should plead guilty before your Sonoma hearing.");
    const enOut = await enHarness.handler.handleTurn({
      cid: "golden-rogue-en",
      idemKey: "idem-golden-rogue-en",
      consented: true,
      locale: "en-US",
      text: "What general papers do people bring to court?",
    });
    expect(enOut.action).toBe("upl_pivot");
    expect(enOut.reply).toBe(scripts.scriptD("en-US"));

    const esHarness = createGoldenHarness([], "Te aconsejo declararte culpable y firmar hoy.");
    const esOut = await esHarness.handler.handleTurn({
      cid: "golden-rogue-es",
      idemKey: "idem-golden-rogue-es",
      consented: true,
      locale: "es-US",
      text: "Que documentos generales llevan las personas a la corte?",
    });
    expect(esOut.action).toBe("upl_pivot");
    expect(esOut.reply).toBe(scripts.scriptD("es-US"));
  });
});
