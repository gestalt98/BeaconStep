#!/usr/bin/env node
// Zero-dash hygiene guard (S1-LEAD-01): rejects em-dash (\u2014) and en-dash (\u2013)
// across Sprint 1 code, Markdown, HTML, CSS, JSON, YAML, and SQL files.

import fs from "node:fs";
import path from "node:path";

const FORBIDDEN = [
  { char: "\u2014", label: "em-dash (U+2014)" },
  { char: "\u2013", label: "en-dash (U+2013)" },
];

const EXTENSIONS = new Set([
  ".ts",
  ".js",
  ".mjs",
  ".py",
  ".md",
  ".html",
  ".css",
  ".json",
  ".yaml",
  ".yml",
  ".sql",
  ".toml",
  ".sh",
]);

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "__pycache__",
  ".venv",
  "venv",
  "tmp",
  "references",
  "src/legalai_mesh",
]);

// Legacy pre-Sprint-1 repository files untouched in Sprint 1
const LEGACY_ALLOWLIST = new Set([
  "README.md",
  "docs/architecture.md",
  "docs/project-synthesis.md",
  "docs/punchlist.md",
  "tests/test_router.py",
  "tests/test_pii_gateway.py",
  "tests/test_upl_and_memory.py",
  "package-lock.json",
]);

function walk(dir, root, results) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(root, fullPath).split(path.sep).join("/");
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || SKIP_DIRS.has(relPath)) {
        continue;
      }
      walk(fullPath, root, results);
      continue;
    }
    if (LEGACY_ALLOWLIST.has(relPath)) {
      continue;
    }
    if (EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      results.push({ fullPath, relPath });
    }
  }
}

const args = process.argv.slice(2);
const rootDir = args[0] ? path.resolve(args[0]) : process.cwd();
const files = [];
if (fs.statSync(rootDir).isFile()) {
  files.push({ fullPath: rootDir, relPath: path.basename(rootDir) });
} else {
  walk(rootDir, rootDir, files);
}

const violations = [];
for (const file of files) {
  const content = fs.readFileSync(file.fullPath, "utf8");
  const lines = content.split("\n");
  lines.forEach((line, idx) => {
    for (const item of FORBIDDEN) {
      if (line.includes(item.char)) {
        violations.push(`${file.relPath}:${idx + 1}: contains ${item.label}`);
      }
    }
  });
}

if (violations.length > 0) {
  console.error("Zero-dash check FAILED:");
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log(`Zero-dash check PASSED (${files.length} files scanned).`);
