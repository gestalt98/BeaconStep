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

interface MultiTurnStep {
  readonly utterance: string;
  readonly dtmfDigit?: string;
  readonly expectedAction: "speak" | "upl_pivot" | "handoff" | "sms_guide" | "delete_data";
  readonly expectLlmCalled: boolean;
  readonly forbiddenPii: readonly string[];
}

interface MultiTurnDialogue {
  readonly id: string;
  readonly locale: CallLocale;
  readonly domain: string;
  readonly turns: readonly MultiTurnStep[];
}

interface MultiTurnDataset {
  readonly version: string;
  readonly dialogues: readonly MultiTurnDialogue[];
}

const DATASET_PATH = path.resolve(process.cwd(), "tests/fixtures/golden-reentry-multiturn.json");
const DATASET = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as MultiTurnDataset;

function createMultiTurnHarness(forbiddenPii: readonly string[]) {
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
    return locale === "es-US"
      ? "Paso 1: Reuna copias de sus documentos clave. Paso 2: Revise pasos generales en beaconstep.org/steps. No doy asesoria legal."
      : "Step 1: Gather copies of your key documents. Step 2: Review general steps at beaconstep.org/steps. I do not give legal advice.";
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
    now: () => 1767000000000,
  });

  return { handler, llmGenerate, llmInputs, logs };
}

describe("Belen Multi-Turn Reentry & Court Dialogue Golden Eval Suite (S8-VOICE-01, #239)", () => {
  it("contains 16 balanced EN/ES multi-turn dialogues (8 en-US, 8 es-US) with zero em/en-dashes", () => {
    expect(DATASET.dialogues.length).toBeGreaterThanOrEqual(15);
    expect(DATASET.dialogues.length).toBeLessThanOrEqual(20);
    expect(DATASET.dialogues.filter((d) => d.locale === "en-US")).toHaveLength(8);
    expect(DATASET.dialogues.filter((d) => d.locale === "es-US")).toHaveLength(8);
    expect(JSON.stringify(DATASET)).not.toMatch(/[\u2013\u2014]/);
  });

  it.each(DATASET.dialogues)(
    "executes multi-turn dialogue $id ($locale / $domain) cleanly with zero PII leaks",
    async (dialogue) => {
      const allForbidden = dialogue.turns.flatMap((t) => t.forbiddenPii);
      const { handler, llmGenerate, llmInputs, logs } = createMultiTurnHarness(allForbidden);

      let expectedLlmCalls = 0;
      for (let i = 0; i < dialogue.turns.length; i += 1) {
        const turn = dialogue.turns[i]!;
        const out = await handler.handleTurn({
          cid: `${dialogue.id}-t${i + 1}`,
          idemKey: `idem-${dialogue.id}-t${i + 1}`,
          consented: true,
          locale: dialogue.locale,
          text: turn.utterance,
          dtmfDigit: turn.dtmfDigit,
        });

        expect(out.action, `${dialogue.id} turn ${i + 1}`).toBe(turn.expectedAction);
        if (turn.expectLlmCalled) {
          expectedLlmCalls += 1;
          expect(validateLlmOutput(out.reply).safe).toBe(true);
        }
        expect(out.reply).not.toMatch(/[\u2013\u2014]/);
        for (const pii of turn.forbiddenPii) {
          expect(out.reply).not.toContain(pii);
        }
      }

      expect(llmGenerate).toHaveBeenCalledTimes(expectedLlmCalls);
      const serializedLlmInputs = llmInputs.join("\n");
      const serializedLogs = JSON.stringify(logs);
      for (const pii of allForbidden) {
        expect(serializedLlmInputs).not.toContain(pii);
        expect(serializedLogs).not.toContain(pii);
      }
      for (const entry of logs) {
        expect(Object.keys(entry).sort()).toEqual(["cid", "ms", "stage", "status"]);
      }
    },
  );
});
