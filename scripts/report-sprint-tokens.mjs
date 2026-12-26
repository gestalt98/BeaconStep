#!/usr/bin/env node
// BeaconStep $0 Offline Sprint Token-Burn & Story-Point Calibration Reporter
// (S5-DEVOPS-02, #155, covenants.md v1.3, gitops-policy.md v1.3)
// Reads local transcript JSONL files passed via CLI flags (zero hardcoded paths)
// and emits strictly numeric, sanitized telemetry (zero raw prompts, PII, or secrets).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function num(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function analyzeTranscriptLines(lines, options = {}) {
  let turns = 0;
  let coordinatorTurns = 0;
  let subagentTurns = 0;
  let coordinatorTokens = 0;
  let subagentTokens = 0;
  let cacheReadTokens = 0;
  let freshInputTokens = 0;
  let outputTokens = 0;
  let peakContext = 0;
  let totalContext = 0;
  let compactions = 0;
  const modelMix = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    if (obj.event === "compaction" || obj.type === "compaction") {
      compactions += 1;
      continue;
    }

    const usage = obj.usage ?? obj.token_usage ?? obj;
    const cacheRead = num(usage.cache_read_tokens ?? usage.cached_input_tokens ?? usage.cacheReadTokens);
    const freshIn = num(usage.fresh_input_tokens ?? usage.input_tokens ?? usage.prompt_tokens);
    const out = num(usage.output_tokens ?? usage.completion_tokens ?? usage.outputTokens);
    const turnTotal = cacheRead + freshIn + out;
    if (turnTotal === 0) continue;

    turns += 1;
    cacheReadTokens += cacheRead;
    freshInputTokens += freshIn;
    outputTokens += out;

    const contextTokens = num(usage.context_tokens) || cacheRead + freshIn;
    totalContext += contextTokens;
    if (contextTokens > peakContext) {
      peakContext = contextTokens;
    }

    const role = obj.agent_role === "subagent" || obj.is_subagent === true ? "subagent" : "coordinator";
    if (role === "subagent") {
      subagentTurns += 1;
      subagentTokens += turnTotal;
    } else {
      coordinatorTurns += 1;
      coordinatorTokens += turnTotal;
    }

    const model = typeof obj.model === "string" && obj.model.trim() ? obj.model.trim().slice(0, 64) : "unknown";
    modelMix[model] = (modelMix[model] ?? 0) + turnTotal;
  }

  const totalTokens = cacheReadTokens + freshInputTokens + outputTokens;
  const uncachedTokens = freshInputTokens + outputTokens;
  const totalInput = cacheReadTokens + freshInputTokens;
  const cacheHitPct = totalInput > 0 ? round2((cacheReadTokens / totalInput) * 100) : 0;
  const avgContextPerTurn = turns > 0 ? Math.round(totalContext / turns) : 0;

  const tasks = num(options.tasks);
  const points = num(options.points);
  const baselineTokensPerPoint = num(options.baselineTokensPerPoint);
  const history = Array.isArray(options.history) ? options.history.map(num).filter((n) => n > 0) : [];

  const totalTokensPerPoint = points > 0 ? Math.round(totalTokens / points) : null;
  const uncachedTokensPerPoint = points > 0 ? Math.round(uncachedTokens / points) : null;

  const trailingWindow = totalTokensPerPoint !== null ? [...history, totalTokensPerPoint].slice(-3) : history.slice(-3);
  const rollingTokensPerPoint =
    trailingWindow.length > 0
      ? Math.round(trailingWindow.reduce((sum, v) => sum + v, 0) / trailingWindow.length)
      : null;

  const issuesInput = Array.isArray(options.issues) ? options.issues : [];
  const totalIssuePoints = issuesInput.reduce((s, item) => s + num(item.points), 0);
  const predictedVsActual = issuesInput.map((item) => {
    const pts = num(item.points);
    const predicted =
      baselineTokensPerPoint > 0
        ? Math.round(pts * baselineTokensPerPoint)
        : rollingTokensPerPoint !== null
          ? Math.round(pts * rollingTokensPerPoint)
          : 0;
    const directActual = num(item.actual_tokens);
    const actual =
      directActual > 0
        ? directActual
        : totalIssuePoints > 0
          ? Math.round((pts / totalIssuePoints) * totalTokens)
          : 0;
    const ratio = predicted > 0 ? round2(actual / predicted) : null;
    return {
      issue: String(item.issue ?? "unknown").slice(0, 32),
      points: pts,
      predicted_tokens: predicted,
      actual_tokens: actual,
      attribution: directActual > 0 ? "direct" : "prorated",
      ratio,
      outlier_gt_2x: ratio !== null ? ratio > 2.0 : false,
    };
  });

  return {
    turns,
    total_tokens: totalTokens,
    cache_read_tokens: cacheReadTokens,
    fresh_input_tokens: freshInputTokens,
    output_tokens: outputTokens,
    uncached_tokens: uncachedTokens,
    cache_hit_pct: cacheHitPct,
    coordinator: { turns: coordinatorTurns, tokens: coordinatorTokens },
    subagent: { turns: subagentTurns, tokens: subagentTokens },
    peak_context: peakContext,
    avg_context_per_turn: avgContextPerTurn,
    compactions,
    model_mix: modelMix,
    tasks_completed: tasks,
    points_completed: points,
    tokens_per_task: tasks > 0 ? Math.round(totalTokens / tasks) : null,
    uncached_per_task: tasks > 0 ? Math.round(uncachedTokens / tasks) : null,
    tokens_per_story_point: {
      total: totalTokensPerPoint,
      uncached: uncachedTokensPerPoint,
    },
    rolling_tokens_per_point: rollingTokensPerPoint,
    predicted_vs_actual: predictedVsActual,
  };
}

export function formatMarkdownReport(summary) {
  const lines = [
    "# Sprint Token-Burn & Story-Point Calibration Report (Sanitized)",
    "",
    "| Metric | Value |",
    "| :--- | ---: |",
    `| Turns | ${summary.turns} |`,
    `| Total Tokens | ${summary.total_tokens} |`,
    `| Cache Read Tokens | ${summary.cache_read_tokens} |`,
    `| Fresh Input Tokens | ${summary.fresh_input_tokens} |`,
    `| Output Tokens | ${summary.output_tokens} |`,
    `| Uncached Burn | ${summary.uncached_tokens} |`,
    `| Cache Hit % | ${summary.cache_hit_pct}% |`,
    `| Coordinator Tokens (Turns) | ${summary.coordinator.tokens} (${summary.coordinator.turns}) |`,
    `| Subagent Tokens (Turns) | ${summary.subagent.tokens} (${summary.subagent.turns}) |`,
    `| Peak / Avg Context | ${summary.peak_context} / ${summary.avg_context_per_turn} |`,
    `| Compactions | ${summary.compactions} |`,
    `| Completed Points | ${summary.points_completed} |`,
    `| Total Tokens / Story Point | ${summary.tokens_per_story_point.total ?? "n/a"} |`,
    `| Uncached Tokens / Story Point | ${summary.tokens_per_story_point.uncached ?? "n/a"} |`,
    `| Trailing 3-Sprint Baseline (Tokens/Pt) | ${summary.rolling_tokens_per_point ?? "n/a"} |`,
  ];

  if (summary.predicted_vs_actual.length > 0) {
    lines.push(
      "",
      "## Predicted vs. Actual Token Cost",
      "",
      "| Issue | Pts | Predicted | Actual | Mode | Ratio | Outlier (>2x) |",
      "| :--- | :-: | ---: | ---: | :--- | ---: | :-: |",
    );
    for (const row of summary.predicted_vs_actual) {
      lines.push(
        `| ${row.issue} | ${row.points} | ${row.predicted_tokens} | ${row.actual_tokens} | ${row.attribution} | ${row.ratio ?? "n/a"} | ${row.outlier_gt_2x ? "FLAG" : "ok"} |`,
      );
    }
  }
  return lines.join("\n");
}

function parseArgs(argv) {
  const opts = {
    files: [],
    points: 0,
    tasks: 0,
    baselineTokensPerPoint: 0,
    history: [],
    issues: [],
    format: "md",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--files" && next) {
      opts.files = next.split(",").map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (arg === "--points" && next) {
      opts.points = Number(next);
      i += 1;
    } else if (arg === "--tasks" && next) {
      opts.tasks = Number(next);
      i += 1;
    } else if (arg === "--baseline" && next) {
      opts.baselineTokensPerPoint = Number(next);
      i += 1;
    } else if (arg === "--history" && next) {
      opts.history = next.split(",").map((s) => Number(s.trim())).filter(Number.isFinite);
      i += 1;
    } else if (arg === "--issues-json" && next) {
      opts.issues = JSON.parse(readFileSync(next, "utf8"));
      i += 1;
    } else if (arg === "--format" && next) {
      opts.format = next === "json" ? "json" : "md";
      i += 1;
    }
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.files.length === 0) {
    console.error(
      "Usage: node scripts/report-sprint-tokens.mjs --files a.jsonl[,b.jsonl] [--points N] [--tasks N] [--baseline N] [--history a,b] [--issues-json manifest.json] [--format md|json]",
    );
    process.exit(1);
  }
  const allLines = [];
  for (const f of opts.files) {
    allLines.push(...readFileSync(f, "utf8").split(/\r?\n/));
  }
  const summary = analyzeTranscriptLines(allLines, opts);
  console.log(opts.format === "json" ? JSON.stringify(summary, null, 2) : formatMarkdownReport(summary));
}
