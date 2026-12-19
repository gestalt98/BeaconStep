# BeaconStep Local Developer Toolchain Guide (S2-DEVOPS-03)

## Supported Runtimes

- **Node.js:** `>= 22.13.0` (matches `.github/workflows/ci.yml` Node 22 LTS and native `node:sqlite` ESM support)
- **Python:** `3.11`, `3.12`, or `3.13`

## macOS Homebrew PATH Setup

Non-interactive shells on Apple Silicon macOS often omit `/opt/homebrew/bin` (`node`, `npm`, `gh`). Ensure Homebrew binaries are on your `PATH`:

```bash
export PATH="/opt/homebrew/bin:$PATH"
```

## One-Time Repository Setup

```bash
git config core.hooksPath .githooks
npm ci
```

## Local Verification Commands (Offline-First, `$0` Spend)

```bash
npm run check:static
npm test
PYTHONPATH=.:src python3 -m unittest discover -s tests -v
npm audit --omit=dev
npm audit --audit-level=high
```

## Branch Protection & CI Matrix Names (Ruling 12)

Protected branch checks on `main` require preserving these exact Python matrix job names in `.github/workflows/ci.yml`:

- `test (3.11)`
- `test (3.12)`
- `test (3.13)`

All Python test runs require `PYTHONPATH=.:src`.
