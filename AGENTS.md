# AGENTS.md (BeaconStep Public Repository)

Repo-level entry point for AI engineering agents working in the public BeaconStep repository.

## 1. Load Order (Prompt Prefix Caching)
Keep prompt prefixes frozen in this exact order across every task wave:
1. **Static core anchor:** `.agents/skills/beaconstep-core.md` (load once per wave)
2. **Task slice:** Assigned `SKILL.md` + `wave-0-invariant-header.md` + target file paths
3. **Mutable state (last):** PR diff, test output, or `docs/sprint-status.md` (update once at wave closeout)

Do NOT re-read full `covenants.md`, `gitops-policy.md`, or `sprint-XX-atomized-plan.md` inside downstream task waves.

## 2. Hard Guardrails
- **Public/Private Split:** Never commit `agents/private/`, `*--private.md`, `private-context.md`, `.env*`, API keys, personal phone numbers, caller PII, or internal Drive IDs/URLs.
- **Zero-Dash Rule:** Zero em-dashes (`\u2014`) and zero en-dashes (`\u2013`) in any file, comment, prompt, commit, Issue, or PR.
- **`$0` Spend Lock:** Automated CI stays offline (`CI=true`, `OFFLINE_ONLY=true`) with zero live LLM, Twilio, LiveKit, or Deepgram calls.
- **Compliance & Redaction:** Preserve upfront AI identity, Cal. Penal Code 632/632.7 consent, Cal. Bus. & Prof. Code 6125-6126 UPL boundary, honest non-ZDR pilot disclosures, and fail-closed `RedactionGate` behavior.
- **Structured Logs:** Allowlist only (`cid`, `stage`, `status`, `ms` on Worker; `cid`, `status`, `entity_count`, `ms` on redactor).

## 3. Roles & Skill Locations
All public skills live under `.agents/skills/<skill-name>/SKILL.md`:
- `lead-swe`: scoping, routing, 5-axis review, rulings, release gate
- `beaconstep-architect`: ADR-001, 6 adapter ports, retention tiers
- `beaconstep-voice-telephony`: PSTN/SIP/IVR, consent gate, DTMF parity
- `beaconstep-privacy-security`: Presidio gate, secret hygiene, RBAC, prompt-injection defense
- `beaconstep-frontend-a11y`: semantic HTML, WCAG AA/AAA, `320px` EN/ES parity, strict CSP
- `beaconstep-qa-evals`: deterministic offline unit/E2E, UPL/consent/PII evals
- `beaconstep-devops-deploy`: SHA-pinned CI/CD, IaC, immutable deploys, 5-min rollback
- `belen`: bilingual EN/ES voice persona and prompt-compiler contract
- `beaconstep-jackie`: constituent voice, PR framing, post-modern institutional art direction

Private context mirrors stay outside the repo in `~/.gemini/config/skills/<skill-name>/references/private-context.md`.

## 4. Branching, Wave Execution & Verification
- **Branch format:** `<type>/s<sprint>-<task-id>-<short-slug>` targeting protected `main` via squash-merged PR (~100 to 250 lines).
- **Warm-Session Batching:** Batch tightly coupled UI/copy slices (for example `S4-A11Y-01`) inside one warm session instead of cold-starting per sub-PR.
- **Sprint Status Sync:** Update `docs/sprint-status.md` once at wave closeout, never mid-wave.
- **Required Pre-PR Checks:**
  - `node scripts/check-no-dashes.mjs`
  - `scripts/check-public-hygiene.sh`
  - `tsc --noEmit` / lint / `npm audit --omit=dev` / deterministic offline tests (0 skipped critical checks)
- **Cloud QA Worker Contract (`qa:cloud` / `workflow_dispatch`):**
  - `.github/workflows/ai-studio-sprint-gate.yml` dispatches Google AI Studio (`antigravity-preview-09-2026`, `v1beta`) on PRs labeled `qa:cloud` (or `ready_for_review`) and via `workflow_dispatch` (`target_ref`, `lane` in `qa`, `observability`, `deploy-verify`).
  - Cloud worker inputs are strictly public/synthetic only (`agents/public/` sparse/shallow checkout with `.git` stripped; fail-closed path and Gitleaks secret guards).
  - Cloud QA outputs are **advisory signals only** until verified against private policy by local `agy` (`Orchestrator` / `/swarm`). Deployment actuation remains isolated behind GitHub Environment approval gates (`staging` / `production`). See `docs/SPRINT_POLICY.md`.
- **Exception Format:** `Ruling: <decision and expiration> | Why: <rationale> | Cost if wrong: <rework or risk scope>`
