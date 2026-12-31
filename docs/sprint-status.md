# BeaconStep Sprint 8 Status Board (Sanitized)

- **Milestone:** `Sprint 8 / Live SMS Activation & Pre-Pilot Launch Hardening` (`#7`)
- **Plan Baseline:** [sprint-08-plan.md](releases/sprint-08-plan.md) (`23` unconditional pts across `9` engineering tasks + `1` human gate `#60`; `4` conditional live-SMS pts for `#174` gated on `#60`), aligned to Rulings `S8-1..S8-2`
- **Prior Baseline:** Sprint 7 **COMPLETE & SIGNED OFF** ([sprint-07-signoff.md](releases/sprint-07-signoff.md), `28` unconditional pts, `$0.00` actual spend)
- **Sprint 8 Actual Token Calibration (`scripts/report-sprint-tokens.mjs`, `77` turns, `23` pts):** `11.2M` total / `0.54M` uncached (`486,335` total / `23,361` uncached per pt, `96.0%` cache hit, `-30.5%` under total forecast)
- **Governance Active:** Covenants v1.3+ (`docs/governance/covenants.md`), Agent GitOps Policy v1.3+ (`#154`), `docs/SPRINT_POLICY.md` (GitHub canonical + advisory `qa:cloud`), ADR-001..ADR-004, Rulings `S8-1..S8-2`
- **Budget Lock:** `$0` unapproved spend, `$0` overages, `$0` paid API spend; sole carried exception (`Ruling S4-5`) for `#60`; enterprise ZDR stays `enabled: false` pending `#7`
- **Held / Tracked Backlog:** `#7` (ZDR/carrier credits), `#60` (Twilio campaign **In Review**), `#65` (fiscal sponsor shield), `#210` (pre-onboarding CA counsel sign-off), `#174` (Wave 2 turnkey live SMS flip gated on `#60`), Sprint 9 `ADR-004` Stage 2A (`#232..#235`, migration `0008`), Sprint 10 Stage 2B (`#236..#237`, `#160`, `#240`, `#241`)
- **Sprint State:** **`SPRINT 8 UNCONDITIONAL SCOPE COMPLETE & SIGNED OFF (23/23 PTS; #60 TWILIO IN REVIEW; #174 TURNKEY-READY)`**
- **Last Updated:** December 30, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S8-0` | Wave 0: `S8-CI-01` (`#244`), `S8-SMS-01` (`#245` / PR `#250`), `S8-BUG-01` (`#224`), Rulings `S8-1..S8-2` (`PR #251`), Human Gate `#60` Twilio campaign submitted (**In Review**) | `CLEARED` |
| `CP-S8-1` | Wave 1: `S8-SMS-02` (`#246` / PR `#252`), `S8-SMS-03` (`#247` / PR `#253`), `S8-SMS-05` (`#159`), `S8-VOICE-01` (`#239`), `S8-QA-00` (`#248` / PR `#254`) | `CLEARED` |
| `CP-S8-2` | Wave 2 (Conditional on `#60` approval): `S8-SMS-04` + `S8-QA-01` (`#174` turnkey 15-min live SMS flip + mobile/landline QA) | `HELD (#60 IN REVIEW)` |
| `CP-S8-3` | Wave 3: `S8-LEAD-01` (`#249` 5-axis sign-off, token calibration, status closeout, Sprint 9 `ADR-004` readiness gate) | `CLEARED` |

---

## Sprint 8 Engineering Task Tracker (`23/23` Unconditional Pts Done + `4` Conditional Pts Held on `#60`)

| Wave | Task ID | Issue | Pts | Owner | Retention | Status | PR / Evidence |
| :-: | --- | --- | :-: | --- | --- | --- | --- |
| 0 | `S8-HUMAN-01` | `#60` | `Gate` | `role:human(Lee)` | `local` | `In Review` | Twilio campaign review form submitted (Dec 30, 2026); status `In Review` on Twilio console |
| 0 | `S8-CI-01` | `#244` | `1` | `beaconstep-devops-deploy` | `local` | `Done` | PR `#251` (`71be950`, hygiene-only fast-path on PR + push to `main`, skip Python matrix, single `ci-gate`) |
| 0 | `S8-SMS-01` | `#245` | `2` | `beaconstep-frontend-a11y` + `beaconstep-privacy-security` | `local` | `Done` | PR `#250` (`d1f824c`, EN/ES TCR compliance on `/sms`, `/terms`, `/privacy`) + closed via PR `#251` |
| 0 | `S8-BUG-01` | `#224` | `2` | `lead-swe` + `beaconstep-privacy-security` | `local` | `Done` | PR `#251` (`71be950`, cleaned `.agents/skills/beaconstep-jackie/SKILL.md`, removed `~/.gemini` path, aligned to `BeaconStep-private`) |
| 1 | `S8-SMS-02` | `#246` | `3` | `beaconstep-devops-deploy` + `beaconstep-voice-telephony` | `local` | `Done` | PR `#252` (`79f909a`, `Ruling S8-1` `PILOT_INBOUND_DID` runtime secret, `check-sms-deploy-guard.mjs`, `docs/runbooks/sms-live-activation.md`) |
| 1 | `S8-SMS-03` | `#247` | `3` | `beaconstep-architect` + `beaconstep-privacy-security` | `local` | `Done` | PR `#253` (`644e4bc`, per-caller daily cap, `QuotaGovernor` `sms_outbound` cap, kill switch, PII-free logs) |
| 1 | `S8-SMS-05` | `#159` | `5` | `beaconstep-voice-telephony` + `beaconstep-devops-deploy` | `local` | `Done` | PR `#254` (`0007_sms_nudge_telemetry.sql`, `D1SmsNudgeStore`, `sms-nudge.ts`, 1-nudge cap, `STOP`/`DELETE` cancel, numeric telemetry) |
| 1 | `S8-VOICE-01` | `#239` | `3` | `beaconstep-voice-telephony` + `beaconstep-qa-evals` | `local` | `Done` | PR `#254` (16 EN/ES multi-turn reentry/court dialogues + hardened EN/ES UPL guardrails in `injection-guard.ts`) |
| 1 | `S8-QA-00` | `#248` | `2` | `beaconstep-qa-evals` | `local` | `Done` | PR `#254` (`tests/e2e/sprint8-sms-integration.test.ts`; `37/37` Vitest files, `230/230` tests PASS, `0` skipped) |
| 2 | `S8-SMS-04` | `#174` | `2` (Cond.) | `beaconstep-devops-deploy` + `beaconstep-voice-telephony` | `local` | `Held (#60)` | Turnkey 15-min flip (`wrangler secret put PILOT_INBOUND_DID` + `SMS_ENABLED="true"`) once Twilio approves `#60` |
| 2 | `S8-QA-01` | `#174` | `2` (Cond.) | `beaconstep-qa-evals` + `role:human(Lee)` | `local` | `Held (#60)` | Live mobile + landline QA matrix (`docs/releases/sprint-08-live-sms-qa.md`) once Twilio approves `#60` |
| 3 | `S8-LEAD-01` | `#249` | `2` | `lead-swe` | `local` | `Done` | [sprint-08-signoff.md](releases/sprint-08-signoff.md) (5-axis PASS, `486k` total / `23.4k` uncached per pt, `$0.00` spend) |
