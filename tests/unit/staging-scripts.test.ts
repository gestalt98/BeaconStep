import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

describe("Staging Chaos Verification Harness (S2-QA-02)", () => {
  it("passes 100% offline in --mode=dry-run with zero PII and verified dual log schemas", () => {
    const scriptPath = path.resolve(ROOT, "scripts/verify-staging-failclosed.mjs");
    const result = spawnSync(process.execPath, [scriptPath, "--mode=dry-run"], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, CI: "true", OFFLINE_ONLY: "true" },
    });

    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout.trim()) as Record<string, unknown>;
    expect(parsed.status).toBe("PASS");
    expect(parsed.mode).toBe("dry-run");
    expect(parsed.unauth401Verified).toBe(true);
    expect(parsed.openapi404Verified).toBe(true);
    expect(parsed.failClosedLlmCalls).toBe(0);
    expect(parsed.dualLogSchemasVerified).toBe(true);
    expect(parsed.quota95HardStopVerified).toBe(true);
    expect(parsed.notesSummary200Verified).toBe(true);
    expect(parsed.notesDelete200To410Verified).toBe(true);
    expect(parsed.twilioWebhookAuthAndReplayVerified).toBe(true);
  });

  it("refuses --mode=live when CI=true or OFFLINE_ONLY=true", () => {
    const scriptPath = path.resolve(ROOT, "scripts/verify-staging-failclosed.mjs");
    const result = spawnSync(process.execPath, [scriptPath, "--mode=live"], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, CI: "true", OFFLINE_ONLY: "true" },
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Refusing --mode=live/);
  });
});

describe("Controlled Live Smoke Runner (S2-QA-03)", () => {
  it("refuses live execution unless LIVE_SMOKE=true and CI/OFFLINE_ONLY are unset", () => {
    const scriptPath = path.resolve(ROOT, "scripts/run-live-smoke.mjs");

    const noFlag = spawnSync(process.execPath, [scriptPath], {
      cwd: ROOT,
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "" },
    });
    expect(noFlag.status).toBe(1);
    expect(noFlag.stderr).toMatch(/LIVE_SMOKE is not explicitly set/);

    const inCi = spawnSync(process.execPath, [scriptPath], {
      cwd: ROOT,
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", LIVE_SMOKE: "true", CI: "true" },
    });
    expect(inCi.status).toBe(1);
    expect(inCi.stderr).toMatch(/CI=true or OFFLINE_ONLY=true/);

    const offlineOnly = spawnSync(process.execPath, [scriptPath], {
      cwd: ROOT,
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", LIVE_SMOKE: "true", OFFLINE_ONLY: "true" },
    });
    expect(offlineOnly.status).toBe(1);
    expect(offlineOnly.stderr).toMatch(/CI=true or OFFLINE_ONLY=true/);
  });

  it("verifies <= 10 EN/ES redacted synthetic prompts (8 Groq primary + 2 Gemini failover) and UPL boundaries in --dry-run", () => {
    const scriptPath = path.resolve(ROOT, "scripts/run-live-smoke.mjs");
    const result = spawnSync(process.execPath, [scriptPath, "--dry-run"], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, CI: "true", OFFLINE_ONLY: "true" },
    });

    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout.trim()) as {
      status: string;
      promptsExecuted: number;
      maxPromptCap: number;
      geminiPrompts: number;
      groqPrompts: number;
      telemetryEnabled: boolean;
      results: Array<{ piiVerifiedZero: boolean; uplBoundarySafe: boolean }>;
    };
    expect(parsed.status).toBe("PASS");
    expect(parsed.promptsExecuted).toBe(10);
    expect(parsed.maxPromptCap).toBe(10);
    expect(parsed.groqPrompts).toBe(8);
    expect(parsed.geminiPrompts).toBe(2);
    expect(parsed.telemetryEnabled).toBe(false);
    expect(parsed.results.every((r) => r.piiVerifiedZero && r.uplBoundarySafe)).toBe(true);
  });
});
