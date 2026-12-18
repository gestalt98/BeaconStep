#!/usr/bin/env node
/**
 * BeaconStep Quota & Presidio Health Checker (S1-DEVOPS-03)
 *
 * Reads `config/quota-limits.json` and a `--fixture <path>` usage snapshot.
 * Emits strictly PII-free per-service status reports:
 *   - OK (< 50%)
 *   - WARN_50 (>= 50%)
 *   - INFRA_ALERT_70 (>= 70% for infra/telephony services)
 *   - WARN_80_COMPACT (>= 80%)
 *   - HARD_STOP_95 (>= 95%)
 *   - WARN_FAIL_CLOSED (Presidio fail-closed >= 0.5% and < 2.0%)
 *   - HARD_STOP_FAIL_CLOSED (Presidio fail-closed >= 2.0%)
 *
 * Exits 0 when all enabled services are < 95% and Presidio fail-closed < 2.0%.
 * Exits 1 when any enabled service is >= 95% or Presidio fail-closed >= 2.0%.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const INFRA_SERVICES = new Set([
  "twilio_voice",
  "livekit_build",
  "cloudflare_workers_free",
  "cloudflare_d1_free",
  "presidio_container",
]);

const PRESIDIO_HARD_STOP_FAIL_CLOSED_PCT = 2.0;

function parseArgs(argv) {
  let fixturePath = "";
  let configPath = path.resolve(process.cwd(), "config/quota-limits.json");

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--fixture" && i + 1 < argv.length) {
      fixturePath = argv[i + 1];
      i += 1;
    } else if (arg === "--config" && i + 1 < argv.length) {
      configPath = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }

  if (!fixturePath) {
    console.error("ERROR: Missing required --fixture <path> argument.");
    process.exit(1);
  }

  return {
    fixturePath: path.resolve(process.cwd(), fixturePath),
    configPath,
  };
}

function readJson(filePath, label) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`ERROR: Failed to read ${label} (${filePath}): ${message}`);
    process.exit(1);
  }
}

function ratioPct(used, limit) {
  if (typeof used !== "number" || typeof limit !== "number" || limit <= 0) {
    return null;
  }
  return (used / limit) * 100;
}

function computeServiceUsagePct(serviceName, svcConfig, usage) {
  const candidates = [];

  if (typeof usage.usagePct === "number") {
    candidates.push(usage.usagePct);
  }

  if (serviceName === "gemini_free" || serviceName === "groq_free") {
    candidates.push(ratioPct(usage.dailyRequests, svcConfig.dailyRequestsLimit));
    candidates.push(ratioPct(usage.rpm, svcConfig.rpmLimit));
  } else if (serviceName === "twilio_voice") {
    candidates.push(ratioPct(usage.minutesUsed, svcConfig.trialMinutesLimit));
  } else if (serviceName === "livekit_build") {
    candidates.push(ratioPct(usage.minutesUsed, svcConfig.localInboundMinutesLimit));
  } else if (serviceName === "deepgram") {
    candidates.push(ratioPct(usage.creditUsedUsd, svcConfig.signupCreditUsd));
  } else if (serviceName === "cloudflare_workers_free") {
    candidates.push(ratioPct(usage.dailyRequests, svcConfig.dailyRequestsLimit));
  } else if (serviceName === "cloudflare_d1_free") {
    candidates.push(ratioPct(usage.dailyRowReads, svcConfig.dailyRowReadsLimit));
    candidates.push(ratioPct(usage.dailyRowWrites, svcConfig.dailyRowWritesLimit));
    candidates.push(ratioPct(usage.storageGb, svcConfig.storageGbLimit));
  } else if (serviceName === "presidio_container") {
    candidates.push(ratioPct(usage.memoryMb, svcConfig.maxMemoryMb));
  }

  const valid = candidates.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (valid.length === 0) {
    return 0;
  }
  return Math.max(...valid);
}

function classifyQuotaStatus(serviceName, pct, svcConfig, globalThresholds) {
  const warningPct = svcConfig.warningPct ?? globalThresholds.llmWarningPct ?? 50;
  const infraAlertPct = svcConfig.infraAlertPct ?? globalThresholds.infraAlertPct ?? 70;
  const compactPct = svcConfig.compactPct ?? globalThresholds.llmCompactModePct ?? 80;
  const hardStopPct = svcConfig.hardStopPct ?? globalThresholds.llmHardStopPct ?? 95;
  const isInfra = INFRA_SERVICES.has(serviceName) || typeof svcConfig.infraAlertPct === "number";

  if (pct >= hardStopPct) {
    return { status: "HARD_STOP_95", hardStop: true, warning: true };
  }
  if (pct >= compactPct) {
    return { status: "WARN_80_COMPACT", hardStop: false, warning: true };
  }
  if (isInfra && pct >= infraAlertPct) {
    return { status: "INFRA_ALERT_70", hardStop: false, warning: true };
  }
  if (pct >= warningPct) {
    return { status: "WARN_50", hardStop: false, warning: true };
  }
  return { status: "OK", hardStop: false, warning: false };
}

function evaluatePresidio(svcConfig, usage, globalThresholds) {
  const failClosedAlertPct = svcConfig.failClosedAlertPct ?? 0.5;
  const failClosedPct = typeof usage.failClosedPct === "number" ? usage.failClosedPct : 0;
  const memPct = computeServiceUsagePct("presidio_container", svcConfig, usage);

  if (failClosedPct >= PRESIDIO_HARD_STOP_FAIL_CLOSED_PCT) {
    return {
      pct: memPct,
      failClosedPct,
      status: "HARD_STOP_FAIL_CLOSED",
      hardStop: true,
      warning: true,
    };
  }
  if (memPct >= (globalThresholds.llmHardStopPct ?? 95)) {
    return {
      pct: memPct,
      failClosedPct,
      status: "HARD_STOP_95",
      hardStop: true,
      warning: true,
    };
  }
  if (failClosedPct >= failClosedAlertPct) {
    return {
      pct: memPct,
      failClosedPct,
      status: "WARN_FAIL_CLOSED",
      hardStop: false,
      warning: true,
    };
  }
  const quotaCheck = classifyQuotaStatus("presidio_container", memPct, svcConfig, globalThresholds);
  return {
    pct: memPct,
    failClosedPct,
    status: quotaCheck.status,
    hardStop: quotaCheck.hardStop,
    warning: quotaCheck.warning,
  };
}

function main() {
  const { fixturePath, configPath } = parseArgs(process.argv.slice(2));
  const config = readJson(configPath, "quota config");
  const fixture = readJson(fixturePath, "usage fixture");

  const globalThresholds = config.thresholds ?? {};
  const servicesConfig = config.services ?? {};
  const fixtureServices = fixture.services ?? {};

  let hasHardStop = false;
  let warningCount = 0;

  console.log(`Quota health check (policy v${config.version ?? "unknown"}, fixture=${path.basename(fixturePath)})`);

  for (const [serviceName, svcConfig] of Object.entries(servicesConfig)) {
    if (!svcConfig.enabled) {
      continue;
    }

    const usage = fixtureServices[serviceName] ?? {};
    if (serviceName === "presidio_container") {
      const res = evaluatePresidio(svcConfig, usage, globalThresholds);
      if (res.hardStop) {
        hasHardStop = true;
      } else if (res.warning) {
        warningCount += 1;
      }
      const line = `  ${serviceName}: usage=${res.pct.toFixed(1)}% fail_closed=${res.failClosedPct.toFixed(2)}% status=${res.status}`;
      if (res.hardStop) {
        console.error(`HARD_STOP: ${line.trim()}`);
      } else if (res.warning) {
        console.warn(`WARNING: ${line.trim()}`);
      } else {
        console.log(line);
      }
      continue;
    }

    const pct = computeServiceUsagePct(serviceName, svcConfig, usage);
    const result = classifyQuotaStatus(serviceName, pct, svcConfig, globalThresholds);
    if (result.hardStop) {
      hasHardStop = true;
    } else if (result.warning) {
      warningCount += 1;
    }

    const line = `  ${serviceName}: usage=${pct.toFixed(1)}% status=${result.status}`;
    if (result.hardStop) {
      console.error(`HARD_STOP: ${line.trim()}`);
    } else if (result.warning) {
      console.warn(`WARNING: ${line.trim()}`);
    } else {
      console.log(line);
    }
  }

  if (hasHardStop) {
    console.error("RESULT: FAIL (hard stop threshold reached; trigger static IVR rollback).");
    process.exit(1);
  }

  if (warningCount > 0) {
    console.warn(`RESULT: PASS_WITH_WARNINGS (${warningCount} service warning(s) active).`);
  } else {
    console.log("RESULT: PASS (all enabled services healthy).");
  }
  process.exit(0);
}

main();
