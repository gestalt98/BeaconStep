# BeaconStep Sprint 9 Status Board (Sanitized)

- **Milestone:** `Sprint 9 / Closed-Pilot Voice Fixes & Recovery Journeys Phase 1` (`#8`)
- **Prior Baseline:** Sprint 8 **COMPLETE & SIGNED OFF** ([sprint-08-signoff.md](releases/sprint-08-signoff.md), `23` unconditional pts, `$0.00` actual spend)
- **Governance Active:** Covenants v1.3+ (`docs/governance/covenants.md`), Agent GitOps Policy v1.3+ (`#154`), `docs/SPRINT_POLICY.md`, ADR-001..ADR-005, Rulings `S9-1..S9-2`, [recovery-journeys-product-brief.md](product/recovery-journeys-product-brief.md)
- **Budget Lock:** `$0` unapproved spend, `$0` overages, `$0` paid API spend; enterprise ZDR stays `enabled: false` pending `#7`
- **Held / Tracked Backlog:** `#7` (ZDR/carrier credits), `#65` (fiscal sponsor shield), `#210` (pre-onboarding CA counsel sign-off), Sprint 10 `ADR-004` Stage 2A (`#232..#235`, reserved migration `0008`), Recovery Journeys Phase 2-5 (`#272`..`#275`)
- **Sprint State:** **`SPRINT 9 COMPLETE & SIGNED OFF (20/20 PTS; 7/7 PILOT ISSUES CLOSED; READY FOR STAGING -> PROD DEPLOY)`**
- **Last Updated:** January 2, 2027

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S9-0` | Wave 0: Recovery Journeys Product Brief, Rulings `S9-1..S9-2`, P0 bugs `#265`, `#266`, `#267` (`PR #276`) | `CLEARED` |
| `CP-S9-1` | Wave 1: Belen EN/ES opening script `#268`, verified Sonoma resources `#269` (`0010`), `caller_journeys` D1 store `#270` (`0009`) (`PR #277`) | `CLEARED` |
| `CP-S9-2` | Wave 2: Recovery Journeys v1 Option B hybrid multi-journey detection, return-call state & referral SMS `#271` (`PR #278`) | `CLEARED` |
| `CP-S9-3` | Wave 3: 5-axis Sprint 9 sign-off ([sprint-09-signoff.md](releases/sprint-09-signoff.md)) & status closeout | `CLEARED` |

---

## Sprint 9 Engineering Task Tracker (`20/20` Pts Done)

| Wave | Task ID | Issue | Pts | Owner | Retention | Status | PR / Evidence |
| :-: | --- | --- | :-: | --- | --- | --- | --- |
| 0 | `S9-DOCS-01` | Brief + Rulings | `1` | `beaconstep-architect` + `lead-swe` | `local` | `Done` | PR `#276` (`recovery-journeys-product-brief.md`, Rulings `S9-1..S9-2`, Milestone `#8`) |
| 0 | `S9-BUG-01` | `#265` | `3` | `beaconstep-voice-telephony` + `beaconstep-privacy-security` | `local` | `Done` | PR `#276` (upfront DTMF-only PIN gate, `finishOnKey="#"`, `4-32` digits, 3-retry short hangup EN/ES) |
| 0 | `S9-BUG-02` | `#266` | `2` | `beaconstep-voice-telephony` | `local` | `Done` | PR `#276` (drop `enhanced="true"`, restore `speechTimeout="auto"`, direct post-disclosure inference) |
| 0 | `S9-BUG-03` | `#267` | `2` | `beaconstep-voice-telephony` | `local` | `Done` | PR `#276` (tappable runtime phone number in EN/ES inbound SMS fallback `<= 160` GSM-7) |
| 1 | `S9-SCRIPT-01` | `#268` | `2` | `belen` + `beaconstep-qa-evals` | `local` | `Done` | PR `#277` (new 7-journey Belen opening/return scripts + triage prompt, EN/ES `usted` parity) |
| 1 | `S9-DATA-01` | `#269` | `3` | `beaconstep-architect` + `beaconstep-voice-telephony` | `local` | `Done` | PR `#277` (`0010_recovery_journey_resources.sql`, `resources.json`, 21 verified rows in SMS allowlist) |
| 1 | `S9-DB-01` | `#270` | `2` | `beaconstep-architect` + `beaconstep-privacy-security` | `local` | `Done` | PR `#277` (`0009_caller_journeys.sql`, `JourneyStore` port, `D1JourneyStore`, atomic `deleteCallerData`) |
| 2 | `S9-JOURNEY-01` | `#271` | `4` | `beaconstep-voice-telephony` + `beaconstep-architect` | `local` | `Done` | PR `#278` (Option B hybrid multi-journey detection, tag stripping, return-call state, referral SMS; `39/39` suites / `234/234` tests) |
| 3 | `S9-LEAD-01` | Closeout | `1` | `lead-swe` | `local` | `Done` | [sprint-09-signoff.md](releases/sprint-09-signoff.md) (5-axis PASS, `$0.00` spend, live deploy checklist) |
