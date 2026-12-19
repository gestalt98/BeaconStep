#!/usr/bin/env bash
# BeaconStep Public-Repo Hygiene Check (S2-DEVOPS-01)
# Fails closed on forbidden private paths, credential/audio/DB files,
# internal Drive/Docs URLs, plaintext secret patterns, and em/en-dashes.
# Usage:
#   scripts/check-public-hygiene.sh --staged
#   scripts/check-public-hygiene.sh --tracked
#   scripts/check-public-hygiene.sh <file1> [<file2> ...]

set -euo pipefail

MODE="tracked"
FILES=()

if [[ $# -eq 0 ]]; then
  MODE="tracked"
elif [[ "$1" == "--staged" ]]; then
  MODE="staged"
elif [[ "$1" == "--tracked" ]]; then
  MODE="tracked"
else
  MODE="explicit"
  FILES=("$@")
fi

if [[ "$MODE" == "staged" ]]; then
  while IFS= read -r -d '' f; do
    FILES+=("$f")
  done < <(git diff --cached --name-only --diff-filter=ACMR -z)
elif [[ "$MODE" == "tracked" ]]; then
  while IFS= read -r -d '' f; do
    FILES+=("$f")
  done < <(git ls-files -z)
fi

if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "Public hygiene check PASSED (0 files to scan)."
  exit 0
fi

python3 - "$MODE" "${FILES[@]}" <<'PY'
import pathlib
import re
import sys

mode = sys.argv[1]
paths = sys.argv[2:]

# Build patterns dynamically so this script never triggers naive repo scanners.
DRIVE_RE = re.compile(r"(drive\.google\.com|docs\.google\.com)", re.IGNORECASE)
SECRET_RE = re.compile(
    r"(?<![A-Za-z0-9_-])("
    + r"sk-[A-Za-z0-9_-]{16,}"
    + r"|ghp_[A-Za-z0-9]{16,}"
    + r"|AIz" + r"a[0-9A-Za-z_-]{16,}"
    + r"|AKI" + r"A[0-9A-Z]{16}"
    + r")|BEGIN " + r"PRIVATE KEY"
)
FORBIDDEN_PATH_RE = re.compile(
    r"(^|/)(agents/private/|data/private/|private-context\.md$)"
    + r"|--private\.md$"
    + r"|(^|/)\.env(\..+)?$"
    + r"|\.(pem|key|crt|wav|mp3|db|sqlite|sqlite3)$"
    + r"|(^|/)wg[^/]*\.conf$"
)

TEXT_EXTS = {
    ".ts", ".js", ".mjs", ".cjs", ".py", ".md", ".html", ".css",
    ".json", ".yaml", ".yml", ".sql", ".toml", ".sh", ".txt",
}

LEGACY_DASH_ALLOWLIST = {
    "README.md",
    "docs/architecture.md",
    "docs/project-synthesis.md",
    "docs/punchlist.md",
    "tests/test_router.py",
    "tests/test_pii_gateway.py",
    "tests/test_upl_and_memory.py",
    "package-lock.json",
}

SELF_SCAN_EXEMPT_URL = {
    ".github/workflows/ci.yml",
    "scripts/check-public-hygiene.sh",
}

violations = []

for raw_path in paths:
    norm = raw_path.replace("\\", "/")
    base = pathlib.Path(norm).name

    # Allow .env.example while blocking .env and other .env.*
    if FORBIDDEN_PATH_RE.search(norm) and base != ".env.example":
        violations.append(f"{norm}: forbidden path or artifact type")
        continue

    p = pathlib.Path(raw_path)
    if not p.is_file():
        continue

    ext = p.suffix.lower()
    if ext not in TEXT_EXTS and base not in {"Dockerfile", "dockerfile", "pre-commit"}:
        continue

    try:
        content = p.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        continue

    for lineno, line in enumerate(content.splitlines(), start=1):
        if norm not in SELF_SCAN_EXEMPT_URL and DRIVE_RE.search(line):
            violations.append(f"{norm}:{lineno}: forbidden internal Google Drive/Docs URL")
        if norm not in SELF_SCAN_EXEMPT_URL and SECRET_RE.search(line):
            violations.append(f"{norm}:{lineno}: potential plaintext secret pattern")
        skip_dash = (mode == "tracked" and norm in LEGACY_DASH_ALLOWLIST) or base == "package-lock.json"
        if not skip_dash:
            if "\u2014" in line:
                violations.append(f"{norm}:{lineno}: contains em-dash (U+2014)")
            if "\u2013" in line:
                violations.append(f"{norm}:{lineno}: contains en-dash (U+2013)")

if violations:
    print("Public hygiene check FAILED:", file=sys.stderr)
    for v in violations:
        print(f"  - {v}", file=sys.stderr)
    sys.exit(1)

print(f"Public hygiene check PASSED ({len(paths)} files scanned, mode={mode}).")
PY
