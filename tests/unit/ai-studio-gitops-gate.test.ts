import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { evaluateDiffPaths, verifyPublicAgentsDir } from "../../scripts/ai-studio-path-guard.mjs";
import {
  buildPublicWorkerPrompt,
  extractOutputText,
  loadPublicSkillExcerpts,
  runWorker,
} from "../../scripts/ai-studio-sprint-worker.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("AI Studio GitOps path guard", () => {
  it("passes on public repository paths and .env.example", () => {
    const res = evaluateDiffPaths([
      "docs/SPRINT_POLICY.md",
      "AGENTS.md",
      ".env.example",
      ".github/workflows/ai-studio-sprint-gate.yml",
      "tests/fixtures/quota-ok.json",
    ]);
    expect(res.ok).toBe(true);
    expect(res.violations).toHaveLength(0);
    expect(res.checkedCount).toBe(5);
  });

  it("fails closed on private agent paths, dotenv files, secrets, and private overlays", () => {
    const res = evaluateDiffPaths([
      "agents/private/beaconstep/policy/ingestion.md",
      ".env",
      ".env.production",
      "secrets/cloud-key.json",
      "skills/lead-swe--private.md",
      "references/private-context.md",
    ]);
    expect(res.ok).toBe(false);
    expect(res.violations).toHaveLength(6);
  });
});

describe("Public-only agent ingestion guard", () => {
  it("passes when only agents/public exists and .git is stripped", () => {
    const root = makeTempDir("beaconstep-public-agents-");
    mkdirSync(path.join(root, "agents", "public", "swe", "lead-swe"), { recursive: true });
    writeFileSync(
      path.join(root, "agents", "public", "swe", "lead-swe", "SKILL.md"),
      "# lead-swe public skill\n",
      "utf8",
    );

    const res = verifyPublicAgentsDir(root);
    expect(res.ok).toBe(true);
    expect(res.publicFiles).toBe(1);
    expect(res.violations).toHaveLength(0);
  });

  it("fails closed if .git directory or agents/private directory is present", () => {
    const root = makeTempDir("beaconstep-private-leak-");
    mkdirSync(path.join(root, ".git"), { recursive: true });
    mkdirSync(path.join(root, "agents", "public"), { recursive: true });
    mkdirSync(path.join(root, "agents", "private", "beaconstep"), { recursive: true });
    writeFileSync(path.join(root, "agents", "public", "README.md"), "# public\n", "utf8");
    writeFileSync(
      path.join(root, "agents", "private", "beaconstep", "ingestion.md"),
      "# private\n",
      "utf8",
    );

    const res = verifyPublicAgentsDir(root);
    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.includes(".git"))).toBe(true);
    expect(res.violations.some((v) => v.includes("agents/private"))).toBe(true);
  });
});

describe("AI Studio sprint worker dry-run", () => {
  it("writes advisory-only JSON and Markdown artifacts across all lanes with zero dashes", async () => {
    for (const lane of ["qa", "observability", "deploy-verify"] as const) {
      const outDir = makeTempDir(`beaconstep-worker-${lane}-`);
      const { report, jsonPath, mdPath } = await runWorker({
        lane,
        targetRef: "synthetic-test-sha",
        dryRun: true,
        agentsSource: "local-public-skills",
        outDir,
      });

      expect(report.status).toBe("pass");
      expect(report.mode).toBe("dry_run");
      expect(report.authority).toBe("advisory-only");
      expect(report.boundary).toBe("beaconstep:public");
      expect(report.agent).toBe("antigravity-preview-09-2026");

      const jsonText = readFileSync(jsonPath, "utf8");
      const mdText = readFileSync(mdPath, "utf8");
      expect(jsonText).not.toMatch(/[\u2013\u2014]/);
      expect(mdText).not.toMatch(/[\u2013\u2014]/);
      expect(mdText).toContain("advisory-only");
    }
  });

  it("loads public SKILL.md excerpts and packs them into the prompt without private overlays", () => {
    const root = makeTempDir("beaconstep-skill-pack-");
    mkdirSync(path.join(root, "agents", "public", "skills", "beaconstep-qa-evals"), { recursive: true });
    mkdirSync(path.join(root, "agents", "public", "skills", "lead-swe"), { recursive: true });
    writeFileSync(
      path.join(root, "agents", "public", "skills", "beaconstep-qa-evals", "SKILL.md"),
      "# beaconstep-qa-evals\nRun deterministic offline tests.\n",
      "utf8",
    );
    writeFileSync(
      path.join(root, "agents", "public", "skills", "lead-swe", "SKILL.md"),
      "# lead-swe\nFive-axis review gate.\n",
      "utf8",
    );

    const excerpts = loadPublicSkillExcerpts(root, "qa");
    expect(excerpts).toHaveLength(2);
    const prompt = buildPublicWorkerPrompt({
      lane: "qa",
      targetRef: "synthetic-sha",
      agentsSource: "local-public-skills",
      skillExcerpts: excerpts,
      baselineSummary: "check:static=PASS\nvitest=PASS",
    });
    expect(prompt).toContain("beaconstep-qa-evals");
    expect(prompt).toContain("Five-axis review gate.");
    expect(prompt).toContain("vitest=PASS");
  });

  it("extracts and sanitizes prose from nested v1beta interaction outputs", () => {
    const text = extractOutputText({
      outputs: [
        {
          parts: [{ text: "Critical: None\u2014clean diff. Required: None." }],
        },
      ],
    });
    expect(text).toBe("Critical: None-clean diff. Required: None.");
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});
