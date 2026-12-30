#!/usr/bin/env node
// Fail-closed path guard and public-only agent ingestion verifier for AI Studio GitOps runner.

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const FORBIDDEN_DIFF_PATTERNS = [
  { re: /(^|\/)agents\/private(\/|$)/, reason: "private agent overlay path (agents/private/)" },
  { re: /(^|\/)secrets(\/|$)/, reason: "secrets directory path (secrets/)" },
  { re: /(^|\/)\.env(\..+)?$/, reason: "dotenv file (.env*)", allowBasename: ".env.example" },
  { re: /--private\.md$/, reason: "private skill overlay (*--private.md)" },
  { re: /(^|\/)private-context\.md$/, reason: "private context overlay (private-context.md)" },
];

export function evaluateDiffPaths(changedPaths) {
  const violations = [];
  for (const rawPath of changedPaths) {
    const norm = String(rawPath).trim().replace(/\\/g, "/");
    if (!norm) continue;
    const base = path.posix.basename(norm);
    for (const rule of FORBIDDEN_DIFF_PATTERNS) {
      if (rule.allowBasename && base === rule.allowBasename) {
        continue;
      }
      if (rule.re.test(norm)) {
        violations.push(`${norm}: forbidden ${rule.reason}`);
        break;
      }
    }
  }
  return {
    ok: violations.length === 0,
    checkedCount: changedPaths.filter((p) => String(p).trim().length > 0).length,
    violations,
  };
}

export function verifyPublicAgentsDir(rootDir) {
  const violations = [];
  const absRoot = path.resolve(rootDir);

  if (!existsSync(absRoot)) {
    violations.push(`${absRoot}: public agents directory does not exist`);
    return { ok: false, publicFiles: 0, violations };
  }

  const gitDir = path.join(absRoot, ".git");
  if (existsSync(gitDir)) {
    violations.push(`${gitDir}: .git directory must be stripped before cloud worker invocation`);
  }

  const privateDir = path.join(absRoot, "agents", "private");
  if (existsSync(privateDir)) {
    violations.push(`${privateDir}: agents/private directory must not exist on cloud runner`);
  }

  const publicDir = path.join(absRoot, "agents", "public");
  let publicFiles = 0;

  function scanTree(dir) {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      const rel = path.relative(absRoot, full).replace(/\\/g, "/");
      if (entry === ".git") {
        violations.push(`${rel}: nested .git metadata is forbidden`);
        continue;
      }
      const st = statSync(full);
      if (st.isDirectory()) {
        if (rel === "agents/private" || rel.startsWith("agents/private/")) {
          violations.push(`${rel}: forbidden private directory detected`);
          continue;
        }
        scanTree(full);
      } else {
        if (rel.endsWith("--private.md") || entry === "private-context.md") {
          violations.push(`${rel}: forbidden private overlay file detected`);
        }
        if (rel.startsWith("agents/public/")) {
          publicFiles += 1;
        }
      }
    }
  }

  scanTree(absRoot);

  if (!existsSync(publicDir) || publicFiles === 0) {
    violations.push(`${publicDir}: expected non-empty agents/public/ tree`);
  }

  return {
    ok: violations.length === 0,
    publicFiles,
    violations,
  };
}

function readGitDiffPaths(baseRef, headRef) {
  const output = execFileSync("git", ["diff", "--name-only", `${baseRef}...${headRef}`], {
    encoding: "utf8",
  });
  return output.split(/\r?\n/).filter((line) => line.trim().length > 0);
}

function parseArgs(argv) {
  const parsed = { mode: "diff", base: "", head: "HEAD", paths: [], agentsDir: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mode" && argv[i + 1]) {
      parsed.mode = argv[i + 1];
      i += 1;
    } else if (arg === "--base" && argv[i + 1]) {
      parsed.base = argv[i + 1];
      i += 1;
    } else if (arg === "--head" && argv[i + 1]) {
      parsed.head = argv[i + 1];
      i += 1;
    } else if (arg === "--agents-dir" && argv[i + 1]) {
      parsed.agentsDir = argv[i + 1];
      i += 1;
    } else if (arg === "--paths" && argv[i + 1]) {
      parsed.paths.push(...argv[i + 1].split(","));
      i += 1;
    }
  }
  return parsed;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === "verify-agents") {
    const res = verifyPublicAgentsDir(opts.agentsDir);
    if (!res.ok) {
      console.error("Public-only agent ingestion guard FAILED:");
      for (const v of res.violations) console.error(`  - ${v}`);
      process.exit(1);
    }
    console.log(`Public-only agent ingestion guard PASSED (${res.publicFiles} public files verified, zero private paths).`);
    process.exit(0);
  }

  const changed = opts.paths.length > 0
    ? opts.paths
    : opts.base
      ? readGitDiffPaths(opts.base, opts.head)
      : execFileSync("git", ["ls-files"], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);

  const res = evaluateDiffPaths(changed);
  if (!res.ok) {
    console.error("AI Studio path guard FAILED:");
    for (const v of res.violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(`AI Studio path guard PASSED (${res.checkedCount} paths checked, zero forbidden paths).`);
}
