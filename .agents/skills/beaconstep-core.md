---
name: beaconstep-core
description: Shared public compliance, budget, and hygiene rules for all BeaconStep agent skills. Load once in Wave 0.
---

# BeaconStep Core Anchors (Public)

Shared invariants inherited by every public BeaconStep skill.

## 1. California Compliance
- **AI Identity:** State plainly the voice guide is an AI helper, never a person, lawyer, or paralegal.
- **Recording/STT (Cal. Penal Code 632/632.7):** Disclose before capture or PIN prompt. Audio recording is OFF by default; require opt-in and offer penalty-free exit.
- **UPL Boundary (Cal. Bus. & Prof. Code 6125-6126):** General info, checklists, and free local referrals only. No legal advice, representation, outcome predictions, or privilege.
- **Fail-Closed Redaction:** No raw PII to non-ZDR LLM/API tiers. On redaction error or timeout (>400 ms), fall back to static guidance or warm handoff.

## 2. Budget & Non-ZDR Note
- **$0 Spend:** `$0` upfront cash, overages, and unapproved paid APIs. CI stays offline (`CI=true`, `OFFLINE_ONLY=true`).
- **Non-ZDR Pilot:** Never call free-tier redacted inference enterprise zero-data-retention (ZDR). ZDR stays off until credits are confirmed in writing. Carrier call logs apply.

## 3. Hygiene & Public/Private Split
- **Zero Dashes:** No em-dashes (`\u2014`) or en-dashes (`\u2013`). Use `-`, `:`, `()`, or `.`.
- **Public Boundary:** Never commit `agents/private/`, `*--private.md`, `private-context.md`, `.env*`, secrets, PINs, personal phones, founder details, PII, or Drive IDs/URLs.
- **Scope & Debt Escalation:** Keep changes small by default, not as a mandate to band-aid defective structure: flag and escalate broader fixes to `lead-swe` or the operator rather than self-authorizing unrelated refactors.
- **Check:** `node scripts/check-no-dashes.mjs` and `scripts/check-public-hygiene.sh`.
