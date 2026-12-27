# BeaconStep Agent GitOps Policy (v1.3)

**Status:** POLICY - MANDATORY  
**Effective Date:** December 25, 2026  
**Version:** v1.3 (adds Team-Estimated Agile Story Points, Retrospective Token Cost Calculation & Predictive Calibration Loop on top of v1.2 Wave Caching Protocol)  
**Changelog (v1.3):** Added Section 4.4 (Dual Complexity Scoring, Team Story Point Estimation, Retrospective Offline Token Telemetry, and Trailing 3-Sprint Calibration Loop); added `Story Points` to Section 4.2 GitHub board fields; updated Section 7 and Section 8 checklists to align with `covenants.md` v1.3.  
**Owner:** `beaconstep-devops-deploy` (co-enforced by `lead-swe` and `beaconstep-privacy-security`)  
**Applies To:** All human contributors and AI engineering agents (`lead-swe`, `beaconstep-architect`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-qa-evals`, `beaconstep-devops-deploy`) operating on BeaconStep's **public** GitHub repository, GitHub Issues/Projects board, Antigravity desktop/CLI sessions, and local developer environments  
**Linked Governance:** `sprints/covenants.md` (v1.3, Definition of Done - Card Completeness) and active locked sprint plan

---

## 1. Policy Header & Scope

This policy is mandatory and binding for every commit, pull request (PR), GitHub Issue, GitHub Projects board card transition, skill definition, infrastructure change, CI/CD workflow, and deployment affecting BeaconStep (`beaconstep.org`). It governs work on the **public** GitHub repository as well as local CLI and Antigravity sessions preparing changes for it.

Non-negotiable operating anchors:
- **Zero-Cash Budget Lock:** `$0` upfront cash, `$0` overages, and `$0` unapproved paid API spend during the 20-participant Sonoma County pilot.
- **Compliance & Safety Invariants:** Enforce California Penal Code sections 632 and 632.7 (all-party recording consent), California Business and Professions Code sections 6125-6126 (non-advisory UPL boundary), fail-closed Microsoft Presidio redaction (dedicated 512 MiB to 1 GiB RAM container with EN+ES spaCy models), and WCAG 2.1 AA/AAA on companion pages.
- **Formatting Standard:** Zero em-dashes and zero en-dashes across all Markdown, code comments, logs, prompts, commit messages, GitHub Issues, PR comments, Project cards, and UI microcopy. Use periods, commas, colons, parentheses, or standard ASCII hyphens (`-`).

---

## 2. Core GitOps Principles

1. **Git as Single Source of Truth:** All application source code, Infrastructure as Code (IaC), adapter configurations, CI/CD workflows, and sanitized public `SKILL.md` definitions live declaratively in Git.
2. **Declarative State & Automated Reconciliation:** Desired system state is expressed in version-controlled files and reconciled into staging and production via SHA-pinned automated CI/CD pipelines.
3. **No Manual State Mutation:** Resources must never be configured, patched, or deployed manually from developer laptops or cloud dashboards. The sole exceptions are (a) documented one-time account/resource/secret/budget bootstrap and (b) documented break-glass rollback to restore service during an active incident (see Section 6).
4. **Immutable, Reversible Releases:** Every promotion targets an immutable Git tag/commit SHA and container image digest (never `:latest`). Reproducibility takes precedence over ad-hoc speed.

---

## 3. Public Repo & Public Board vs. Private Context Boundary (Hard Stop)

Because BeaconStep's primary GitHub repository, Issues, and Projects board are **public**, repository and board hygiene is enforced as a hard security boundary by both local `.githooks/` pre-commit hooks and automated CI checks.

### 3.1 Strictly Allowed in Public Repository & GitHub Boards
- PII-free application source code and typed adapter interfaces (`TelephonyAdapter`, `SttAdapter`, `TtsAdapter`, `RedactionGate`, `LlmAdapter`, `MilestoneStore`).
- Offline mocks, deterministic test suites, and synthetic non-PII fixtures.
- Sanitized public `SKILL.md` definitions placed under `.agents/skills/<skill-name>/SKILL.md`.
- Parameterized IaC configs, container build files (`Dockerfile`, `.dockerignore`), and GitHub Actions CI/CD workflows.
- Sanitized architecture, covenant, sprint status (`docs/sprint-status.md`), policy documents, GitHub Issues, PR comments, and Project board cards containing zero private operational identifiers.

### 3.2 Strictly Forbidden in Public Repository, Issues, PRs & Project Cards (Automated Block)
Any commit, PR, Issue, or board card containing any item below triggers an immediate pre-commit and CI block (or immediate redaction/remediation):
- `agents/private/` directory or any file nested inside it.
- `references/private-context.md`, `*--private.md`, `data/private/`, or any private role context mirror.
- `.env` and `.env.*` files (except `.env.example` containing only blank placeholder keys).
- API keys, bearer tokens, webhook signing secrets, service-account JSONs, or `*.pem` / `*.key` / `*.crt` / `wg*.conf` cryptographic material.
- Real caller PII, personal phone numbers, voice transcripts, audio files (`*.wav`, `*.mp3`), local DB artifacts (`*.db`, `*.sqlite*`), case numbers, or raw webhook payloads.
- Internal Google Drive file IDs, folder IDs, or private Workspace URLs (private Google Drive/Docs links).
- Unverified personal contact information or third-party credentials.

If forbidden material is ever pushed to the public repository or posted on GitHub, treat the credential or data as immediately compromised: rotate keys, remove sensitive history/comments, notify the human owner, and hold all merges until remediated.

---

## 4. Branching, Commits, PRs & GitHub Projects Board Discipline

### 4.1 Branching & PR Slicing
1. **Protected `main` Branch:**
   - Direct pushes to `main` are prohibited (blocked locally by `.githooks` and remotely by branch protection).
   - Force pushes and branch deletion on `main` are prohibited.
   - History must remain linear using squash merges after all required CI checks pass.
2. **Branch Naming Convention (Sprint-Parameterized):**
   - Format: `<type>/s<sprint>-<task-id>-<short-slug>` (regex: `^(feat|fix|chore|ci|docs|refactor|test|perf|build)/s[0-9]+-[a-z]+-[0-9]+[a-z]?-[a-z0-9-]+$`)
   - Examples: `feat/s2-arch-02-worker-entrypoint`, `fix/s2-priv-01-hardening-telemetry-es-ner`, `docs/s2-lead-01-sprint-status-templates`, `ci/s2-devops-02-ci-sticky-summary`
3. **Conventional Commits & Vertical Slicing:**
   - Prefix commit titles with `feat:`, `fix:`, `docs:`, `ci:`, `refactor:`, `test:`, or `chore:`.
   - Reference the sprint Task ID in the PR title and commit body (e.g., `S2-DEVOPS-01`) and link the GitHub Issue via `Closes #<issue>` (or `Refs #<issue>` for multi-PR umbrella issues).
   - Keep PR diffs vertically sliced (~100 to 250 changed lines) so every review gate remains thorough and fast.
4. **Credential Hygiene for Git Operations:**
   - Zero commits or pushes executed with credentials, tokens, or private keys pasted in chat.
   - Authenticate strictly via local signed-in Git/SSH keys or short-lived, repository-scoped tokens stored only in the OS keychain or encrypted CI secrets.

### 4.2 GitHub Issues & Projects Board Synchronization (Mandatory)
1. **1:1 Sprint Mirroring:** Every locked task in an active sprint plan MUST have a corresponding sanitized GitHub Issue under the active sprint milestone (e.g., `Sprint 2 / Pre-Pilot`) and a card on the repository GitHub Projects board. Deferred or held items (such as Issue `#7`) MUST remain outside the active sprint milestone and sit in `Backlog`.
2. **Standard Board Columns & Fields:**
   - Columns: `Backlog` -> `Ready` -> `In Progress` -> `In Review` -> `Done`.
   - Metadata fields / labels: `Role Owner`, `Wave`, `Retention Tier` (`local`, `redacted_non_zdr`, `zdr`), and `Story Points` (`1, 2, 3, 5, 8`).
3. **Real-Time Card Movement Protocol:** Agents and contributors MUST move cards as work transitions rather than waiting until sprint close:
   - Move to **`Ready`** when the sprint locks and upstream wave/checkpoint blockers clear.
   - Move to **`In Progress`** immediately when creating the task branch and starting implementation.
   - Move to **`In Review`** immediately when opening the PR targeting `main`.
   - Move to **`Done`** ONLY after the PR squash-merges to `main`, CI is green, and all Universal + Role-Specific Card-Completeness DoD checkboxes pass.
4. **CLI Token Scope Requirement:** Automated board queries and card updates via `gh project` require the `project` (and `read:project`) OAuth/PAT scope. If a token lacks `project` scope, report the exact missing scope to the human owner (`gh auth refresh -s project` or PAT scope update) rather than bypassing board governance.
5. **Advisory Status Page Sync:** Update sanitized `docs/sprint-status.md` **once at wave closeout** (never mid-wave) to provide single-screen phone visibility alongside the GitHub Projects board.

---

## 4.3 Wave Caching Protocol (Mandatory for Token Efficiency)

To preserve build quotas and maximize prompt prefix cache hit rates across multi-wave sprints:

1. **Wave 0 Single Read:** Load `covenants.md` and `gitops-policy.md` **once** during Wave 0 initialization. Emit a compact invariant header (`wave-0-invariant-header.md`, ~250 tokens max) to pass into downstream task waves.
2. **No Downstream Governance Re-Reads:** Downstream task waves MUST NOT re-read full `covenants.md`, full `gitops-policy.md`, or full `sprint-XX-atomized-plan.md` files. Reference `beaconstep-core.md`, the assigned `SKILL.md`, and the Wave 0 invariant header only.
3. **Frozen Prompt Prefix Ordering:** Order every agent prompt identically so static prefixes stay cacheable:
   1. Static system and shared core anchor (`beaconstep-core.md`)
   2. Task slice (assigned `SKILL.md`, `wave-0-invariant-header.md`, target file paths)
   3. Mutable files and live state last (PR diff, test output, `docs/sprint-status.md`)
4. **Warm-Session Batching:** Batch tightly coupled UI/copy slices (for example `S4-A11Y-01` or `S6-WEB-01`/`S6-WEB-02`) inside a single warm session instead of cold-starting a new session per sub-PR.
5. **Wave-Closeout Status Sync:** Update `docs/sprint-status.md` **once at wave closeout**, never mid-wave.
6. **Wave-Boundary Context Reset (`#154`):** Run `/compact` or start a fresh coordinator session with the frozen Wave 0 invariant header at each major wave checkpoint (`CP-0`, `CP-1`, `CP-2`, `CP-3`) instead of carrying a `400K+` context thread across all waves.
7. **Explicit Session Model Pinning (`#154`):**
   - **Planning sessions** (architecture, sprint drafting, rulings, acceptance review): pin to **`Gemini Neon (High)`** at session start.
   - **Execution sessions** (implementation waves, tests, PR merges, deploys): pin to **`Gemini Neon (Medium)`** at session start.
   - Avoid mid-thread model switches at high context; switch tiers only at a clean session or wave boundary so prefix caches stay warm.

---

## 4.4 Dual Complexity Scoring, Team Point Estimation & Retrospective Token Calibration (Mandatory)

To reliably predict per-issue token cost by the end of each sprint without adding mid-wave tracking overhead:

1. **Dual Scoring Model:**
   - **Pre-Sprint Complexity (`Story Points`):** Estimated using Modified Fibonacci (`1, 2, 3, 5, 8`). Any task estimated at `13+` points MUST be split into smaller vertical slices before sprint lock (`v1.0 LOCKED`).
   - **Post-Sprint Actuals (`Token Cost`):** Calculated strictly at sprint closeout / retrospective from local session transcripts via the `$0` offline telemetry reporter (`S5-DEVOPS-02` / `#155`), capturing total tokens, uncached tokens (fresh input + output), cache hit %, and model tier.
2. **Team-Based Point Estimation (Pre-Lock):**
   - Before locking a sprint plan, `lead-swe`, `beaconstep-architect`, and the owning domain skill(s) jointly estimate story points for every engineering task based on technical complexity, uncertainty, and cross-module touchpoints (never wall-clock hours).
   - If role estimates diverge by more than one Fibonacci step, log a 1-line rationale and converge to consensus before lock.
   - Mirror the agreed `Story Points` onto every GitHub Issue and Project board card during Wave 0 sprint mirroring.
3. **Retrospective Token Attribution & Calibration Loop:**
   - Never track live token burn mid-wave (keeps Wave Caching prefixes frozen and avoids extra turn tax).
   - At sprint closeout, calculate:
     - **Actual Tokens per Story Point (Total & Uncached):** `Sprint Total Tokens / Completed Story Points` and `Sprint Uncached Tokens / Completed Story Points`.
     - **Per-Issue Attribution:** Direct token count when an issue executed in an isolated session/subagent, or transparent wave-level proration by story points when coupled slices shared a warm session.
   - Maintain a **Rolling Calibration Baseline** (trailing 3-sprint average of tokens per story point, segmented by model tier where applicable) so future sprints forecast per-issue cost as `Predicted Tokens = Story Points x Rolling Tokens/Point`.
   - Include in every sprint retrospective (`docs/releases/sprint-XX-signoff.md`):
     1. A sanitized numeric **Multi-Sprint Longitudinal Efficiency Table** comparing the trailing 3+ sprints side by side across Total Tokens, Cache Read, Fresh Input, Output, Uncached Burn, Cache Hit %, Coordinator Turns, Peak/Avg Context, Completed Story Points, Total & Uncached Tokens per Story Point, and Total & Uncached Tokens per Task.
     2. A **Predicted vs. Actual Token Cost** variance summary flagging any issue exceeding `2x` predicted cost with its root cause (for example, mid-thread model switch, rework loop, or missing spec detail), plus the updated trailing 3-sprint rolling baseline before the next sprint's planning.
   - All published telemetry in GitHub Issues, PRs, or release logs MUST be strictly numeric and sanitized (zero raw prompt text, zero PII, zero secrets, zero local usernames/home paths, zero Drive IDs/URLs).

---

## 5. Automated CI/CD & Security Gates (Every PR)

Every PR targeting `main` must pass all automated checks before merge eligibility.

1. **Least-Privilege Workflow Configuration:**
   - Set top-level `permissions: contents: read` in every GitHub Actions workflow.
   - Pin all third-party GitHub Actions to full 40-character commit SHAs.
   - **PR Status Summary & Sticky Comment Rule:** Emit concise PASS/FAIL summaries to `GITHUB_STEP_SUMMARY` (`contents: read`). A single sticky update-in-place PR comment MAY be emitted ONLY from a dedicated final `pr-summary` job inside `.github/workflows/ci.yml` triggered on `pull_request` (NEVER `pull_request_target`), with job-scoped `permissions: { contents: read, pull-requests: write }`, guarded by `github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository`, zero untrusted PR metadata shell interpolation, and strictly PII-free output (counts, short SHA, run URL).
2. **Mandatory PR Gate Sequence (Offline-First):**
   - **Formatting, Lint & Typecheck:** Zero lint errors and strict typecheck pass (`tsc --noEmit`, `eslint`).
   - **Zero-Dash & Public Hygiene Check (`scripts/check-public-hygiene.sh` + `scripts/check-no-dashes.mjs`):** Automated fail on any Unicode em-dash (`\u2014`), en-dash (`\u2013`), forbidden private paths, Drive/Docs URLs, or plaintext secret patterns.
   - **Dependency Audit:** `npm audit --omit=dev` (hard fail, zero runtime vulnerabilities) plus `npm audit --audit-level=high` (post-`S2-DEVOPS-03`) to prevent devDependency CVE accumulation.
   - **Deterministic Offline Tests:** 100% pass rate with **0 skipped checks** on all critical safety invariants (all-party recording consent, fail-closed `RedactionGate`, UPL Script D refusal, and EN/ES parity) using synthetic fixtures only, plus Python matrix jobs `test (3.11)`, `test (3.12)`, `test (3.13)` with `PYTHONPATH=.:src` (Ruling 12).
3. **Zero Live External API Calls in Automated CI (`$0` Overage Lock):**
   - Automated CI runs (`CI=true`, `OFFLINE_ONLY=true`) must make **zero** calls to live LLMs (Gemini, Groq, Bedrock), Twilio, LiveKit, or Deepgram.
   - Live free-tier smoke tests live strictly in standalone opt-in scripts outside `vitest run` (`LIVE_SMOKE=true npm run smoke:live`, hard-capped at `<= 5` redacted synthetic prompts).

---

## 6. Deployment, Reconciliation & Rollback

1. **CI-Driven Promotion by Immutable SHA (Merged `main` Only):**
   - Promote solely from a merged `main` commit SHA through SHA-pinned GitHub Actions staging/production workflows (`deploy-staging.yml`, `build-redactor.yml`). Manual CLI actions are restricted strictly to one-time account, D1 creation, secret provisioning (`wrangler secret put` / Secret Manager), and low-dollar budget alert bootstrap.
   - **Edge & Web:** Cloudflare Workers/Pages Free tier with isolated `[env.staging]`, `compatibility_flags = ["nodejs_compat"]`, Workers Static Assets (`[assets]`), HTTPS-only (TLS 1.2+), HSTS, strict `script-src 'self'` CSP, secure headers, `[observability] enabled = false`, and Free-tier WAF rate limiting on `/api/*`.
   - **Database Migrations:** Cloudflare D1 schema updates follow backward-compatible **expand-and-contract** migrations.
   - **Redaction Container (GCP Cloud Run Presidio):** Runs as a dedicated non-root container (`USER redactor`, `.dockerignore` excluding `.git/`, `node_modules/`, `.agents/`) pushed by immutable Git SHA to **GCP Artifact Registry** (`us-west1-docker.pkg.dev/...`, because Cloud Run cannot pull directly from `ghcr.io`). Deploy with `--min-instances=0 --max-instances=2 --cpu=1 --memory=1Gi --concurrency=25`, TCP startup/liveness probes on port `8080`, authenticated `GET /healthz`, `openapi_url=None`, `REDACTOR_AUTH_TOKEN` mounted from Secret Manager, and `--no-access-log`. A `$1`/`$5` GCP budget alert must be active **before** any billing card is attached.
   - **Zero-Card Emergency Fallback:** Local Docker (`--cpus=1 --memory=1g`, bound to `127.0.0.1:8080`) + free Cloudflare Tunnel remains the documented fallback whenever cloud billing attachment is unavailable.
   - **PII-Free Observability:** Structured JSON logs allow only `{ cid, stage, status, ms }` (Worker/TurnHandler) and `{ cid, status, entity_count, ms }` (Python redactor). Strip caller phone numbers, names, transcripts, auth headers, and raw Twilio webhook bodies before any log exits the container.
2. **Verified 5-Minute Rollback:**
   - Maintain the previous immutable Worker version and Artifact Registry `<prev-git-sha>` image before initiating any promotion.
   - Execute a single-command rollback rehearsed on staging and verified to complete within **5 minutes** (`wrangler rollback` + Cloud Run deploy by prior Artifact Registry SHA + live `/ivr/static` verification).
   - Keep zero-AI static EN/ES IVR (`/ivr/static`) and SMS written guide (`https://beaconstep.org/steps`) ready so rollback or redaction failure never drops the pilot phone number or exposes unredacted caller text.
3. **Zero Unlogged Drift (24-Hour Backport Rule):**
   - Any emergency break-glass action executed to restore service must be logged immediately with reason, timestamp, and operator, then backported to Git via a reviewed PR within **24 hours**.

---

## 7. Policy Enforcement, DoD Alignment & Exceptions

- **Governance Alignment:** This policy operationalizes the DevOps, Privacy/Security, QA, Project Board, and Story Point / Token Calibration commitments in `sprints/covenants.md` (v1.3) and the active locked sprint plan.
- **Immediate Merge `HOLD`:** Any violation of Sections 2 through 6 triggers an automatic merge `HOLD`. The following exemptions are explicitly prohibited:
  - Marking failing safety, consent, redaction, UPL, or parity tests as `skip` or `xfail`.
  - Deferring security, zero-dash, privacy, board-card tracking, or rollback requirements with a "fix in next sprint" note.
  - Treating "merged to `main`" or "deployed from laptop" as card completion.
- **Exception Process:** Temporary operational exceptions are permitted only when documented with a logged `Ruling:` and approved explicitly by the human owner:

```text
Ruling: <exception decision and expiration> | Why: <rationale> | Cost if wrong: <rework or risk scope>
```

---

## 8. Pre-Commit / PR Checklist for Agents

Copy and verify before opening, updating, or approving any PR:

- [ ] **Branch & Scope:** Branch follows `<type>/s<sprint>-<task-id>-<short-slug>`, targets `main` via PR (no direct/force push), references the sprint Task ID and `Closes #<issue>` / `Refs #<issue>`, and stays vertically sliced (~100 to 250 lines).
- [ ] **GitHub Issue, Story Points & Project Board:** Issue belongs to the active sprint milestone and carries team-estimated `Story Points` (`1, 2, 3, 5, 8`); Project board card moved in real time (`Ready` -> `In Progress` -> `In Review` -> `Done`); `docs/sprint-status.md` updated once at wave closeout.
- [ ] **Public/Private Boundary:** Zero files or snippets from `agents/private/`, `references/private-context.md`, `*--private.md`, `data/private/`, `.env`/`.env.*`, `*.pem`/`*.key`, secrets, real caller PII, or internal Drive IDs/URLs in repo, Issues, PR comments, or Project cards.
- [ ] **Credential Hygiene:** Zero credentials pasted in chat; Git auth uses local SSH/keychain or short-lived scoped token / CI secret only.
- [ ] **Zero-Dash Hygiene:** Zero em-dashes (`\u2014`) and zero en-dashes (`\u2013`) in diff, docs, comments, logs, prompts, commit text, Issues, or Project cards.
- [ ] **CI Security & Permissions:** Workflow uses top-level `permissions: contents: read`, full 40-char SHA-pinned Actions, fork-guarded same-repo-only `pr-summary` job, `scripts/check-public-hygiene.sh`, and passing `npm audit --omit=dev` + `npm audit --audit-level=high`.
- [ ] **Offline Safety Gates (`$0` Lock):** Zero automated live calls to LLMs, Twilio, LiveKit, or Deepgram; deterministic offline tests pass 100% with **0 skipped checks** on consent, fail-closed redaction, UPL refusal, and EN/ES parity.
- [ ] **PII-Free Telemetry:** Logs emit allowlisted keys only (`{ cid, stage, status, ms }` Worker; `{ cid, status, entity_count, ms }` redactor); zero caller PII or raw webhook payloads.
- [ ] **Deploy & Rollback Ready:** CI-deployed immutable `<git-sha>` artifact/Artifact Registry image tag recorded, Cloud Run caps (`--min-instances=0 --max-instances=2 --memory=1Gi`, TCP `8080`, `$1`/`$5` budget alert) verified, and 5-minute staging-rehearsed rollback documented.
- [ ] **Wave Caching Protocol:** Static prefix frozen (core anchor -> task slice -> mutable state), zero downstream re-reads of full governance or sprint-plan docs, coupled UI/copy slices batched in one warm session, and `docs/sprint-status.md` updated once at wave closeout.
- [ ] **DoD, Calibration & Exception Check:** Satisfies `sprints/covenants.md` v1.3 Card Completeness (with sprint closeout token-per-point calibration logged in retrospective); any exception carries a logged `Ruling:` and human owner approval.
