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
