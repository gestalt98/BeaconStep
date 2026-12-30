# Sprint Policy & Google Drive Supersedure Notice

As of **2026-12-29**, **GitHub is the single source of truth** for BeaconStep sprint policy, release sign-offs, and agent governance. All prior Google Drive policy documents are **SUPERSEDED**.

- **Public release & verification logs:** `docs/releases/`
- **Private agent ingestion, rendering, and sprint policy:** `gestalt98/agents/agents/private/beaconstep/` (private repository; never mount in public or Free-tier `antigravity-preview-09-2026` sandboxes)
- **Supersedure ledger:** `gestalt98/agents/agents/private/beaconstep/DRIVE_SUPERSEDED.md`
- **Cloud worker architecture & covenants ADR (private path reference only):** `gestalt98/agents/agents/private/beaconstep/ADR-002-ai-studio-gitops-worker-covenants.md`

## GitOps Cloud Worker Covenant

> **GitOps Cloud Worker Covenant:** Google AI Studio managed agents (`antigravity-preview-09-2026`) may be dispatched via GitHub Actions to execute testing, QA, observability checks, reliability probes, and deployment-readiness verification against public and synthetic artifacts only. They do not hold merge authority, compliance sign-off authority, or direct production credential access. All production mutations require a passing local `agy` private-context review (where applicable), secret/PII scanning, and an approved GitHub Environment deployment gate.

## Split-Authority Rules & Guardrails

1. **Advisory Cloud Signals:** `.github/workflows/ai-studio-sprint-gate.yml` runs on PRs labeled `qa:cloud` (or `ready_for_review`), `workflow_dispatch`, and scheduled reliability checks. Its JSON/Markdown artifacts and PR summaries are **advisory signals only** until verified against private policy by local `agy` (`Orchestrator` / `/swarm`).
2. **Public-Only Isolation:** Cloud worker runs fail closed on any diff touching `agents/private/`, `.env` (except `.env.example`), or `secrets/`, run Gitleaks secret scanning, and restrict any `gestalt98/agents` ingestion to a sparse, shallow (`--depth=1`) checkout of `agents/public/` with `.git` stripped.
3. **Separated Deployment Actuation:** Staging and production deployments require GitHub Environment approval gates (`staging` / `production`) using OIDC, GitHub Secrets, or GCP Secret Manager, strictly separated from the AI Studio sandbox.
4. **Quota & Retention Defaults:** Cloud worker runs default to Free-tier-compatible `gemini-4-hydrogen` (`[default - no playbook]` for exact rate/quota ceilings until verified in Google AI Studio console) and treat Free-tier remote calls as non-ZDR.
5. **Non-Attorney / Compliance Notice:** Any California statutory references (Cal. Penal Code 632/632.7, Cal. Bus. & Prof. Code 6125-6126), SMS/PIN-gating disclosures, ZDR/retention claims, or fiscal-sponsor/entity-separation notes are engineering guardrails only, not legal advice, and require licensed counsel review (`Requires Counsel Review`) before production sign-off.
