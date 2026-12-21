# BeaconStep Sprint 3 Status Board (Sanitized)

- **Milestone:** `Sprint 3 / Live Call QA & Pre-Pilot`
- **Plan Baseline:** Sprint 3 Atomized Plan v1.0 Locked (19 engineering tasks including `S3-DEVOPS-04`, Waves 0 to 4, Rulings `S3-1` to `S3-8`)
- **Governance Active:** Covenants v1.2, Agent GitOps Policy v1.1, ADR-001 + Sprint 2 Addendum v2 + Sprint 3 Addendum v3
- **Budget Actuals:** `$0.00` upfront cash, `$0.00` overages, `$0.00` paid API spend (enterprise ZDR `enabled: false`; SMS deferred to Sprint 4 `#60`)
- **Held / Backlog:** `#7` (carrier/ZDR credit gates), `#60` (US SMS verification), `#66` (low-vision font pack), `#85` (nonprofit/partner entity handling), `#87` (staging URL naming cleanup)
- **Sprint State:** **`COMPLETE (19/19 Engineering Tasks Done; WEBSITE LIVE ON beaconstep.org / PUBLIC VOICE HELD PENDING #65)`**
- **Release Sign-Off:** [sprint-03-signoff.md](releases/sprint-03-signoff.md)
- **Last Updated:** December 21, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S3-0` | Wave 0: ADR-001 v3 + Rulings `S3-1..S3-8`, Node 24 CI pins, staging refresh (`50694083659`), Cloudflare prod zone hardening + prod D1 (`a475e640-2e4c-4443-95d1-05cf21312688`) | `CLEARED` |
| `CP-S3-1` | Wave 1: Persistent D1 `QuotaGovernor`, `gemini -> groq` failover, E.164/replay/GC, ES ASR redactor + red-team, `/api/notes/summary`, companion UX & print | `CLEARED` |
| `CP-S3-2` | Wave 2: Live `/webhooks/turn` + 0.90x SSML + Press-0 directory on staging (`50709358928`, `50709361813`), prod CI/CD + monitor (`50866286718`), live `beaconstep.org` (`50864915767`) & `beaconstep-redactor-prod` (`50860542276`) | `CLEARED` |
| `CP-S3-3` | Wave 3: 18-case golden evals (`#103`), live `10/10` Gemini+Groq failover smoke (`50870517672`), live `200`/`410` delete replay & Twilio HMAC (`50868741587`), live bilingual EN/ES PSTN call QA (`50874361805`), mobile A11y & 4-surface zero-PII audit (`#111`) | `CLEARED` |
| `CP-S3-4` | Wave 4: 5-axis `lead-swe` sign-off (`S3-LEAD-01`), rollback readiness proof, pilot readiness ruling | `CLEARED` |

---

## Human Prerequisite Tasks (`role:human(Lee)`)

| Issue | Task ID | Priority | Status |
| --- | --- | --- | --- |
| `#59` | `S3-HUMAN-01` | `P0` | `Done` |
| `#61` | `S3-HUMAN-03` | `P0` | `Done` |
| `#62` | `S3-HUMAN-04` | `P0` | `Done` |
| `#64` | `S3-HUMAN-06` | `P0` | `Done` |
| `#63` | `S3-HUMAN-05` | `P0` | `Verified by human owner live EN/ES calls (ready to close)` |
| `#65` | `S3-HUMAN-07` | `P1` | `Open (gates flipping prod STATIC_IVR_ONLY="false")` |
| `#60` | `S3-HUMAN-02` | `Held (S4)` | `Backlog` |

---

## Sprint 3 Engineering Task Tracker (19 Vertical-Slice Tasks, 19/19 Done)

| Wave | Task ID | Issue | Owner | Retention | Status | PR / Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `S3-DEVOPS-04` | `#86` | `beaconstep-devops-deploy` | `local` | `Done` | PR `#88` (prod D1 + Cloudflare zone hardened) |
| 0 | `S3-ARCH-01` | `#67` | `beaconstep-architect` | `local` | `Done` | PR `#89` (ADR v3, Rulings S3-1..S3-8, Groq limits) |
| 0 | `S3-DEVOPS-01` | `#68` | `beaconstep-devops-deploy` | `local` | `Done` | PR `#90` + `deploy-staging.yml` run `50694083659` |
| 1 | `S3-ARCH-02` | `#69` | `beaconstep-architect` | `local` | `Done` | PR `#91` (`0002_quota_counters.sql`, `D1QuotaStore`) |
| 1 | `S3-PRIV-01` | `#71` | `beaconstep-privacy-security` | `local` | `Done` | PR `#92` (`deriveAnonId`, webhook replay/caps, D1 GC) |
| 1 | `S3-ARCH-03` | `#70` | `beaconstep-architect` | `redacted_non_zdr` | `Done` | PR `#93` (`FailoverLlmAdapter` Gemini -> Groq) |
| 1 | `S3-PRIV-02` | `#72` | `beaconstep-privacy-security` | `local` | `Done` | PR `#95` (ES ASR redactor recall + 44-case red-team) |
| 1 | `S3-ARCH-04` | `#73` | `beaconstep-architect` | `local` | `Done` | PR `#96` (`POST /api/notes/summary`, non-burning `jti`) |
| 1 | `S3-FE-01` | `#74` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#97` (`/notes#token=` scrub, checkmarks, `?lang=es`) |
| 1 | `S3-FE-02` | `#75` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#98` (`@media print` checklist, `/steps` hero CTA) |
| 2 | `S3-VOICE-01` | `#76` | `beaconstep-voice-telephony` | `redacted_non_zdr` | `Done` | PR `#99` (multi-turn `/webhooks/turn`, `?st=` HMAC) |
| 2 | `S3-VOICE-02` | `#77` | `beaconstep-voice-telephony` | `local` | `Done` | PR `#101` (Belen 0.90x SSML, Press-0 dir, `SMS_ENABLED`) |
| 2 | `S3-DEVOPS-02` | `#78` | `beaconstep-devops-deploy` | `local` | `Done` | Runs `50709358928`, `50709361813`, `50874361805` |
| 2 | `S3-DEVOPS-03` | `#79` | `beaconstep-devops-deploy` | `local` | `Done` | PR `#100` (`deploy-production.yml`, `monitor-health.yml`) |
| 2 | `S3-ARCH-05` | `#80` | `beaconstep-architect` | `local` | `Done` | PR `#102` + Runs `50860542276`, `50864915767`, `50866286718` |
| 3 | `S3-QA-01` | `#81` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Done` | PR `#103` (18-scenario Sonoma evals, `<= 10` live smoke) |
| 3 | `S3-QA-02` | `#82` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Done` | PRs `#104`, `#105`, `#107`, `#108`, `#109` + Runs `50868741587`, `50870517672` |
| 3 | `S3-QA-03` | `#83` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Done` | PRs `#110`, `#111` (live EN/ES PSTN QA, mobile A11y, 4-surface audit) |
| 4 | `S3-LEAD-01` | `#84` | `lead-swe` | `local` | `Done` | Sign-off report (`docs/releases/sprint-03-signoff.md`) |
