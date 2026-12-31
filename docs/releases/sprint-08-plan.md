# BeaconStep Sprint 8 Plan: Live SMS Activation & Pre-Pilot Launch Hardening

- **Date:** December 29, 2026
- **Owners:** `beaconstep-architect`, `lead-swe`, `beaconstep-voice-telephony`, `beaconstep-devops-deploy`, `beaconstep-privacy-security`, `beaconstep-qa-evals`
- **Baseline Commit:** `main` at `9a00836` (Sprint 7 complete & signed off: `28/28` unconditional pts, `0001..0006` live on staging & production, `AI Studio Sprint Gate` live, non-code fast-path CI live, `#187` `help@beaconstep.org` **CLOSED & CLEARED**)
- **Primary Sprint 8 Goal:** Complete US carrier SMS vetting (`#60`), harden SMS operational controls, deliver opt-in single follow-up SMS micro-nudges & PII-free delivery telemetry (`#159`), expand Belen multi-turn quality & golden-set reentry evals (`#239`), flip `SMS_ENABLED="true"` (`#174`) on staging and production (PIN-gated for `<= 20` closed-pilot testers while `STATIC_IVR_ONLY="true"` remains on prod pending `#65`/`#210`), verify live mobile + landline end-to-end QA, and resolve `#224` (`beaconstep-jackie` scanner flag).
- **Budget Lock:** `$0` unapproved spend, `$0` overages, `$0` paid API spend; sole human-owner-approved exception carried (`Ruling S4-5`): `<= $25` one-time + `$2/mo` Sole Proprietor A2P 10DLC vetting on existing `707` DID (`#60`, preserves Jackie's unified `707` voice+SMS sender rule), OR `$0` Toll-Free (`8xx`) verification if chosen.
- **Compliance Notice:** All California statutory notes (Cal. Penal Code 632/632.7, Bus. & Prof. Code 6125-6126, CalOPPA/CCPA) and FCC SMS rules (`47 CFR 64.1200(a)(10)`) are engineering guardrails only, not legal advice (`Requires Counsel Review` under `#210` and `#65` before public onboarding).
- **Token-Burn Forecast (S6 + S7 Rolling Baseline: `~700k` total / `31,698` uncached per pt after `/compact`):** `23` unconditional pts (`~16.1M` total / `~0.73M` uncached) + `4` conditional live-flip pts (`#174`, `~18.9M` total / `~0.86M` uncached). Run `/compact` before starting Wave 0.

---

## 1. Live SMS Readiness Audit (Exact Status as of Dec 29, 2026)

### Already Built, Tested & Deployed on Staging + Production (`main`)
- **Outbound GSM-7 Templates (`<= 160` chars, EN & ES):** Welcome Guide (`/steps`), Post-Call Summary (`/notes#c=` `10`-min TTL), Verified Sonoma Resource Referral (15 verified D1 rows across 7 domains in `0004`+`0005`), and Press-9 Opt-Out with `Reply STOP to opt out` and `Twilio 21614` landline tolerance.
- **Inbound Zero-LLM Keyword & FCC Router (`src/voice/sms-keywords.ts`):** Fail-closed Twilio HMAC signature verification on `POST /webhooks/sms`, deterministic keywords (`STEPS`, `HELP`, `LEGAL`, `988`/`CRISIS`, `ES`/`EN`, `DELETE`/`BORRAR`), and all 7 FCC opt-out keywords (`STOP`, `QUIT`, `END`, `REVOKE`, `OPT OUT`, `CANCEL`, `UNSUBSCRIBE` + Spanish `ALTO`/`BAJA`) with atomic `#c=`/`#a=` purge.
- **Unified Auth & Web Companion (`0006_unified_auth.sql`):** Single-PIN voice + `/notes` `15`-min `HttpOnly; Secure; SameSite=Strict` session cookie, `Cache-Control: no-store`, `WEB_SESSION_HMAC_KEY` provisioned on staging and production, and atomic 4-table `deleteCallerData()`.
- **Human Gate `#187` (`help@beaconstep.org`):** **CLEARED** (explicit + catch-all routing verified via delivered test message).

### Remaining Gaps Required to Bring SMS Live in Sprint 8
1. **External Carrier Vetting (`#60`, Human Gate):** Unregistered US 10DLC traffic is carrier-blocked (`Twilio 30034`). Must submit Sole Proprietor A2P 10DLC Brand + Campaign on the `707` DID (typical review 5 to 15 business days) OR `$0` Toll-Free verification (3 to 7 business days).
2. **Pre-Submission TCR / Carrier Copy Audit (`S8-SMS-01`):** Confirm live `https://beaconstep.org/sms`, `/terms`, and `/privacy` include every mandatory TCR reviewer element (program name, message frequency, "Msg & data rates may apply", `STOP`/`HELP`, `help@beaconstep.org`, exact sample messages matching code, and explicit non-sharing of SMS opt-in data with third parties - a top TCR rejection trigger).
3. **`PILOT_INBOUND_DID` Runtime Secret & Webhook Binding (`S8-SMS-02`, `Ruling S8-1`):** Move `PILOT_INBOUND_DID` out of plaintext `wrangler.toml` `[vars]` (`TBD_PILOT_DID` / `TBD_STAGING_DID`) into a provisioned Cloudflare Worker runtime secret alongside `TWILIO_FROM_NUMBER` (preserving Option A live `/` CTA once provisioned without committing phone numbers to public git), enforce a fail-closed deploy guard when `SMS_ENABLED="true"`, and bind Twilio Messaging Service inbound webhook to `https://beaconstep.org/webhooks/sms`.
4. **Per-Caller SMS Quota & Kill-Switch Verification (`S8-SMS-03`):** Verify daily outbound SMS cap in `QuotaGovernor` (`d1-quota-store.ts`), instant `SMS_ENABLED="false"` rollback, and PII-free structured logs (`cid`, `stage`, `status`, `ms` only).
5. **Live Flip & Real-Handset QA (`#174`, `S8-SMS-04` + `S8-QA-01`):** Flip `SMS_ENABLED="true"` on staging then production (keeping `STATIC_IVR_ONLY="true"` on prod so outbound SMS stays PIN-gated until `#65`/`#210` clear) and execute live mobile + landline QA.
6. **Skill Scanner Bug (`#224`, `S8-BUG-01`):** Resolve `ZIP_NOT_CLEAN` flag on `.agents/skills/beaconstep-jackie/SKILL.md` so all agent skills import cleanly.

---

## 2. Sprint 8 Stop/Go Checkpoints

| Gate | Wave | Exit Criteria |
| --- | :-: | --- |
| **`CP-S8-0`** | Wave 0 | `S8-CI-01` hygiene-only non-code CI fast-path merged; `#60` carrier registration submitted (TCR checklist verified on live `/sms`, `/terms`, `/privacy` via `S8-SMS-01`); `#224` `beaconstep-jackie` scanner bug fixed and merged. |
| **`CP-S8-1`** | Wave 1 | `PILOT_INBOUND_DID` runtime-secret migration + fail-closed deploy guard (`S8-SMS-02`), Twilio `/webhooks/sms` binding runbook, per-caller SMS quota cap (`S8-SMS-03`), opt-in 24h micro-nudge + `0007_sms_nudge_telemetry.sql` (`#159`), Belen multi-turn golden-set evals (`#239`), and offline SMS integration suite (`S8-QA-00`) merged and passing CI + `qa:cloud`. |
| **`CP-S8-2`** | Wave 2 | Conditional on `#60` carrier approval: `SMS_ENABLED="true"` deployed to staging and production (PIN-gated); live mobile + landline QA passes 100% (EN/ES `<= 160` GSM-7, `/notes#c=` `200 -> 410`, resource referral, keywords, FCC 7-keyword `STOP`, `21614` landline tolerance, zero PII in logs). |
| **`CP-S8-3`** | Wave 3 | 5-axis Tech Lead sign-off (`docs/releases/sprint-08-signoff.md`), token-burn calibration, `docs/sprint-status.md` closeout, and Sprint 9 `ADR-004` readiness check. |

---

## 3. Atomized Sprint 8 Task Plan (`23` Unconditional Pts + `4` Conditional Live-SMS Pts)

| Wave | Task ID | Issue | Pts | Owner Skill(s) | Retention | Scope & Acceptance Criteria |
| :-: | --- | --- | :-: | --- | --- | --- |
| 0 | `S8-HUMAN-01` | `#60` | `Gate` | `role:human(Lee)` | `local` | Submit Twilio Sole Proprietor A2P 10DLC Brand + Campaign on `707` DID (`Ruling S4-5`, preserves unified `707` voice+SMS sender) OR `$0` Toll-Free verification using live `/sms`, `/terms`, `/privacy`, and `help@beaconstep.org` (`#187` cleared). Also confirm **Press-9 Welcome SMS scope** while prod `STATIC_IVR_ONLY="true"` (PIN-gated only vs. open static IVR, per `sms-product-brief.md` Sec 5.4). |
| 0 | `S8-CI-01` | `#244` | `1` | `beaconstep-devops-deploy` | `local` | Run **hygiene-only** CI on non-code PRs and non-code merges to `main`: evaluate changed paths on `push` to `main` as well as `pull_request`, skip the Python matrix (`test (3.11/3.12/3.13)`) completely on non-code changes, and switch `main` branch protection required check to a single fast hygiene/gate job so non-code merges run only hygiene (~10s) without spinning up Python runners or Playwright. |
| 0 | `S8-SMS-01` | `#245` | `2` | `beaconstep-frontend-a11y` + `beaconstep-privacy-security` | `local` | Audit and patch `/sms`, `/terms`, `/privacy` (EN & ES) for 100% TCR compliance: program name, frequency, "Msg & data rates may apply", `STOP`/`HELP`, `help@beaconstep.org`, exact sample messages, and explicit SMS opt-in non-sharing clause. |
| 0 | `S8-BUG-01` | `#224` | `2` | `lead-swe` + `beaconstep-privacy-security` | `local` | Audit `.agents/skills/beaconstep-jackie/SKILL.md` for `ZIP_NOT_CLEAN` scanner triggers, clean phrasing/formatting, and confirm clean Gemini skill import (plus note `BeaconStep-private` overlay rename). |
| 1 | `S8-SMS-02` | `#246` | `3` | `beaconstep-devops-deploy` + `beaconstep-voice-telephony` | `local` | Move `PILOT_INBOUND_DID` from plaintext `wrangler.toml` `[vars]` to a provisioned runtime secret (`Ruling S8-1`), add fail-closed deploy guard blocking `SMS_ENABLED="true"` unless `PILOT_INBOUND_DID` and `TWILIO_FROM_NUMBER` are provisioned and valid E.164, lock Press-9 Welcome SMS behavior under `STATIC_IVR_ONLY="true"`, document Twilio Messaging Service `/webhooks/sms` + `TWILIO_FROM_NUMBER` binding runbook (`docs/runbooks/sms-live-activation.md`), and verify `POST /webhooks/sms` TwiML headers/XML + EN/ES `<= 160` calm fallback auto-reply. |
| 1 | `S8-SMS-03` | `#247` | `3` | `beaconstep-architect` + `beaconstep-privacy-security` | `local` | Verify/enforce per-caller and daily outbound SMS caps in `QuotaGovernor` (`d1-quota-store.ts`), instant `SMS_ENABLED="false"` kill switch, and PII-free structured logs (`cid`, `stage`, `status`, `ms` only) with unit tests. |
| 1 | `S8-SMS-05` | `#159` | `5` | `beaconstep-voice-telephony` + `beaconstep-devops-deploy` | `local` | **Pulled in from Sprint 9:** Implement opt-in single follow-up SMS micro-nudge (24h check-in, hard 1-nudge cap, zero case facts, `<= 160` GSM-7 EN/ES, instant `STOP`/`DELETE` cancel) + PII-free numeric delivery/bounce/opt-out telemetry (`0007_sms_nudge_telemetry.sql`). |
| 1 | `S8-VOICE-01` | `#239` | `3` | `beaconstep-voice-telephony` + `beaconstep-qa-evals` | `local` | **Pulled in from Sprint 9:** Multi-turn Belen EN/ES quality refinements and expanded golden-set reentry/court dialogue eval suite (`15`-`20` synthetic dialogues, 100% offline `$0`). |
| 1 | `S8-QA-00` | `#248` | `2` | `beaconstep-qa-evals` | `local` | Expand offline SMS integration suite covering `TBD_*` fail-closed guard, quota-cap exhaustion graceful fallback to spoken `/steps`, micro-nudge 1-cap & `STOP` cancel, and live-smoke script dry-run (`scripts/run-live-smoke.mjs`). |
| 2 | `S8-SMS-04` | `#174` | `2` (Cond.) | `beaconstep-devops-deploy` + `beaconstep-voice-telephony` | `local` | **Gated on `#60`:** Provision `PILOT_INBOUND_DID` runtime secret (`Ruling S8-1`, enabling Option A live `/` CTA without committing phone numbers to git), flip `SMS_ENABLED="true"` in `wrangler.toml` (keeping prod `STATIC_IVR_ONLY="true"`), deploy staging then production, and bind Twilio inbound webhook. |
| 2 | `S8-QA-01` | `#174` | `2` (Cond.) | `beaconstep-qa-evals` + `role:human(Lee)` | `local` | **Gated on `#60`:** Run live mobile + landline QA matrix (EN/ES `<= 160` GSM-7, `/notes#c=` `200 -> 410`, verified Sonoma resource referral, `STEPS`/`HELP`/`LEGAL`/`988`/`ES`/`EN`/`DELETE`/`BORRAR`, FCC 7-keyword `STOP`, landline `21614`, zero PII in Cloudflare/Twilio logs) and record `docs/releases/sprint-08-live-sms-qa.md`. |
| 3 | `S8-LEAD-01` | `#249` | `2` | `lead-swe` | `local` | 5-axis release sign-off (`docs/releases/sprint-08-signoff.md`), `scripts/report-sprint-tokens.mjs` calibration, `docs/sprint-status.md` sync, and Sprint 9 `ADR-004` readiness gate. |

*Note on Carrier Lead Time:* If `#60` carrier vetting is still pending at `CP-S8-1`, Waves 0, 1, and 3 close cleanly at `23/23` unconditional pts (`$0.00` spend), leaving `S8-SMS-04` + `S8-QA-01` (`#174`) as a 15-minute turnkey flip the day Twilio approves the campaign.

---

## 4. Architect Review & Atomized Backlog for `ADR-004` (Sprint 9 & Sprint 10)

### `@beaconstep-architect` Review of `docs/adr/adr-004-blinded-civic-proof-graph.md`
- **Verdict:** **Approved for Backlog Decomposition (Target Sprint 9+ after Sprint 8 Live SMS Launch).**
- **Verified Architectural Strengths:**
  - Strictly expand-only `0008_blinded_proof_graph.sql` (renumbered from `0007` per `Ruling S8-2` since Sprint 8 `#159` claims `0007_sms_nudge_telemetry.sql`) preserves 100% compatibility with `0001..0007` and 5-minute immutable rollback.
  - Decoupling mutable `phone_hmac` bindings from the root `anon_id` (`identity_phone_bindings`) resolves the 30 to 60 day Lifeline number recycling hazard.
  - Distinct HMAC keys (`RECOVERY_HMAC_KEY`, `PROOF_CHAIN_HMAC_KEY`) prevent cross-table correlation in D1.
  - Mandatory 2-of-N Quorum (`T3`) prevents unilateral takeover from shared-phone auto-logged-in Facebook/Instagram sessions.
- **Required Architectural Constraints Captured in Backlog Issues:**
  1. **Vendor Adapter Boundary:** Google and Meta OAuth/OIDC calls MUST sit behind a narrow `SocialOidcProviderAdapter` port in `src/ports/index.ts` (zero vendor SDKs in core logic).
  2. **Stage 2A vs. Stage 2B Decoupling:** Core True 2FA (`/api/notes/challenge` + `{ code, pin }`), `identity_phone_bindings`, and the 1-time `1`-`6` Personal Anchor (**Stage 2A, Sprint 9**) have **zero dependency** on `#65` fiscal sponsorship or external OAuth apps. Blinded Google/Facebook/Instagram OAuth adapters and `T3` migration (**Stage 2B, Sprint 10**) remain gated on `#65` entity sign-off + Jackie/Shark review (`Requires Counsel Review`).

### Atomized GitHub Backlog Issues Created (`24` Total Pts Across Sprints 9-10)

| Target | Task ID | Issue | Pts | Owner Skill(s) | Gate / Dependency |
| :---: | --- | --- | :-: | --- | --- |
| **Sprint 9 (Stage 2A)** | `S9-AUTH-01` | `#232` | `3` | `beaconstep-architect` + `beaconstep-privacy-security` | Post-Sprint 8 Live SMS |
| **Sprint 9 (Stage 2A)** | `S9-AUTH-02` | `#233` | `5` | `beaconstep-privacy-security` + `beaconstep-voice-telephony` | `#232` + `#174` Live SMS |
| **Sprint 9 (Stage 2A)** | `S9-AUTH-03` | `#234` | `5` | `beaconstep-voice-telephony` + `beaconstep-frontend-a11y` | `#232` |
| **Sprint 9 (Stage 2A)** | `S9-QA-01` | `#235` | `3` | `beaconstep-qa-evals` | `#232`..`#234` |
| **Sprint 10 (Stage 2B)** | `S10-AUTH-01` | `#236` | `5` | `beaconstep-architect` + `beaconstep-privacy-security` | `#65` Fiscal Sponsor + Jackie/Shark Sign-Off |
| **Sprint 10 (Stage 2B)** | `S10-AUTH-02` | `#237` | `3` | `beaconstep-privacy-security` + `beaconstep-frontend-a11y` | `#236` + `#210` Counsel Review |

---

## 5. Multi-Sprint Product Brief Allocation (Sprints 8, 9, 10 & Phase 2+)

Cross-referencing `docs/product/sms-product-brief.md`, `docs/adr/adr-004-blinded-civic-proof-graph.md`, `docs/punchlist.md`, and `docs/project-synthesis.md`:

| Horizon | Theme | Allocated Issues & Story Points | Budget & Gate Posture |
| :--- | :--- | :--- | :--- |
| **Sprint 8** (`23` + `4` cond. pts) | **Live SMS Launch, Micro-Nudges & Belen Quality** | `#60` (Human Gate), `S8-CI-01` (hygiene-only CI on non-code PRs/merges, `1`), `S8-SMS-01` (TCR copy audit, `2`), `#224` (`beaconstep-jackie` scanner fix, `2`), `S8-SMS-02` (DID guard + Press-9 scope + webhook runbook, `3`), `S8-SMS-03` (SMS quota + kill-switch, `3`), `#159` (`S8-SMS-05` opt-in single 24h micro-nudge + PII-free telemetry, `5`), `#239` (`S8-VOICE-01` multi-turn Belen quality + golden-set evals, `3`), `S8-QA-00` (offline SMS tests, `2`), `#174` (`S8-SMS-04` + `S8-QA-01` live flip & mobile/landline QA, `4` cond.), `S8-LEAD-01` (`2`). | `$0` + carried `Ruling S4-5` (`<= $25` + `$2/mo` 10DLC) or `$0` Toll-Free. |
| **Sprint 9** (`16` pts) | **True 2FA Auth (Stage 2A)** | `#232` (`S9-AUTH-01` schema + 8-table erasure, `3`), `#233` (`S9-AUTH-02` True 2FA `/notes` + `identity_phone_bindings`, `5`), `#234` (`S9-AUTH-03` `1`-`6` Personal Anchor + landline fallback, `5`), `#235` (`S9-QA-01` offline auth E2E, `3`). | `$0` Free-tier; zero dependency on `#65` or `#7`; unblocked immediately after Sprint 8 Live SMS. |
| **Sprint 10** (`14`+ pts) | **Blinded Social OAuth (Stage 2B), Charity 10DLC, Multi-County Scale & Enterprise ZDR** | `#236` (`S10-AUTH-01` Google/Meta blinded OAuth adapters + deletion callback, `5`), `#237` (`S10-AUTH-02` `T3` 2-of-N Lost-SIM migration + `/privacy` OAuth disclosure, `3`), `#160` (501(c)(3) Charity 10DLC re-registration & counsel/ZDR review), `#240` (`S10-DATA-01` multi-county verified D1 routing, `3`), `#241` (`S10-ZDR-01` enterprise ZDR adapter switch, `3`). | Gated on `#65` (501(c)(3)/fiscal sponsor), `#7` (written credits + ZDR confirmation), `#210` (`Requires Counsel Review`), and Jackie/Shark sign-off. |
| **Phase 2+ (Sprint 11+, Deferred)** | **Hybrid Civic Compute Mesh & Law Firm Appliances** | `docs/punchlist.md` & `docs/project-synthesis.md`: Python Sovereign Hub (`src/legalai_mesh/`), SQLCipher/Postgres+`pgvector`, `eyecite`, macOS Partition A/B daemon, WireGuard mTLS egress, and turnkey law firm appliances. | Strictly parked until `#65`, `#7`, and `@shark` UBIT / Form 990-T / entity-separation counsel sign-off clear. |
