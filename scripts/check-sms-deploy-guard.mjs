#!/usr/bin/env node
// Fail-closed SMS deployment guard (S8-SMS-02, #246, Ruling S8-1).
// Ensures:
// 1. Plaintext PILOT_INBOUND_DID is never committed in wrangler.toml [vars] (must be a runtime secret).
// 2. When SMS_ENABLED="true" for the target environment, both PILOT_INBOUND_DID and TWILIO_FROM_NUMBER
//    are provisioned in Cloudflare Worker secrets (and valid E.164, non-TBD, non-Legal-Aid if values are provided).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BLOCKED_LEGAL_AID_DIDS = new Set([
  "+17075421290",
  "+17078434432",
  "+17073405610",
]);

const US_E164_RE = /^\+1[2-9]\d{9}$/;

export function isValidPilotDid(raw) {
  const cleaned = String(raw ?? "").trim();
  if (!US_E164_RE.test(cleaned)) {
    return false;
  }
  if (BLOCKED_LEGAL_AID_DIDS.has(cleaned)) {
    return false;
  }
  return true;
}

export function parseWranglerSmsConfig(tomlText, targetEnv) {
  let currentSection = "";
  let smsEnabled = false;
  let plaintextPilotDidInVars = false;
  const targetSection = targetEnv === "staging" ? "env.staging.vars" : "vars";

  for (const rawLine of tomlText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const sectionMatch = line.match(/^\[([^\]]+)\]$/);
    if (sectionMatch && sectionMatch[1]) {
      currentSection = sectionMatch[1].trim();
      continue;
    }
    if (currentSection === "vars" || currentSection === "env.staging.vars") {
      if (/^PILOT_INBOUND_DID\s*=/.test(line)) {
        plaintextPilotDidInVars = true;
      }
    }
    if (currentSection === targetSection) {
      const smsMatch = line.match(/^SMS_ENABLED\s*=\s*"([^"]*)"/);
      if (smsMatch && smsMatch[1] !== undefined) {
        smsEnabled = smsMatch[1].trim() === "true";
      }
    }
  }

  return { smsEnabled, plaintextPilotDidInVars };
}

export function evaluateSmsDeployGuard(options) {
  const errors = [];
  const parsed = parseWranglerSmsConfig(options.tomlText, options.targetEnv);

  if (parsed.plaintextPilotDidInVars) {
    errors.push(
      "Ruling S8-1 violation: PILOT_INBOUND_DID must not be committed in wrangler.toml [vars]; provision it as a Worker runtime secret.",
    );
  }

  if (parsed.smsEnabled && options.requireProvisionedSecrets !== false) {
    const secretSet = new Set(options.provisionedSecretNames ?? []);
    if (!secretSet.has("PILOT_INBOUND_DID")) {
      errors.push(
        `SMS_ENABLED="true" on ${options.targetEnv} requires Worker secret PILOT_INBOUND_DID to be provisioned.`,
      );
    }
    if (!secretSet.has("TWILIO_FROM_NUMBER")) {
      errors.push(
        `SMS_ENABLED="true" on ${options.targetEnv} requires Worker secret TWILIO_FROM_NUMBER to be provisioned.`,
      );
    }
  }

  if (parsed.smsEnabled && options.envValues) {
    if (
      options.envValues.PILOT_INBOUND_DID !== undefined &&
      !isValidPilotDid(options.envValues.PILOT_INBOUND_DID)
    ) {
      errors.push(
        "PILOT_INBOUND_DID must be a valid US E.164 number (+1XXXXXXXXXX) and not a Legal Aid intake line.",
      );
    }
    if (
      options.envValues.TWILIO_FROM_NUMBER !== undefined &&
      !isValidPilotDid(options.envValues.TWILIO_FROM_NUMBER)
    ) {
      errors.push(
        "TWILIO_FROM_NUMBER must be a valid US E.164 number (+1XXXXXXXXXX) and not a Legal Aid intake line.",
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

function runCli() {
  const args = process.argv.slice(2);
  let targetEnv = "production";
  let tomlPath = path.resolve(process.cwd(), "wrangler.toml");
  let secretsJsonPath = null;
  let dryRun = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--env" && args[i + 1]) {
      const val = args[i + 1];
      if (val !== "production" && val !== "staging") {
        throw new Error(`Unsupported --env value: ${val}`);
      }
      targetEnv = val;
      i += 1;
    } else if (arg === "--toml" && args[i + 1]) {
      tomlPath = path.resolve(process.cwd(), args[i + 1]);
      i += 1;
    } else if (arg === "--secrets-json" && args[i + 1]) {
      secretsJsonPath = path.resolve(process.cwd(), args[i + 1]);
      i += 1;
    } else if (arg === "--dry-run") {
      dryRun = true;
    }
  }

  const tomlText = fs.readFileSync(tomlPath, "utf8");
  let provisionedSecretNames = [];
  if (secretsJsonPath) {
    const raw = JSON.parse(fs.readFileSync(secretsJsonPath, "utf8"));
    if (Array.isArray(raw)) {
      provisionedSecretNames = raw
        .map((entry) =>
          entry && typeof entry === "object" && "name" in entry ? String(entry.name) : "",
        )
        .filter(Boolean);
    }
  }

  const result = evaluateSmsDeployGuard({
    tomlText,
    targetEnv,
    provisionedSecretNames,
    requireProvisionedSecrets: !dryRun,
  });

  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`ERROR: ${err}`);
    }
    process.exit(1);
  }

  const parsed = parseWranglerSmsConfig(tomlText, targetEnv);
  console.log(
    `SMS deploy guard PASSED (env=${targetEnv}, sms_enabled=${parsed.smsEnabled}, dry_run=${dryRun}).`,
  );
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runCli();
}
