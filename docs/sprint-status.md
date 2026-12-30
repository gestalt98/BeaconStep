# BeaconStep Sprint 8 Status Board (Sanitized)

- **Milestone:** `Sprint 8 / Live SMS Activation & Pre-Pilot Launch Hardening` (`#7`)
- **Plan Baseline:** [sprint-08-plan.md](releases/sprint-08-plan.md) (`23` unconditional pts across `9` engineering tasks + `1` human gate `#60`; `4` conditional live-SMS pts for `#174` gated on `#60`), aligned to Rulings `S8-1..S8-2`
- **Prior Baseline:** Sprint 7 **COMPLETE & SIGNED OFF** ([sprint-07-signoff.md](releases/sprint-07-signoff.md), `main` at `f285969`, `28` unconditional pts, `$0.00` actual spend, `0001..0006` live on staging & production, `#187` `help@beaconstep.org` cleared)
- **Token-Burn Forecast (S6 + S7 Rolling Baseline: `~700k` total / `31,698` uncached per pt after `/compact`):** `~16.1M` total / `~0.73M` uncached (`23` unconditional pts; `~18.9M` / `~0.86M` including conditional `#174`)
- **Governance Active:** Covenants v1.3+ (`docs/governance/covenants.md`), Agent GitOps Policy v1.3+ (`#154` wave resets & model pinning), `docs/SPRINT_POLICY.md` (GitHub canonical + advisory `qa:cloud`), ADR-001..ADR-004, Rulings `S8-1..S8-2`
- **Budget Lock:** `$0` unapproved spend, `$0` overages, `$0` paid API spend; sole human-owner-approved exception carried (`Ruling S4-5`): `<= $25` one-time + `$2/mo` Sole Proprietor A2P 10DLC vetting on existing `707` DID (`#60`) OR `$0` Toll-Free verification; enterprise ZDR stays `enabled: false` pending `#7`
- **Held / Tracked Backlog:** `#7` (ZDR/carrier credits), `#60` (external A2P 10DLC / Toll-Free vetting), `#65` (fiscal sponsor shield), `#210` (pre-onboarding CA counsel sign-off on 20-person Tester Acknowledgment), Sprint 9 `ADR-004` Stage 2A (`#232..#235`, migration `0008`), Sprint 10 Stage 2B (`#236..#237`, `#160`, `#240`, `#241`)
- **Sprint State:** **`WAVE 0 IN PROGRESS (TECHNICAL TEAM ACCEPTED; S8-CI-01, S8-SMS-01, S8-BUG-01 ACTIVE)`**
- **Last Updated:** December 30, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S8-0` | Wave 0: `S8-CI-01` (hygiene-only non-code CI fast-path), `S8-SMS-01` (TCR compliance audit/patch on `/sms`, `/terms`, `/privacy`), `S8-BUG-01` (`#224` `beaconstep-jackie` scanner fix), planning/rulings sync (`Ruling S8-1..S8-2`); Human Gate `#60` carrier registration tracked | `IN PROGRESS` |
| `CP-S8-1` | Wave 1: `S8-SMS-02` (`PILOT_INBOUND_DID` runtime secret + fail-closed deploy guard + webhook runbook), `S8-SMS-03` (per-caller/daily SMS quota cap + kill switch), `S8-SMS-05` (`#159` opt-in 24h micro-nudge + `0007_sms_nudge_telemetry.sql`), `S8-VOICE-01` (`#239` Belen multi-turn evals), `S8-QA-00` (offline SMS integration suite) | `PENDING` |
| `CP-S8-2` | Wave 2 (Conditional on `#60`): `S8-SMS-04` (`#174` provision `PILOT_INBOUND_DID` secret + `SMS_ENABLED="true"` staging/prod), `S8-QA-01` (`#174` live mobile + landline QA matrix) | `HELD (#60)` |
| `CP-S8-3` | Wave 3: `S8-LEAD-01` (5-axis sign-off, S4..S8 token calibration, status closeout, Sprint 9 `ADR-004` readiness gate) | `PENDING` |

---

## Sprint 8 Engineering Task Tracker (`23` Unconditional Pts + `4` Conditional Pts)

| Wave | Task ID | Issue | Pts | Owner | Retention | Status | PR / Evidence |
| :-: | --- | --- | :-: | --- | --- | --- | --- |
| 0 | `S8-HUMAN-01` | `#60` | `Gate` | `role:human(Lee)` | `local` | `In Review` | Twilio campaign review form submitted (Dec 30, 2026); status `In Review` on Twilio console |
| 0 | `S8-CI-01` | `#244` | `1` | `beaconstep-devops-deploy` | `local` | `Ready for PR` | Hygiene-only CI fast-path on non-code PRs and non-code pushes to `main` + single `ci-gate` job (`.github/workflows/ci.yml`) |
| 0 | `S8-SMS-01` | `#245` | `2` | `beaconstep-frontend-a11y` + `beaconstep-privacy-security` | `local` | `Ready for PR` | EN/ES TCR compliance audit & patch on `/sms`, `/terms`, `/privacy` (exact sample messages + keyword alignment + non-sharing clause) |
| 0 | `S8-BUG-01` | `#224` | `2` | `lead-swe` + `beaconstep-privacy-security` | `local` | `Ready for PR` | Cleaned `.agents/skills/beaconstep-jackie/SKILL.md` (removed `~/.gemini` path & scanner triggers, aligned to `BeaconStep-private`) |
| 1 | `S8-SMS-02` | `#246` | `3` | `beaconstep-devops-deploy` + `beaconstep-voice-telephony` | `local` | `Pending` | Move `PILOT_INBOUND_DID` to runtime secret (`Ruling S8-1`), fail-closed deploy guard, Press-9 scope lock, `docs/runbooks/sms-live-activation.md` |
| 1 | `S8-SMS-03` | `#247` | `3` | `beaconstep-architect` + `beaconstep-privacy-security` | `local` | `Pending` | Per-caller/daily outbound SMS caps in `QuotaGovernor`, `SMS_ENABLED="false"` kill switch, allowlisted PII-free logs |
| 1 | `S8-SMS-05` | `#159` | `5` | `beaconstep-voice-telephony` + `beaconstep-devops-deploy` | `local` | `Pending` | Opt-in single 24h micro-nudge (1-nudge cap, zero case facts, `<= 160` GSM-7 EN/ES, `STOP`/`DELETE` cancel) + `0007_sms_nudge_telemetry.sql` |
| 1 | `S8-VOICE-01` | `#239` | `3` | `beaconstep-voice-telephony` + `beaconstep-qa-evals` | `local` | `Pending` | Multi-turn Belen EN/ES quality refinements + `15`-`20` offline `$0` synthetic reentry/court dialogue evals |
| 1 | `S8-QA-00` | `#248` | `2` | `beaconstep-qa-evals` | `local` | `Pending` | Offline SMS integration suite (`PILOT_INBOUND_DID` guard, quota fallback, 1-nudge cap & `STOP` cancel, `run-live-smoke.mjs` dry-run) |
| 2 | `S8-SMS-04` | `#174` | `2` (Cond.) | `beaconstep-devops-deploy` + `beaconstep-voice-telephony` | `local` | `Held (#60)` | Provision `PILOT_INBOUND_DID` runtime secret + flip `SMS_ENABLED="true"` (prod `STATIC_IVR_ONLY="true"`) + bind Twilio webhook |
| 2 | `S8-QA-01` | `#174` | `2` (Cond.) | `beaconstep-qa-evals` + `role:human(Lee)` | `local` | `Held (#60)` | Live mobile + landline QA matrix (`docs/releases/sprint-08-live-sms-qa.md`) |
| 3 | `S8-LEAD-01` | `#249` | `2` | `lead-swe` | `local` | `Pending` | 5-axis sign-off (`docs/releases/sprint-08-signoff.md`), token calibration, status closeout, Sprint 9 `ADR-004` readiness |
