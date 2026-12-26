#!/usr/bin/env node
// BeaconStep 3-Layer Prompt & D1 Resource Hygiene Gate (S5-QA-01, ADR-002, Ruling S5-1)
// Fails closed on unresolved [BRACKET_VARS] or forbidden runtime flag strings in .agents/skills/*.md
// and verifies migrations/0004_county_resources.sql structural & 7-domain seed integrity offline ($0).

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const FORBIDDEN_PLACEHOLDER_RE = /\[[A-Z][A-Z0-9_*]{2,}\]/g;
const FORBIDDEN_FLAG_RE = /\b(STATIC_IVR_ONLY|SMS_ENABLED|WARM_HANDOFF_ENABLED|ivr_only=)\b/g;
const ALLOWED_TOKENS = new Set(["[TOKEN_1]", "[REDACTED]"]);

const REQUIRED_DOMAINS = [
  "housing",
  "food",
  "medical",
  "human_services",
  "mental_health_crisis",
  "legal_aid",
  "court",
];

const VALID_STATUSES = new Set(["verified", "verify_before_live", "conflicting_sources"]);
const VALID_PHONE_RE =
  /^(?:911|988|\+1[0-9]{10}|\([0-9]{3}\) [0-9]{3}-[0-9]{4}|[0-9]{3}-[0-9]{3}-[0-9]{4}|TBD_VERIFY)$/;
const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export function scanSkillMarkdown(content, filePath) {
  const violations = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = i + 1;
    for (const match of line.matchAll(FORBIDDEN_PLACEHOLDER_RE)) {
      if (!ALLOWED_TOKENS.has(match[0])) {
        violations.push(`${filePath}:${lineNo}: unresolved placeholder ${match[0]}`);
      }
    }
    for (const match of line.matchAll(FORBIDDEN_FLAG_RE)) {
      violations.push(`${filePath}:${lineNo}: forbidden runtime flag ${match[0]} in skill Markdown`);
    }
  }
  return violations;
}

export function validateCountyResourcesMigration(sqlText) {
  const violations = [];
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(sqlText);
    const rows = sqlite
      .prepare(
        "SELECT id, county_code, domain, name_en, name_es, phone, hours_en, hours_es, verification_status, last_verified_date, crisis_priority FROM county_resources",
      )
      .all();

    if (rows.length === 0) {
      violations.push("county_resources migrations: seeded 0 rows");
      return violations;
    }

    const domains = new Set();
    for (const row of rows) {
      domains.add(String(row.domain));
      const status = String(row.verification_status);
      const phone = String(row.phone);
      const lastVerified = row.last_verified_date === null || row.last_verified_date === undefined
        ? null
        : String(row.last_verified_date);
      if (!VALID_STATUSES.has(status)) {
        violations.push(`county_resources(${row.id}): invalid verification_status '${status}'`);
      }
      if (!VALID_PHONE_RE.test(phone) || (status === "verified" && phone === "TBD_VERIFY")) {
        violations.push(`county_resources(${row.id}): invalid phone '${phone}' for status '${status}'`);
      }
      if (status === "verified" && (!lastVerified || !ISO_DATE_RE.test(lastVerified))) {
        violations.push(`county_resources(${row.id}): verified row requires YYYY-MM-DD last_verified_date`);
      }
      if (String(row.hours_en).length > 80 || String(row.hours_es).length > 80) {
        violations.push(`county_resources(${row.id}): hours exceed 80-char concise cap`);
      }
    }

    for (const required of REQUIRED_DOMAINS) {
      if (!domains.has(required)) {
        violations.push(`county_resources migrations: missing required domain '${required}'`);
      }
    }
  } catch (err) {
    violations.push(`county_resources migrations: SQL error: ${String(err)}`);
  } finally {
    sqlite.close();
  }
  return violations;
}

function collectMarkdownFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectMarkdownFiles(full));
    } else if (full.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

export function runThreeLayerCheck(repoRoot = process.cwd()) {
  const violations = [];
  const skillsDir = path.join(repoRoot, ".agents", "skills");
  const skillFiles = collectMarkdownFiles(skillsDir);
  for (const file of skillFiles) {
    const rel = path.relative(repoRoot, file);
    const content = readFileSync(file, "utf8");
    violations.push(...scanSkillMarkdown(content, rel));
  }

  const migrationsDir = path.join(repoRoot, "migrations");
  const resourceMigrations = readdirSync(migrationsDir)
    .filter((name) => /^00(?:0[4-9]|[1-9]\d)_.*\.sql$/.test(name))
    .sort();
  const combinedSql = resourceMigrations
    .map((name) => readFileSync(path.join(migrationsDir, name), "utf8"))
    .join("\n;\n");
  violations.push(...validateCountyResourcesMigration(combinedSql));

  return { filesScanned: skillFiles.length, migrationsChecked: resourceMigrations.length, violations };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { filesScanned, migrationsChecked, violations } = runThreeLayerCheck();
  if (violations.length > 0) {
    console.error("3-layer hygiene check FAILED:");
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
  console.log(
    `3-layer hygiene check PASSED (${filesScanned} skill files + ${migrationsChecked} county_resources migration(s) verified).`,
  );
}
