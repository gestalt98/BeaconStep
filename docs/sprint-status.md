# BeaconStep Sprint 2 Status Board (Sanitized)

- **Milestone:** `Sprint 2 / Pre-Pilot`
- **Plan Baseline:** Sprint 2 Atomized Plan v1.0 Locked (19 tasks, Waves 0 to 4, Rulings S2-1 to S2-12)
- **Governance Loaded at Wave 0:** Covenants v1.2 and Agent GitOps Policy v1.1 (verified active)
- **Budget Cap:** `$0` upfront cash, `$0` overages, `$0` unapproved paid API spend
- **Held Out of Sprint 2:** Issue `#7` (carrier/ZDR credit gates; enterprise ZDR stays `enabled: false`)
- **Last Updated:** December 19, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S2-0` | Wave 0: Templates, `docs/sprint-status.md`, `.githooks` hygiene, CI sticky summary | `IN PROGRESS` |
| `CP-S2-1` | Wave 1: Full `npm audit` = 0, empty `LEGACY_ALLOWLIST`, `#5` code + offline QA 100% green | `PENDING` |
| `CP-S2-2` | Wave 2: `src/index.ts`, CI staging Workers+D1 & Cloud Run EN/ES cold start, 5-min rollback | `PENDING` |
| `CP-S2-3` | Wave 3: Staging fail-closed chaos + controlled `LIVE_SMOKE=true` (<= 5 prompts) | `PENDING` |
| `CP-S2-4` | Wave 4: 5-axis release sign-off (`GO FOR SPRINT 3 LIVE CALL QA` / `NO-GO`) | `PENDING` |

---

## Sprint 2 Task Tracker (19 Vertical-Slice Tasks)

| Wave | Task ID | Issue | Owner | Retention | Status |
| --- | --- | --- | --- | --- | --- |
| 0 | `S2-LEAD-01` | `#11` | `lead-swe` | `local` | `In progress` |
| 0 | `S2-DEVOPS-01` | `#12` | `beaconstep-devops-deploy` | `local` | `Backlog` |
| 0 | `S2-DEVOPS-02` | `#13` | `beaconstep-devops-deploy` | `local` | `Backlog` |
| 1 | `S2-DEVOPS-03` | `#14` | `beaconstep-devops-deploy` | `local` | `Backlog` |
| 1 | `S2-LEAD-02` | `#15` | `lead-swe` | `local` | `Backlog` |
| 1 | `S2-PRIV-01` | `#16` | `beaconstep-privacy-security` | `redacted_non_zdr` | `Backlog` |
| 1 | `S2-VOICE-01` | `#17` | `beaconstep-voice-telephony` | `local` | `Backlog` |
| 1 | `S2-VOICE-02` | `#18` | `beaconstep-voice-telephony` | `local` | `Backlog` |
| 1 | `S2-FE-01A` | `#19` | `beaconstep-frontend-a11y` | `local` | `Backlog` |
| 1 | `S2-FE-01B` | `#20` | `beaconstep-frontend-a11y` | `local` | `Backlog` |
| 1 | `S2-QA-01` | `#21` | `beaconstep-qa-evals` | `local` | `Backlog` |
| 2 | `S2-ARCH-01` | `#22` | `beaconstep-architect` | `local` | `Backlog` |
| 2 | `S2-ARCH-02` | `#23` | `beaconstep-architect` | `local` | `Backlog` |
| 2 | `S2-DEVOPS-04` | `#24` | `beaconstep-devops-deploy` | `local` | `Backlog` |
| 2 | `S2-DEVOPS-05` | `#25` | `beaconstep-devops-deploy` | `local` | `Backlog` |
| 2 | `S2-DEVOPS-06` | `#26` | `beaconstep-devops-deploy` | `local` | `Backlog` |
| 3 | `S2-QA-02` | `#27` | `beaconstep-qa-evals` | `local` | `Backlog` |
| 3 | `S2-QA-03` | `#28` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Backlog` |
| 4 | `S2-LEAD-03` | `#29` | `lead-swe` | `local` | `Backlog` |

---

## Umbrella Milestone Issues (`Sprint 2 / Pre-Pilot`)

| Issue | Scope | Mapped Tasks | Status |
| --- | --- | --- | --- |
| `#4` | Phone-accessible sprint visibility | `S2-LEAD-01`, `S2-DEVOPS-01`, `S2-DEVOPS-02` | `In progress` |
| `#5` | CA counsel delta, verified intake numbers, `/privacy` | `S2-VOICE-01/02`, `S2-FE-01A/B`, `S2-QA-01/03`, `S2-ARCH-01/02` | `Ready` |
| `#6` | Cloud Run EN+ES Presidio, TCP 8080 probe, 5-min rollback | `S2-PRIV-01`, `S2-ARCH-01/02`, `S2-DEVOPS-04/05/06`, `S2-QA-02` | `Ready` |
| `#8` | GitOps vertical-slice PRs, `.githooks`, Wave 0 policy | `S2-LEAD-01`, `S2-DEVOPS-01`, `S2-DEVOPS-04/05` | `In progress` |
| `#9` | DevDependency upgrades, `node:sqlite`, CI audit gate | `S2-DEVOPS-03` | `Ready` |
| `#10` | Clean legacy dashes, empty `LEGACY_ALLOWLIST`, rulings sync | `S2-LEAD-02` | `Ready` |
| `#7` | Carrier/ZDR credit gates & A2P SMS lead time | Held out of Sprint 2 | `Held (Backlog)` |
