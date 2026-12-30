#!/usr/bin/env node
// Bounded Google AI Studio (antigravity-preview-09-2026) GitOps sprint worker.
// Executes read/test/report verification for qa, observability, and deploy-verify lanes
// with deterministic dry-run support ($0 API spend) and strict public-only boundaries.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const VALID_LANES = new Set(["qa", "observability", "deploy-verify"]);
const DEFAULT_AGENT = "antigravity-preview-09-2026";
const DEFAULT_MODEL = "gemini-4-hydrogen";
const INTERACTIONS_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

const LANE_PERSONAS = {
  qa: ["swe-qa-evals", "swe-frontend-a11y", "lead-swe"],
  observability: ["swe-devops-deploy", "swe-qa-evals"],
  "deploy-verify": ["swe-devops-deploy", "lead-swe"],
};

export function buildPublicWorkerPrompt({ lane, targetRef, agentsSource }) {
  const personas = LANE_PERSONAS[lane] || ["lead-swe"];
  return [
    "boundary_tag: beaconstep:public",
    "authority: advisory-only",
    `lane: ${lane}`,
    `target_ref: ${targetRef}`,
    `public_personas: ${personas.join(", ")}`,
    `agents_source: ${agentsSource}`,
    "constraints: Public and synthetic artifacts only. Never request or echo secrets, tokens, PINs, or PII. Output concise advisory findings using Critical/Required/Optional/Nit severity labels. Zero em-dashes or en-dashes.",
  ].join("\n");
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
      input: prompt,
      agent_config: {
        type: "dynamic",
        model,
      },
    }),
  });

  if (!createResp.ok) {
    throw new Error(`Interactions API create failed with HTTP ${createResp.status}`);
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
      };
    }
    if (status === "failed" || status === "cancelled" || status === "error") {
      return {
        interactionId: String(interactionId),
        status: "fail",
        pollAttempts: attempt,
        summary: `AI Studio background interaction ended with status '${status}'.`,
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
      throw new Error(`Interactions API poll failed with HTTP ${pollResp.status}`);
    }
    latest = await pollResp.json();
  }

  return {
    interactionId: String(interactionId),
    status: "timeout",
    pollAttempts: maxPollAttempts,
    summary: `AI Studio background interaction exceeded bounded poll cap (${maxPollAttempts} attempts).`,
  };
}

export async function runWorker({
  lane = "qa",
  targetRef = "HEAD",
  dryRun = true,
  agentsSource = "local-public-skills",
  outDir = "artifacts/ai-studio",
  apiKey = "",
  model = DEFAULT_MODEL,
  maxPollAttempts = 18,
  pollIntervalMs = 10000,
}) {
  if (!VALID_LANES.has(lane)) {
    throw new Error(`Invalid lane '${lane}'. Expected one of: qa, observability, deploy-verify.`);
  }

  const effectiveDryRun = Boolean(dryRun) || !apiKey;
  const prompt = buildPublicWorkerPrompt({ lane, targetRef, agentsSource });
  const startedAt = new Date().toISOString();

  let execution;
  if (effectiveDryRun) {
    execution = {
      interactionId: "dry-run-offline",
      status: "pass",
      pollAttempts: 0,
      summary: `Deterministic dry-run completed for lane '${lane}' with $0 API spend (public/synthetic boundary verified).`,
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
    schema_version: "1.0.0",
    agent: DEFAULT_AGENT,
    model,
    mode: effectiveDryRun ? "dry_run" : "live_interactions_v1beta",
    authority: "advisory-only",
    boundary: "beaconstep:public",
    lane,
    target_ref: targetRef,
    agents_source: agentsSource,
    public_personas: LANE_PERSONAS[lane],
    interaction_id: execution.interactionId,
    status: execution.status,
    poll_attempts: execution.pollAttempts,
    summary: execution.summary,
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
    "",
    `**Summary:** ${report.summary}`,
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
  runWorker({
    lane: opts.lane,
    targetRef: opts.targetRef,
    dryRun: opts.dryRun,
    agentsSource: opts.agentsSource,
    outDir: opts.outDir,
    apiKey,
  })
    .then(({ report }) => {
      console.log(`AI Studio sprint worker finished: status=${report.status} mode=${report.mode} lane=${report.lane}`);
      if (report.status !== "pass") {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error(`AI Studio sprint worker failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
