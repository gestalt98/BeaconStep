# BeaconStep Agile Engineering Covenants (v1.3)

**Initiative:** BeaconStep (`beaconstep.org`)  
**Scope:** Sprint 1 through ongoing engineering, planning, review, QA, deployment, and retrospectives  
**Maintained Jointly By:** `beaconstep-architect` and `lead-swe`  
**Effective Date:** December 25, 2026  
**Version:** v1.3 (adds Team-Estimated Agile Story Points + Retrospective Token Cost & Predictive Calibration alongside v1.2 Live Board Mandate and DoD v1.1)  
**Changelog (v1.3):** Added Dual Complexity Scoring (Modified Fibonacci Story Points estimated by the team pre-lock + retrospective offline token-cost calculation and trailing 3-sprint tokens-per-point prediction loop); added `Story Points` to GitHub Issue/Board mirroring and sprint closeout checklists.  
**Status:** Active (all 7 engineering roles accepted; v1.3 effective Sprint 5+)

These covenants are the team's binding working agreement. They pair proven agile delivery philosophies with BeaconStep's non-negotiable safety, privacy, accessibility, legal, and `$0` cash constraints. Every PR, script, test, board card, and deployment is evaluated against them.

---

## 1. Agile Philosophy Foundations

1. **Agile Manifesto (Human Dignity & Working Systems):** Deliver working, accessible, compliant increments that serve callers well over heavy ceremony or premature abstractions. Respond quickly to validated legal, user, and pilot feedback.
2. **Scrum & Kanban Flow (Small Pull-Based Batches & Live Board Visibility):** Slice work vertically into small, independently reviewable tasks (~100 to 250 lines). Respect explicit WIP limits, pull work only when upstream contracts are locked, move GitHub Projects board cards in real time as work transitions, and hold stop/go checkpoints every 2 to 3 tasks.
3. **Shape Up (Fixed Appetite, Circuit Breakers):** Treat the `$0` upfront cash cap, `$0` unapproved API spend, and free-tier quota ceilings as fixed appetite. Vary scope, never budget. Build automatic circuit breakers (50%/80% warning, 95% hard stop) so no run silently blows quotas or timelines.
4. **Extreme Programming (Simple Design & Fast Proof):** Build the simplest reversible design behind clean adapter seams. Practice test-first, deterministic offline verification and continuous small refactors rather than speculative architecture.
5. **Lean / Toyota (Eliminate Waste, Jidoka):** Cut waste ruthlessly (no redundant full-doc re-reads, no wasted LLM token burn, no unrequested abstractions). Stop the line immediately (`Jidoka`) on any defect, PII leak, consent-gate regression, or unreviewed legal wording.
6. **DORA / Continuous Delivery (Safe Reversible Releases):** Ship small, reversible batches using immutable image/artifact tags, staging-rehearsed rollbacks, least-privilege automation, and blameless post-incident learning focused on systemic guards.

---

## 2. Team-Contributed Role Covenants (All 7 Roles, 14 Total Commitments)

### `beaconstep-architect`
1. **Reversible Vendor-Agnostic Seams:** Every external vendor SDK (telephony, STT, TTS, redaction, LLM, storage) sits behind a narrow, typed adapter port so providers can be swapped via configuration without rewriting core orchestration.
2. **Quota-Aware Simplicity:** Document exact free-tier ceilings, latency budgets, and data-retention tiers (`local`, `zdr`, `redacted_non_zdr`) before writing integration code. Design for `$0` upfront cash first; defer paid hardware or always-on infrastructure until funded.

### `lead-swe`
1. **Vertical Slices, Scoped Handoffs & Live Board Hygiene:** Lock shared interface contracts first, then decompose work into ~100 to 250 line vertical slices mirrored to sanitized GitHub Issues and the GitHub Projects board. Pass each specialist only the minimal scoped context needed to complete its task without wasting quota, and ensure board cards move cleanly through `Ready` -> `In Progress` -> `In Review` -> `Done` as work progresses.
2. **Explicit Rulings & 5-Axis Gates:** Resolve minor cross-module ambiguities immediately by logging a `Ruling:` rather than stalling silently; escalate legal compliance, privacy/retention, and budget conflicts to the human owner immediately. Gate every merge on the 5-axis review rubric with zero unresolved `Critical` or `Required` findings.

### `beaconstep-voice-telephony`
1. **Consent & Latency Are Both Safety Invariants:** Never capture speech or invoke AI before mandatory EN/ES disclosures complete. Never let cold starts, retries, or network stalls leave a caller waiting in silence: enforce DTMF parity, max-2 retries, non-blocking pre-warming, and calm fallback guidance or warm handoff.
2. **Thin Carrier Adapters, Exact Verbatim Scripts:** Keep telephony ports thin and swappable with recording OFF by default and manual carrier failover in pilot. Source every spoken and SMS prompt verbatim from the legal-reviewed script catalog; zero ad-hoc phrasing and zero unverified phone numbers.

### `beaconstep-privacy-security`
1. **Fail Closed on Trust Boundaries, Never on Caller Dignity:** Any redaction error, missing NER model, invalid webhook signature, timeout (>400 ms), or quota breach blocks outbound calls to non-ZDR tiers immediately and falls back calmly to static EN/ES guidance or warm human handoff.
2. **Verify Privacy in Code & Fixtures, Not Vendor Promises:** Disable third-party SDK telemetry, enforce strict structured log allowlists (`cid`, `stage`, `status`, `ms` on Worker and `cid`, `status`, `entity_count`, `ms` on redactor), keep secrets and private context strictly out of public repos and GitHub boards, and pass offline synthetic PII and injection tests before enabling any live API tokens.

### `beaconstep-frontend-a11y`
1. **Design for the Hardest Moment First:** Ship semantic HTML, `>= 4.5:1` AA / `7:1` AAA reading contrast (use `#D9822B` on `#12243F` for normal text, never on `#1B365D`), `>= 48px` tap targets, and `3px` `:focus-visible` rings in the very first PR, never deferred to a later polish pass.
2. **Bilingual Parity & Low-Bandwidth Resilience Are Merge Gates:** Treat EN and ES as co-equal at `320px` width with 25% to 35% Spanish expansion tolerance, dynamic `<html lang>` switching, zero horizontal scroll, strict `script-src 'self'` CSP compliance, and lightweight static pages that load reliably on weak shelter Wi-Fi or 3G.

### `beaconstep-qa-evals`
1. **Automated Proof Before Merge, Never Spot-Checks:** Require deterministic offline tests with zero arbitrary sleeps, zero real PII in fixtures, and fail-before/pass-after proof for bug fixes. Never skip, weaken, or delete failing compliance, redaction, or refusal tests to force a green build.
2. **Safety Invariants Are Hard Stop Gates:** Enforce a 100% pass rate on recording consent, fail-closed redaction, UPL refusal (Script D pivots), and EN/ES parity before checkpoints or any live traffic. Any unreviewed copy or fallback gap triggers an automatic `HOLD`.

### `beaconstep-devops-deploy`
1. **No Promote Without Proven Rollback, Budget Ceiling & PII-Free Telemetry:** Require an immutable previous artifact/image tag, a 5-minute staging-rehearsed rollback, and hard quota/billing alerts before any card touches cloud infrastructure. Strip all PII before logs leave containers.
2. **Offline-First, Least-Privilege CI with Strict Public/Private Separation:** Pin GitHub Action versions/SHAs, set `permissions: contents: read`, isolate any elevated job (such as a same-repo-only sticky PR summary comment job) with fork guards, run secret and dependency scans, and hard-block any `agents/private/` files from public repositories. Run live API calls only as manual post-gate smoke checks.

---

## 3. Working Rules & Decision Protocol

- **Zero-Dash Style Rule:** Zero em-dashes and zero en-dashes across all Markdown, code comments, logs, prompts, GitHub Issues/PRs/Project cards, and UI microcopy. Use periods, commas, colons, parentheses, or standard ASCII hyphens (`-`).
- **`$0` Overage Lock:** Pilot runs strictly within free/trial tiers (`$0` upfront cash, `$0` overages, `$0` unapproved paid API spend). Auto-upgrading plans and silent paid fallbacks are prohibited.
- **Honest Non-ZDR Disclosures:** Never describe free-tier redacted inference as enterprise zero-data-retention (ZDR). Enterprise ZDR endpoints (AWS Bedrock `mode: none`, Vertex AI with abuse-log exception) remain disabled until paid or sponsored credits are confirmed in writing.
- **Cal. Penal Code & UPL Hard Lines:** Enforce all-party consent (Cal. Penal Code sections 632 and 632.7) and non-advisory boundaries (Cal. Bus. & Prof. Code sections 6125-6126) in code and tests. Never treat legal guidance as an attorney-client relationship.
- **GitHub Issues & Projects Board Live Tracking:**
  - Every locked sprint task is mirrored to a sanitized GitHub Issue under the active sprint milestone and placed on the GitHub Projects board (`Backlog`, `Ready`, `In Progress`, `In Review`, `Done`) with `Role Owner`, `Wave`, `Retention Tier`, and `Story Points` fields.
  - Cards MUST move across columns in real time as work progresses:
    - **`Backlog`:** Deferred, held (e.g., Issue `#7`), or future-sprint work.
    - **`Ready`:** In the active locked sprint with all upstream dependencies/checkpoints satisfied.
    - **`In Progress`:** Active vertical-slice branch created and implementation underway.
    - **`In Review`:** PR opened against `main` referencing `Closes #<issue>` (or `Refs #<issue>`) with CI checks and 5-axis review active.
    - **`Done`:** Squash-merged to `main` with all Universal and Role-Specific Card-Completeness DoD checkboxes verified.
  - All GitHub Issues, PR comments, `docs/sprint-status.md`, and Project cards MUST remain strictly free of PII, secrets, private context paths (`agents/private/`, `private-context.md`), and internal Google Drive/Docs IDs or URLs.
- **Dual Complexity Scoring (Team-Estimated Story Points + Retrospective Token Cost):**
  - **Pre-Sprint Team Story Point Estimation:** Before locking any sprint (`v1.0 LOCKED`), `lead-swe`, `beaconstep-architect`, and the owning domain skill(s) jointly estimate every engineering task using the Modified Fibonacci scale (`1, 2, 3, 5, 8`) based on complexity, uncertainty, and cross-module touchpoints (not wall-clock hours). Any task estimated at `13+` points MUST be split into smaller vertical slices before lock. When estimates differ by more than one Fibonacci step, log a 1-line rationale and resolve to consensus before lock. Record agreed points in the sprint plan and on the mirrored GitHub Issue / Project board.
  - **Retrospective Token Cost Calculation (Closeout Only):** Do NOT track live token burn mid-wave (preserves Wave Caching and prevents context bloat). At sprint closeout / retrospective, run the `$0` offline sprint token-burn telemetry script (`S5-DEVOPS-02` / `#155`) over local session transcripts to calculate total tokens, uncached tokens (fresh input + output), cache hit %, model tier, and **Actual Tokens per Story Point** (total and uncached). Attribute token cost per issue directly when isolated, or transparently prorated by story points within a shared warm wave session.
  - **Predictive Calibration Loop & Longitudinal Retrospective Trend:** Maintain a trailing 3-sprint rolling average of tokens per story point (segmented by model tier where applicable) to forecast per-issue token cost before each sprint (`Predicted Tokens = Story Points x Rolling Tokens/Point`). In every sprint retrospective (`docs/releases/sprint-XX-signoff.md`), publish both a sanitized numeric **Predicted vs. Actual Token Cost** summary (flagging any issue exceeding `2x` predicted cost with its root cause) and a **Multi-Sprint Longitudinal Efficiency Table** comparing the trailing 3+ sprints side by side on Total Tokens, Cache Read, Uncached Burn, Cache Hit %, Coordinator Turns, Peak/Avg Context, Total & Uncached Tokens per Story Point, and Total & Uncached Tokens per Task, then update the rolling baseline for the next sprint.
- **Rulings Ledger Format:** Record every cross-module decision explicitly so nothing is hidden inside diffs:

```text
Ruling: <decision> | Why: <rationale> | Cost if wrong: <rework scope>
```

- **Conflict Escalation:** If a trade-off touches legal compliance, privacy/retention guarantees, external commitments, billing/budget caps, or irreversible production changes, pause immediately and escalate to the human owner.

---

## 4. Definition of Done (Card Completeness)

No card moves to `Done` on assumptions, partial merges, or verbal sign-offs. Every card must clear the universal gate plus every role-specific checkbox that applies to the files or boundaries it touches.

### 4.1 Universal Card-Completeness Gate

- [ ] **Committed Artifact & Objective Proof:** Linked PR, commit, or canonical doc paired with reproducible verification evidence tied to the merged state (exact test command, pass/fail counts, scan report, or `320px` screenshot). Never bare "tested locally" or "looks good."
- [ ] **GitHub Issue, Story Points & Project Board State:** Task is linked to its active milestone GitHub Issue (`Closes #<issue>` or `Refs #<issue>`), carries its team-estimated `Story Points` (`1, 2, 3, 5, 8`), moved cleanly through `Ready` -> `In Progress` -> `In Review` -> `Done` as work progressed, and `docs/sprint-status.md` is updated once at wave closeout with sanitized status.
- [ ] **Sprint Closeout Token Calibration (Retrospective Gate):** At sprint closeout, `docs/releases/sprint-XX-signoff.md` records offline `$0` transcript telemetry with a multi-sprint longitudinal comparison table (total tokens, cache hit %, uncached burn, turns, peak/avg context, actual total & uncached tokens per story point and per task), predicted vs. actual variance (`> 2x` outliers explained), and updated trailing 3-sprint rolling baseline (strictly numeric/sanitized; zero raw prompts, PII, secrets, or local paths).
- [ ] **Complete Inside the Card:** Every acceptance criterion is verified complete inside the card itself with zero dangling `TODO` stubs, temporary workarounds, undocumented manual steps, or silent deferrals. Any out-of-scope edge case or cut scope is split into a linked follow-up card or logged with a `Ruling:`.
- [ ] **Zero Blocking Review Findings:** Zero unresolved `Critical` or `Required` findings from the 5-axis review gate.
- [ ] **Boundary & Budget Declaration:** Any new entry point or external integration declares its retention tier (`local`, `zdr`, or `redacted_non_zdr`), fail-closed fallback, adapter port seam, and `$0` free-tier ceiling.
- [ ] **Repo & Board Hygiene:** Zero em-dashes, zero en-dashes, zero real PII, zero secrets, zero internal Drive IDs/URLs, and zero `agents/private/` files in the diff, test fixtures, Issues, PR comments, or Project cards.

### 4.2 Role-Specific Non-Negotiable Checkboxes

Apply every group whose domain a card touches:

- **Architect / Lead SWE:**
  - [ ] Updated ADR or contract note plus logged `Ruling:` for any trade-off.
  - [ ] Vertical slice (~100 to 250 lines) cleanly scoped to adapter ports with zero vendor SDK leaks into core orchestration.
- **Voice / Telephony:**
  - [ ] Verbatim Script A-E catalog (zero ad-hoc phrasing, zero unverified phone numbers, `PILOT_INBOUND_DID` separated from external intake lines) and EN/ES DTMF parity.
  - [ ] Upfront Cal. Penal Code 632/632.7 + UPL gate blocking pre-opt-in capture, with Script E returned on opt-out/Press 9.
  - [ ] Max-2 retries, non-blocking `ctx.waitUntil` call-connect pre-warming (`30000 ms`), and offline webhook-signature + idempotency tests.
- **Privacy / Security:**
  - [ ] Zero secrets, real PII, or `agents/private/` files; third-party SDK telemetry explicitly disabled (`mip_opt_out=true`, `telemetryEnabled=false`).
  - [ ] Logs restricted strictly to allowlisted keys (`cid`, `stage`, `status`, `ms` on Worker; `cid`, `status`, `entity_count`, `ms` on redactor).
  - [ ] Trust boundaries verified fail-closed (`RedactionGate` EN+ES NER, `verifyWebhook`, auth, `openapi_url=None`, rate limits).
- **Frontend / A11y:**
  - [ ] Semantic HTML (no `div` click handlers), keyboard-only navigation with `3px solid #A0510A` `:focus-visible` rings, strict `script-src 'self'` CSP compliance, and zero third-party font CDNs.
  - [ ] `>= 4.5:1` AA contrast (`7:1` AAA target; `#D9822B` normal text only on `#12243F`, never on `#1B365D`), `>= 48px` tap targets (including `tel:` and `/privacy` links), and Option 5 brand marks where branded.
  - [ ] Clean `320px` EN/ES reflow (25% to 35% Spanish expansion tolerance, dynamic `<html lang>`, zero horizontal scroll).
- **QA / Evals:**
  - [ ] Deterministic, isolated offline tests with synthetic fixtures only (zero real PII, zero arbitrary sleeps).
  - [ ] 100% pass rate on critical safety invariants (consent, fail-closed redaction, non-advisory refusal) with zero skipped critical checks.
  - [ ] Failing-before / passing-after proof for bug fixes.
- **DevOps / Deploy:**
  - [ ] CI-deployed via SHA-pinned GitHub Actions with top-level `permissions: contents: read` (and fork-guarded job-scoped elevation only where approved).
  - [ ] Verified PII-free structured logs and free-tier quota/budget alerts configured before any card touches cloud.
  - [ ] Single-command rollback to prior immutable artifact verified before release.

### 4.3 Explicitly Banned "Almost Done" Traps

- Closing cards with `skip`, `xfail`, or deleted assertions to turn CI green.
- Leaving GitHub Projects board cards stale until sprint close, or bulk-moving cards to `Done` without merged PR and test proof.
- Manual-only spot checks replacing automated tests, or waiving refusal evals after a "minor" prompt tweak.
- "Follow-up hardening/polish ticket later" for missing auth, redaction, Spanish copy, contrast, focus states, mobile reflow, rollback steps, PII log checks, or billing alerts.
- "Pilot-only, security can wait" or citing vendor "no training" policies as proof of zero data retention (ZDR).
- "Deployed from a laptop" or "merged to main equals done."
- English-only happy paths, ad-hoc script phrasing, unverified phone numbers, or deferred consent/DTMF/fallback wiring.

---

## 5. Team Covenant & DoD Acceptance Log

Note: On December 18, 2026, all five specialist roles voted `ACCEPT WITH ADDITION` on DoD v1.1 (incorporated in Section 4). On December 19, 2026, the human owner and all seven roles ratified v1.2 adding live GitHub Issues and Projects board tracking as a universal covenant and DoD requirement. On December 25, 2026, the human owner approved v1.3 adding team-estimated Agile Story Points, retrospective offline token-cost calculation, and the trailing 3-sprint predictive calibration loop starting in Sprint 5.

| Role Skill | Covenants & DoD Status | Accepted Date |
| --- | --- | --- |
| `beaconstep-architect` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
| `lead-swe` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
| `beaconstep-voice-telephony` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
| `beaconstep-privacy-security` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
| `beaconstep-frontend-a11y` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
| `beaconstep-qa-evals` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
| `beaconstep-devops-deploy` | `ACCEPTED (v1.2, Dec 19, 2026)` | December 19, 2026 |
