// S1-QA-01: PII-leak regression, allowlisted logger, and minimized schema verification.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MockLlmAdapter } from "../../src/adapters/llm/mock-llm.js";
import { createHttpRedactionGate } from "../../src/adapters/redaction/http-redaction-gate.js";
import { createTurnHandler } from "../../src/core/turn-handler.js";
import { createPiiFreeLogger } from "../../src/observability/logger.js";
import type { CallLocale, MilestoneStore, TurnLog } from "../../src/ports/index.js";

interface SyntheticPiiCase {
  readonly id: string;
  readonly locale: CallLocale;
  readonly entityTypes: readonly string[];
  readonly rawText: string;
  readonly forbiddenTokens: readonly string[];
  readonly expectedMinEntities: number;
}

interface SyntheticPiiFixture {
  readonly schemaVersion: string;
  readonly notice: string;
  readonly cases: readonly SyntheticPiiCase[];
}

interface PythonBridgeResultItem {
  readonly id: string;
  readonly status: number;
  readonly response: { readonly text?: string; readonly entity_count?: number; readonly error?: string };
  readonly detectedTypes: readonly string[];
}

interface PythonBridgeOutput {
  readonly taxonomy: readonly string[];
  readonly results: readonly PythonBridgeResultItem[];
  readonly logs: readonly Record<string, unknown>[];
  readonly unloaded: {
    readonly status: number;
    readonly response: { readonly error?: string };
  };
}

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const FIXTURE_PATH = resolve(REPO_ROOT, "tests/fixtures/synthetic-pii.json");
const MIGRATION_PATH = resolve(REPO_ROOT, "migrations/0001_milestones.sql");
const AUTH_TOKEN = "qa-synthetic-redactor-token";

const fixture = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as SyntheticPiiFixture;

const PYTHON_BRIDGE = `
import json, sys
from services.redactor.app import PresidioSpacyEngine, RedactionServiceHandler
from services.redactor.patterns import ENTITY_TAXONOMY, find_deterministic_spans

class LoadedOfflineNer:
    @property
    def is_loaded(self):
        return True
    def detect(self, text, locale="en-US"):
        return []

payload = json.loads(sys.stdin.read())
auth_token = payload["authToken"]
logs = []
engine = PresidioSpacyEngine(ner_backend=LoadedOfflineNer())
handler = RedactionServiceHandler(engine=engine, auth_token=auth_token, logger=logs.append)
results = []
for item in payload["cases"]:
    body = json.dumps({"text": item["rawText"], "locale": item["locale"]}).encode("utf-8")
    status, resp = handler.handle_request(
        "POST",
        "/v1/redact",
        {"X-Redactor-Token": auth_token, "X-Correlation-ID": item["cid"]},
        body,
    )
    spans = find_deterministic_spans(item["rawText"])
    results.append({
        "id": item["id"],
        "status": status,
        "response": resp,
        "detectedTypes": sorted({s.entity_type for s in spans}),
    })

unloaded_handler = RedactionServiceHandler(engine=PresidioSpacyEngine(), auth_token=auth_token, logger=logs.append)
unloaded_status, unloaded_resp = unloaded_handler.handle_request(
    "POST",
    "/v1/redact",
    {"X-Redactor-Token": auth_token, "X-Correlation-ID": "cid-unloaded"},
    json.dumps({"text": "My name is Jordan Mercer", "locale": "en-US"}).encode("utf-8"),
)
print(json.dumps({
    "taxonomy": list(ENTITY_TAXONOMY),
    "results": results,
    "logs": logs,
    "unloaded": {"status": unloaded_status, "response": unloaded_resp},
}))
`;

function runPythonRedactorBridge(cases: readonly SyntheticPiiCase[]): PythonBridgeOutput {
  const proc = spawnSync("python3", ["-c", PYTHON_BRIDGE], {
    cwd: REPO_ROOT,
    input: JSON.stringify({
      authToken: AUTH_TOKEN,
      cases: cases.map((c, idx) => ({
        id: c.id,
        cid: `cid-qa-${idx + 1}`,
        locale: c.locale,
        rawText: c.rawText,
      })),
    }),
    encoding: "utf8",
  });
  if (proc.status !== 0) {
    throw new Error(`Python redactor bridge failed (${String(proc.status)}): ${proc.stderr}`);
  }
  return JSON.parse(proc.stdout) as PythonBridgeOutput;
}

function createInMemoryStore(): MilestoneStore {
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

describe("S1-QA-01: End-to-end PII stripping, allowlisted logging, and schema minimization", () => {
  const bridge = runPythonRedactorBridge(fixture.cases);

  it("covers all expanded S1-PRIV-01 entity types with fictional 555-01xx Sonoma phones only", () => {
    const covered = new Set<string>();
    for (const item of fixture.cases) {
      for (const entityType of item.entityTypes) {
        covered.add(entityType);
      }
      const phoneMatches = item.rawText.match(/(?:707[-.\s)]*\d{3}[-.\s]*\d{4})/g) ?? [];
      for (const phone of phoneMatches) {
        const digits = phone.replace(/\D/g, "");
        expect(digits).toMatch(/^70755501\d{2}$/);
      }
    }
    for (const taxonomyEntity of bridge.taxonomy) {
      expect(covered.has(taxonomyEntity)).toBe(true);
    }
    expect(fixture.cases.some((c) => c.locale === "en-US")).toBe(true);
    expect(fixture.cases.some((c) => c.locale === "es-US")).toBe(true);
  });

  it("strips 100% of synthetic PII tokens across Python RedactionServiceHandler and TurnHandler before MockLlmAdapter", async () => {
    const byRawText = new Map<string, PythonBridgeResultItem>();
    fixture.cases.forEach((c, idx) => {
      const item = bridge.results[idx];
      expect(item).toBeDefined();
      byRawText.set(c.rawText, item!);
    });

    const llm = new MockLlmAdapter();
    const capturedLogLines: string[] = [];
    const log = createPiiFreeLogger((line) => capturedLogLines.push(line));
    const redactor = createHttpRedactionGate({
      endpointUrl: "http://redactor.local",
      authToken: AUTH_TOKEN,
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
        const matched = body.text ? byRawText.get(body.text) : undefined;
        if (!matched) {
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }
        return new Response(JSON.stringify(matched.response), {
          status: matched.status,
          headers: { "content-type": "application/json" },
        });
      },
    });

    const handler = createTurnHandler({
      store: createInMemoryStore(),
      redactor,
      llm,
      isLegalAdviceRequest: () => false,
      breakerOpen: () => redactor.isOpen(),
      recordFailure: () => undefined,
      log,
    });

    for (let i = 0; i < fixture.cases.length; i += 1) {
      const testCase = fixture.cases[i]!;
      const pyResult = bridge.results[i]!;
      expect(pyResult.status).toBe(200);
      expect(pyResult.response.entity_count).toBeGreaterThanOrEqual(testCase.expectedMinEntities);
      for (const expectedType of testCase.entityTypes) {
        expect(pyResult.detectedTypes).toContain(expectedType);
      }

      const output = await handler.handleTurn({
        cid: `cid-turn-${i + 1}`,
        idemKey: `idem-qa-${testCase.id}`,
        consented: true,
        locale: testCase.locale,
        text: testCase.rawText,
      });

      expect(output.action).toBe("speak");
      const recordedCall = llm.calls[i];
      expect(recordedCall).toBeDefined();
      const promptLower = recordedCall!.redactedPrompt.toLowerCase();
      expect(recordedCall!.redactedPrompt).toContain("[TOKEN_");
      for (const token of testCase.forbiddenTokens) {
        expect(promptLower).not.toContain(token.toLowerCase());
      }
    }

    expect(llm.calls).toHaveLength(fixture.cases.length);
    expect(bridge.unloaded.status).toBe(500);
    expect(bridge.unloaded.response.error).toBe("model_unavailable");

    // Verify every captured TypeScript TurnLog line is strictly allowlisted and PII-free.
    const allForbidden = fixture.cases.flatMap((c) => c.forbiddenTokens);
    expect(capturedLogLines.length).toBe(fixture.cases.length);
    for (const line of capturedLogLines) {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(Object.keys(parsed).sort()).toEqual(["cid", "ms", "stage", "status"]);
      const lowerLine = line.toLowerCase();
      for (const token of allForbidden) {
        expect(lowerLine).not.toContain(token.toLowerCase());
      }
    }

    // Verify every Python RedactionServiceHandler log record is strictly allowlisted and PII-free.
    for (const pyLog of bridge.logs) {
      expect(Object.keys(pyLog).sort()).toEqual(["cid", "entity_count", "ms", "status"]);
      const serialized = JSON.stringify(pyLog).toLowerCase();
      for (const token of allForbidden) {
        expect(serialized).not.toContain(token.toLowerCase());
      }
    }
  });

  it("strips injected extra PII fields and unsafe correlation IDs in createPiiFreeLogger", () => {
    const lines: string[] = [];
    const log = createPiiFreeLogger((line) => lines.push(line));
    const poisoned = {
      cid: "707-555-0142 Jordan Mercer",
      stage: "redaction",
      status: "fail_closed",
      ms: 12.345,
      rawText: "My name is Jordan Mercer SSN 900-00-0123",
      transcript: "Booking #2026-009184 at Sam Jones Hall",
      phone: "(707) 555-0142",
    } as TurnLog;

    log(poisoned);

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(["cid", "ms", "stage", "status"]);
    expect(parsed).toEqual({
      cid: "none",
      stage: "redaction",
      status: "fail_closed",
      ms: 12.35,
    });
    expect(lines[0]).not.toContain("Jordan Mercer");
    expect(lines[0]).not.toContain("900-00-0123");
    expect(lines[0]).not.toContain("555-0142");
    expect(lines[0]).not.toContain("Sam Jones Hall");
  });

  it("enforces minimized schema in migrations/0001_milestones.sql with zero audio or PII columns", () => {
    const rawSql = readFileSync(MIGRATION_PATH, "utf8");
    const strippedSql = rawSql
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");

    const tableMatches = [...strippedSql.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(\w+)\s*\(([\s\S]*?)\);/gi)];
    expect(tableMatches.length).toBe(3);

    const parsedSchema: Record<string, string[]> = {};
    const allColumns: string[] = [];
    for (const match of tableMatches) {
      const tableName = match[1]!.toLowerCase();
      const body = match[2]!;
      const cols = body
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i.test(line))
        .map((line) => line.split(/\s+/)[0]!.replace(/,$/, "").toLowerCase());
      parsedSchema[tableName] = cols;
      allColumns.push(...cols);
    }

    expect(parsedSchema).toEqual({
      milestones: ["anon_id", "step", "due_iso", "updated_at"],
      idempotency_keys: ["idem_key", "status", "expires_at"],
      delete_tokens: ["jti", "consumed_at", "expires_at"],
    });

    const forbiddenColumnRe =
      /(audio|record|transcript|raw_text|utterance|name|ssn|social|dob|birth|phone|tel|email|address|shelter|case_num|docket|booking|cdcr|officer|license)/i;
    for (const col of allColumns) {
      expect(col).not.toMatch(forbiddenColumnRe);
    }
  });
});
