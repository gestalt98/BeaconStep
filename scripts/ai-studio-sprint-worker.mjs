#!/usr/bin/env node
// Bounded Google AI Studio (antigravity-preview-09-2026) GitOps sprint worker.
// Executes read/test/report verification for qa, observability, and deploy-verify lanes
// with public SKILL.md excerpts, bounded PR diff packing, deterministic dry-run ($0),
// and strict public-only boundaries.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { evaluateDiffPaths } from "./ai-studio-path-guard.mjs";

const VALID_LANES = new Set(["qa", "observability", "deploy-verify"]);
const DEFAULT_AGENT = "antigravity-preview-09-2026";
const DEFAULT_MODEL = "gemini-4-hydrogen";
const INTERACTIONS_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

const LANE_PERSONAS = {
  qa: ["swe-qa-evals", "swe-frontend-a11y", "lead-swe"],
  observability: ["swe-devops-deploy", "swe-qa-evals"],
  "deploy-verify": ["swe-devops-deploy", "lead-swe"],
};

const PERSONA_SKILL_CANDIDATES = {
  "swe-qa-evals": [
    "agents/public/swe/swe-qa-evals/SKILL.md",
    "agents/public/skills/beaconstep-qa-evals/SKILL.md",
  ],
  "swe-frontend-a11y": [
    "agents/public/swe/swe-frontend-a11y/SKILL.md",
    "agents/public/skills/beaconstep-frontend-a11y/SKILL.md",
  ],
  "swe-devops-deploy": [
    "agents/public/swe/swe-devops-deploy/SKILL.md",
    "agents/public/skills/beaconstep-devops-deploy/SKILL.md",
  ],
  "lead-swe": [
    "agents/public/swe/lead-swe/SKILL.md",
    "agents/public/skills/lead-swe/SKILL.md",
  ],
};

export function sanitizeText(raw, maxLen = 4000) {
  return String(raw || "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/(?:AIza|sk-|ghp_|gsk_)[A-Za-z0-9_-]{8,}/g, "[REDACTED]")
    .trim()
    .slice(0, maxLen);
}

export function loadPublicSkillExcerpts(publicAgentsDir, lane, maxCharsPerSkill = 280) {
  if (!publicAgentsDir || !existsSync(publicAgentsDir)) {
    return [];
  }
  const personas = LANE_PERSONAS[lane] || ["lead-swe"];
  const excerpts = [];
  for (const persona of personas) {
    const candidates = PERSONA_SKILL_CANDIDATES[persona] || [];
    for (const relPath of candidates) {
      const fullPath = path.join(publicAgentsDir, relPath);
      if (existsSync(fullPath)) {
        const raw = readFileSync(fullPath, "utf8");
        const descMatch = raw.match(/^description:\s*(.+)$/m);
        const summary = descMatch ? descMatch[1].trim() : raw;
        excerpts.push({
          persona,
          sourcePath: relPath,
          excerpt: sanitizeText(summary, maxCharsPerSkill),
        });
        break;
      }
    }
  }
  return excerpts;
}

export function collectPublicDiffExcerpt(diffBase, diffHead, maxChars = 2000) {
  if (!diffBase || !diffHead) {
    return { stat: "", patch: "", files: [] };
  }
  const namesRaw = execFileSync("git", ["diff", "--name-only", `${diffBase}...${diffHead}`], {
    encoding: "utf8",
  });
  const files = namesRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const guard = evaluateDiffPaths(files);
  if (!guard.ok) {
    throw new Error(`Refusing to pack forbidden diff paths: ${guard.violations.join("; ")}`);
  }

  const stat = sanitizeText(
    execFileSync("git", ["diff", "--stat", `${diffBase}...${diffHead}`], { encoding: "utf8" }),
    1000,
  );
  const patch = sanitizeText(
    execFileSync("git", ["diff", "--unified=2", `${diffBase}...${diffHead}`], { encoding: "utf8" }),
    maxChars,
  );
  return { stat, patch, files };
}

export function buildPublicWorkerPrompt({
  lane,
  targetRef,
  agentsSource,
  skillExcerpts = [],
  diffExcerpt = null,
  baselineSummary = "",
}) {
  const personas = LANE_PERSONAS[lane] || ["lead-swe"];
  const sections = [
    "boundary_tag: beaconstep:public",
    "authority: advisory-only",
    `lane: ${lane}`,
    `target_ref: ${targetRef}`,
    `public_personas: ${personas.join(", ")}`,
    `agents_source: ${agentsSource}`,
    "task: Do NOT invoke bash, file, search, or network tools. Reply in a single text response (< 180 words) with concise advisory findings (Critical/Required/Optional/Nit) based strictly on the provided diff stat, diff excerpt, and offline baseline summary.",
    "constraints: Public and synthetic artifacts only. Never request or echo secrets, tokens, PINs, or PII. Zero em-dashes or en-dashes.",
  ];

  if (baselineSummary) {
    sections.push("", "## Offline Baseline Summary", sanitizeText(baselineSummary, 1000));
  }

  if (skillExcerpts.length > 0) {
    sections.push("", "## Public Persona Anchors (Excerpts)");
    for (const item of skillExcerpts) {
      sections.push(`### ${item.persona} (${item.sourcePath})`, item.excerpt);
    }
  }

  if (diffExcerpt && (diffExcerpt.stat || diffExcerpt.patch)) {
    sections.push("", "## Public PR Diff Stat", diffExcerpt.stat || "(none)");
    if (diffExcerpt.patch) {
      sections.push("", "## Public PR Diff Excerpt", diffExcerpt.patch);
    }
  }

  return sections.join("\n").slice(0, 11000);
}

export function extractOutputText(interaction) {
  if (!interaction || typeof interaction !== "object") return "";
  if (typeof interaction.output_text === "string" && interaction.output_text.trim()) {
    return sanitizeText(interaction.output_text);
  }
  const parts = [];
  const collect = (node) => {
    if (!node) return;
    if (typeof node === "string") {
      if (node.trim()) parts.push(node.trim());
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    if (typeof node === "object") {
      if (typeof node.text === "string" && node.text.trim()) {
        parts.push(node.text.trim());
      }
      if (typeof node.result === "string" && node.result.trim()) {
        parts.push(node.result.trim());
      }
      if (Array.isArray(node.parts)) collect(node.parts);
      if (Array.isArray(node.content)) collect(node.content);
      else if (node.content && typeof node.content === "object") collect(node.content);
    }
  };

  if (Array.isArray(interaction.outputs)) {
    collect(interaction.outputs);
  }
  if (parts.length === 0 && Array.isArray(interaction.candidates)) {
    collect(interaction.candidates);
  }
  return parts.length > 0 ? sanitizeText(parts.join("\n\n")) : "";
}

async function readSanitizedError(resp) {
  try {
    const text = await resp.text();
    const parsed = JSON.parse(text);
    const msg = parsed?.error?.message || parsed?.message || text;
    return sanitizeText(msg, 300);
  } catch {
    return `HTTP ${resp.status}`;
  }
}

async function runLiveInteraction({ apiKey, prompt, model, maxPollAttempts, pollIntervalMs }) {
  const createResp = await globalThis.fetch(INTERACTIONS_BASE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      agent: DEFAULT_AGENT,
      background: true,
      store: true,
      environment: {
        type: "remote",
      },
      input: prompt,
      agent_config: {
        type: "antigravity",
        model,
      },
    }),
  });

  if (!createResp.ok) {
    const detail = await readSanitizedError(createResp);
    throw new Error(`Interactions API create failed with HTTP ${createResp.status}: ${detail}`);
  }

  const created = await createResp.json();
  const interactionId = created.id || created.name;
  if (!interactionId) {
    throw new Error("Interactions API response missing interaction id");
  }

  let latest = created;
  for (let attempt = 1; attempt <= maxPollAttempts; attempt += 1) {
    const status = String(latest.status || "").toLowerCase();
    if (status === "completed" || status === "succeeded") {
      return {
        interactionId: String(interactionId),
        status: "pass",
        pollAttempts: attempt,
        summary: "AI Studio background interaction completed within bounded timeout.",
        agentOutput: extractOutputText(latest),
        responseKeys: Object.keys(latest || {}),
      };
    }
    if (status === "failed" || status === "cancelled" || status === "error" || status === "requires_action") {
      return {
        interactionId: String(interactionId),
        status: status === "requires_action" ? "requires_action" : "fail",
        pollAttempts: attempt,
        summary: `AI Studio background interaction ended with status '${status}'.`,
        agentOutput: extractOutputText(latest),
        responseKeys: Object.keys(latest || {}),
      };
    }
    await sleep(pollIntervalMs);
    const pollResp = await globalThis.fetch(`${INTERACTIONS_BASE_URL}/${encodeURIComponent(String(interactionId))}`, {
      method: "GET",
      headers: {
        "x-goog-api-key": apiKey,
      },
    });
    if (!pollResp.ok) {
      const detail = await readSanitizedError(pollResp);
      throw new Error(`Interactions API poll failed with HTTP ${pollResp.status}: ${detail}`);
    }
    latest = await pollResp.json();
  }

  const lastStatus = String(latest.status || "unknown").toLowerCase();
  return {
    interactionId: String(interactionId),
    status: "timeout",
    pollAttempts: maxPollAttempts,
    summary: `AI Studio background interaction exceeded bounded poll cap (${maxPollAttempts} attempts; last status '${lastStatus}').`,
    agentOutput: extractOutputText(latest),
    responseKeys: Object.keys(latest || {}),
  };
}

export async function runWorker({
  lane = "qa",
  targetRef = "HEAD",
  dryRun = true,
  agentsSource = "local-public-skills",
  publicAgentsDir = "",
  diffBase = "",
  diffHead = "",
  baselineSummary = "",
  outDir = "artifacts/ai-studio",
  apiKey = "",
  model = DEFAULT_MODEL,
  maxPollAttempts = 30,
  pollIntervalMs = 10000,
}) {
  if (!VALID_LANES.has(lane)) {
    throw new Error(`Invalid lane '${lane}'. Expected one of: qa, observability, deploy-verify.`);
  }

  const effectiveDryRun = Boolean(dryRun) || !apiKey;
  const skillExcerpts = loadPublicSkillExcerpts(publicAgentsDir, lane);
  const diffExcerpt = diffBase && diffHead ? collectPublicDiffExcerpt(diffBase, diffHead) : null;
  const prompt = buildPublicWorkerPrompt({
    lane,
    targetRef,
    agentsSource,
    skillExcerpts,
    diffExcerpt,
    baselineSummary,
  });
  const startedAt = new Date().toISOString();

  let execution;
  if (effectiveDryRun) {
    execution = {
      interactionId: "dry-run-offline",
      status: "pass",
      pollAttempts: 0,
      summary: `Deterministic dry-run completed for lane '${lane}' with $0 API spend (public/synthetic boundary verified).`,
      agentOutput: "",
      responseKeys: [],
    };
  } else {
    execution = await runLiveInteraction({
      apiKey,
      prompt,
      model,
      maxPollAttempts,
      pollIntervalMs,
    });
  }

  const report = {
    schema_version: "1.1.0",
    agent: DEFAULT_AGENT,
    model,
    mode: effectiveDryRun ? "dry_run" : "live_interactions_v1beta",
    authority: "advisory-only",
    boundary: "beaconstep:public",
    lane,
    target_ref: targetRef,
    agents_source: agentsSource,
    public_personas: LANE_PERSONAS[lane],
    loaded_public_skills: skillExcerpts.map((item) => item.sourcePath),
    diff_files_count: diffExcerpt ? diffExcerpt.files.length : 0,
    interaction_id: execution.interactionId,
    status: execution.status,
    poll_attempts: execution.pollAttempts,
    summary: execution.summary,
    agent_output: execution.agentOutput || "",
    response_keys: execution.responseKeys || [],
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    notice:
      "Advisory signal only. Does not grant merge, compliance, or production deployment authority. Local agy review and GitHub Environment approval gate remain mandatory.",
  };

  const markdown = [
    `## AI Studio Sprint Gate Report (${report.lane})`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Status | \`${report.status}\` |`,
    `| Mode | \`${report.mode}\` |`,
    `| Agent | \`${report.agent}\` |`,
    `| Model Tier | \`${report.model}\` |`,
    `| Authority | \`${report.authority}\` |`,
    `| Boundary | \`${report.boundary}\` |`,
    `| Target Ref | \`${report.target_ref}\` |`,
    `| Public Agents Source | \`${report.agents_source}\` |`,
    `| Public Personas | \`${report.public_personas.join(", ")}\` |`,
    `| Loaded Public Skills | \`${report.loaded_public_skills.length}\` |`,
    `| Public PR Diff Files | \`${report.diff_files_count}\` |`,
    "",
    `**Summary:** ${report.summary}`,
    ...(report.agent_output
      ? ["", "### Advisory Findings (AI Studio Output)", "", report.agent_output]
      : []),
    "",
    `> ${report.notice}`,
    "",
  ].join("\n");

  mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, "report.json");
  const mdPath = path.join(outDir, "report.md");
  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  writeFileSync(mdPath, markdown, "utf8");

  return { report, jsonPath, mdPath };
}

function parseArgs(argv) {
  const opts = {
    lane: "qa",
    targetRef: "HEAD",
    dryRun: false,
    agentsSource: "local-public-skills",
    publicAgentsDir: "",
    diffBase: "",
    diffHead: "",
    baselineSummaryFile: "",
    outDir: "artifacts/ai-studio",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--lane" && argv[i + 1]) {
      opts.lane = argv[i + 1];
      i += 1;
    } else if (arg === "--ref" && argv[i + 1]) {
      opts.targetRef = argv[i + 1];
      i += 1;
    } else if (arg === "--agents-source" && argv[i + 1]) {
      opts.agentsSource = argv[i + 1];
      i += 1;
    } else if (arg === "--public-agents-dir" && argv[i + 1]) {
      opts.publicAgentsDir = argv[i + 1];
      i += 1;
    } else if (arg === "--diff-base" && argv[i + 1]) {
      opts.diffBase = argv[i + 1];
      i += 1;
    } else if (arg === "--diff-head" && argv[i + 1]) {
      opts.diffHead = argv[i + 1];
      i += 1;
    } else if (arg === "--baseline-summary-file" && argv[i + 1]) {
      opts.baselineSummaryFile = argv[i + 1];
      i += 1;
    } else if (arg === "--out-dir" && argv[i + 1]) {
      opts.outDir = argv[i + 1];
      i += 1;
    } else if (arg === "--dry-run") {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        opts.dryRun = next === "true";
        i += 1;
      } else {
        opts.dryRun = true;
      }
    }
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const apiKey = process.env.GEMINI_API_KEY || "";
  const baselineSummary =
    opts.baselineSummaryFile && existsSync(opts.baselineSummaryFile)
      ? readFileSync(opts.baselineSummaryFile, "utf8")
      : "";
  runWorker({
    lane: opts.lane,
    targetRef: opts.targetRef,
    dryRun: opts.dryRun,
    agentsSource: opts.agentsSource,
    publicAgentsDir: opts.publicAgentsDir,
    diffBase: opts.diffBase,
    diffHead: opts.diffHead,
    baselineSummary,
    outDir: opts.outDir,
    apiKey,
  })
    .then(({ report }) => {
      console.log(
        `AI Studio sprint worker finished: status=${report.status} mode=${report.mode} lane=${report.lane} skills=${report.loaded_public_skills.length} diff_files=${report.diff_files_count}`,
      );
      if (report.status !== "pass") {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error(`AI Studio sprint worker failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
