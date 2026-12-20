# BeaconStep Sprint 3 Status Board (Sanitized)

- **Milestone:** `Sprint 3 / Live Call QA & Pre-Pilot`
- **Plan Baseline:** Sprint 3 Atomized Plan v1.0 Locked (19 engineering tasks including `S3-DEVOPS-04`, Waves 0 to 4, Rulings `S3-1` to `S3-8`)
- **Governance Active:** Covenants v1.2, Agent GitOps Policy v1.1, ADR-001 + Sprint 2 Addendum v2 + Sprint 3 Addendum v3
- **Budget Cap:** `$0` upfront cash, `$0` overages, `$0` unapproved paid API spend (enterprise ZDR stays `enabled: false`; SMS deferred to Sprint 4 `#60`)
- **Held / Backlog:** `#7` (carrier/ZDR credit gates), `#60` (US SMS verification), `#66` (low-vision font pack), `#85` (nonprofit/partner entity handling), `#87` (staging URL naming cleanup)
- **Sprint State:** `PAUSED (Resume at Wave 1: S3-PRIV-02 #72 and S3-ARCH-04 #73)`
- **Last Updated:** December 20, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S3-0` | Wave 0: ADR-001 v3 + Rulings `S3-1..S3-8`, Node 24 CI pins, staging refresh (`50694083659`), Cloudflare prod zone hardening + prod D1 (`a475e640-2e4c-4443-95d1-05cf21312688`) | `CLEARED` |
| `CP-S3-1` | Wave 1: Persistent D1 `QuotaGovernor`, `gemini -> groq` failover, E.164/replay/GC, ES ASR redactor + red-team, `/api/notes/summary`, companion UX & print | `IN PROGRESS (3/7 Done)` |
| `CP-S3-2` | Wave 2: Live `/webhooks/turn` + 0.90x SSML + Press-0 directory on staging, prod CI/CD + monitor, live `beaconstep.org` launch (`STATIC_IVR_ONLY=true`) | `PENDING` |
| `CP-S3-3` | Wave 3: 18-case golden evals, live `<= 10` prompt Gemini+Groq smoke, live `200`/`410` delete replay, live bilingual PSTN QA, mobile A11y & 4-surface zero-PII audit | `PENDING` |
| `CP-S3-4` | Wave 4: 5-axis `lead-swe` sign-off (`S3-LEAD-01`), production 5-min rollback proof, pilot readiness ruling | `PENDING` |

---

## Human Prerequisite Tasks (`role:human(Lee)`)

| Issue | Task ID | Priority | Status |
| --- | --- | --- | --- |
| `#59` | `S3-HUMAN-01` | `P0` | `Done` |
| `#61` | `S3-HUMAN-03` | `P0` | `Done` |
| `#62` | `S3-HUMAN-04` | `P0` | `Done` |
| `#64` | `S3-HUMAN-06` | `P0` | `Done` |
| `#63` | `S3-HUMAN-05` | `P0` | `Ready` (needed for Wave 3 `S3-QA-03`) |
| `#65` | `S3-HUMAN-07` | `P1` | `Ready` (gates flipping prod `STATIC_IVR_ONLY=false`) |
| `#60` | `S3-HUMAN-02` | `Held (S4)` | `Backlog` |

---

## Sprint 3 Engineering Task Tracker (19 Vertical-Slice Tasks)

| Wave | Task ID | Issue | Owner | Retention | Status | PR / Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `S3-DEVOPS-04` | `#86` | `beaconstep-devops-deploy` | `local` | `Done` | PR `#88` (prod D1 + Cloudflare zone hardened) |
| 0 | `S3-ARCH-01` | `#67` | `beaconstep-architect` | `local` | `Done` | PR `#89` (ADR v3, Rulings S3-1..S3-8, Groq limits) |
| 0 | `S3-DEVOPS-01` | `#68` | `beaconstep-devops-deploy` | `local` | `Done` | PR `#90` + `deploy-staging.yml` run `50694083659` |
| 1 | `S3-ARCH-02` | `#69` | `beaconstep-architect` | `local` | `Done` | PR `#91` (`0002_quota_counters.sql`, `D1QuotaStore`) |
| 1 | `S3-PRIV-01` | `#71` | `beaconstep-privacy-security` | `local` | `Done` | PR `#92` (`deriveAnonId`, webhook replay/caps, D1 GC) |
| 1 | `S3-ARCH-03` | `#70` | `beaconstep-architect` | `redacted_non_zdr` | `Done` | PR `#93` (`FailoverLlmAdapter` Gemini -> Groq) |
| 1 | `S3-PRIV-02` | `#72` | `beaconstep-privacy-security` | `local` | `Ready` | Next on resume |
| 1 | `S3-ARCH-04` | `#73` | `beaconstep-architect` | `local` | `Ready` | Next on resume |
| 1 | `S3-FE-01` | `#74` | `beaconstep-frontend-a11y` | `local` | `Backlog` | Unblocked after `#73` |
| 1 | `S3-FE-02` | `#75` | `beaconstep-frontend-a11y` | `local` | `Backlog` | Unblocked after `#74` |
| 2 | `S3-VOICE-01` | `#76` | `beaconstep-voice-telephony` | `redacted_non_zdr` | `Backlog` | Unblocked after `CP-S3-1` |
| 2 | `S3-VOICE-02` | `#77` | `beaconstep-voice-telephony` | `local` | `Backlog` | Unblocked after `#76` |
| 2 | `S3-DEVOPS-02` | `#78` | `beaconstep-devops-deploy` | `local` | `Backlog` | Unblocked after `#77`, `#74`, `#75` |
| 2 | `S3-DEVOPS-03` | `#79` | `beaconstep-devops-deploy` | `local` | `Backlog` | Unblocked (ready in Wave 2) |
| 2 | `S3-ARCH-05` | `#80` | `beaconstep-architect` | `local` | `Backlog` | Unblocked after `#78`, `#79` |
| 3 | `S3-QA-01` | `#81` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Backlog` | Unblocked after `#72`, `#77` |
| 3 | `S3-QA-02` | `#82` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Backlog` | Unblocked after `#78`, `#81` |
| 3 | `S3-QA-03` | `#83` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Backlog` | Unblocked after `#80`, `#82`, `#63` |
| 4 | `S3-LEAD-01` | `#84` | `lead-swe` | `local` | `Backlog` | Unblocked after `CP-S3-3` |
