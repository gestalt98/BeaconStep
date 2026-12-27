# BeaconStep Sprint 7 Status Board (Sanitized)

- **Milestone:** `Sprint 7 / Live SMS Activation, Verified Sonoma Schedules & Unified Auth` (`#6`)
- **Plan Baseline:** Sprint 7 Wave 0 Baseline (`28` unconditional pts across `12` engineering tasks + `2` human gates; `2` conditional pts for `#174` gated on `#60`), aligned to Shark Sprint 7 Single-PIN Risk Review (`ADR-003`, Rulings `S7-1..S7-4`)
- **Prior Baseline:** Sprint 6 **COMPLETE & SIGNED OFF** ([sprint-06-signoff.md](releases/sprint-06-signoff.md), `main` at `4003b07`, `28` pts, `$0.00` actual spend, `698,301` total / `40,265` uncached tokens per pt)
- **Token-Burn Forecast (S5+S6 2-Sprint Rolling Baseline: `773,576` total / `41,025` uncached per pt):** `~21.7M` total tokens / `~1.15M` uncached tokens (`28` unconditional pts; `~23.2M` / `~1.23M` including conditional `#174`)
- **Governance Active:** Covenants v1.3+ (`docs/governance/covenants.md`, longitudinal multi-sprint table), Agent GitOps Policy v1.3+ (`#154` wave resets & model pinning), ADR-001 + Addenda v2..v4, ADR-002, ADR-003 (Single-PIN & Unified Auth), Rulings `S7-1..S7-4`
- **Budget Lock:** `$0` unapproved spend, `$0` overages, `$0` paid API spend; sole human-owner-approved exception carried (`Ruling S4-5`): `<= $25` one-time + `$2/mo` Sole Proprietor A2P 10DLC vetting on existing `707` DID (`#60`); enterprise ZDR stays `enabled: false` pending `#7`
- **Held / Tracked Backlog:** `#7` (ZDR/carrier credits), `#60` (external A2P 10DLC), `#65` (fiscal sponsor shield & CA counsel sign-off), SMS Roadmap `#159` (S9), `#160` (S10)
- **Sprint State:** **`WAVE 0 CLEARED -> READY FOR WAVE 1 (VERIFIED SONOMA D1, DEPLOY RETRY, /TERMS+/PRIVACY & AUTH SCHEMA)`**
- **Last Updated:** December 27, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S7-0` | Wave 0: `S7-ARCH-01` (`ADR-003`, Rulings `S7-1..S7-4`, `sms-product-brief.md` sync, Milestone `#6` issues `#157`, `#158`, `#174`, `#176`, `#187`, `#205..#210`, status board init); Human Gates `#187` & `#210` tracked | `CLEARED` |
| `CP-S7-1` | Wave 1: `S7-DATA-01` (`#176` `0005_verify_sonoma_schedules.sql` + SMS allowlist sync), `S7-DEVOPS-01` (`#205` deploy retry & route diagnostics), `S7-WEB-01` (`#206` `/terms` Closed Pilot Access, `/privacy` CalOPPA 15-min cookie, `/notes` `no-store`), `S7-AUTH-01` (`#157` `0006_unified_auth.sql` + store + progressive lockout + CSRF) | `PENDING` |
| `CP-S7-2` | Wave 2: `S7-AUTH-02` (`#157` single-PIN voice + web `/notes` 15-min cookie exchange, one-tap Sign Out, `10`-min `#c=` scrub), `S7-SMS-02` (`#158` bounded zero-LLM SMS keyword router + FCC 7-keyword opt-out + atomic `#c=` purge) | `PENDING` |
| `CP-S7-3` | Wave 3: `S7-QA-01` (`#207` offline security/lockout/CSRF/FCC/a11y suite), `S7-DEVOPS-02` (`#208` `0005`+`0006` rollout, `WEB_SESSION_HMAC_KEY`, chaos + live smoke); Conditional `S7-SMS-01` (`#174` live SMS flip gated on `#60`) | `PENDING` |
| `CP-S7-4` | Wave 4: `S7-LEAD-01` (`#209` 5-axis sign-off, S4..S7 longitudinal token calibration & Milestone `#6` closeout) | `PENDING` |

---

## Sprint 7 Engineering Task Tracker (`28` Unconditional Pts + `2` Conditional Pts)

| Wave | Task ID | Issue | Pts | Owner | Retention | Status | PR / Evidence |
| :-: | --- | --- | :-: | --- | --- | --- | --- |
| 0 | `S7-ARCH-01` | `#157` | `2` | `beaconstep-architect` + `lead-swe` | `local` | `In Review` | Wave 0 PR (`ADR-003`, Rulings `S7-1..S7-4`, `sms-product-brief.md`, Milestone `#6` mirror) |
| 0 | `S7-HUMAN-01` | `#187` | `Gate` | `role:human(Lee)` | `local` | `Ready` | Create & route `help@beaconstep.org` mailbox for A2P 10DLC contact |
| 0 | `S7-HUMAN-02` | `#210` | `Gate` | `role:human(Lee)` | `local` | `Ready` | CA counsel sign-off on offline 20-person Tester Acknowledgment & `#65` entity shield before onboarding |
| 1 | `S7-DATA-01` | `#176` | `2` | `beaconstep-architect` + `beaconstep-privacy-security` | `local` | `Ready` | `migrations/0005_verify_sonoma_schedules.sql` + `VERIFIED_RESOURCE_SMS_PHONE_ALLOWLIST` + `/help` sync |
| 1 | `S7-DEVOPS-01` | `#205` | `2` | `beaconstep-devops-deploy` | `local` | `Ready` | Bounded post-deploy edge-propagation retry & route diagnostics on deploy workflows |
| 1 | `S7-WEB-01` | `#206` | `2` | `beaconstep-frontend-a11y` + `beaconstep-privacy-security` | `local` | `Ready` | `/terms` Closed Pilot Access, `/privacy` CalOPPA 15-min cookie disclosure, `/notes` `no-store` |
| 1 | `S7-AUTH-01` | `#157` | `3` | `beaconstep-architect` + `beaconstep-privacy-security` | `local` | `Ready` | `0006_unified_auth.sql`, D1 auth store, `web-session.ts`, progressive `5`/`10` lockout, `Origin`/`Sec-Fetch-Site` CSRF |
| 2 | `S7-AUTH-02` | `#157` | `5` | `beaconstep-voice-telephony` + `beaconstep-frontend-a11y` | `local` | `Ready` | Single-PIN unified voice + `/notes` `POST /api/notes/auth` & `/logout`, `10`-min `#c=` scrub, EN/ES Sign Out UI |
| 2 | `S7-SMS-02` | `#158` | `5` | `beaconstep-voice-telephony` + `beaconstep-privacy-security` | `local` | `Ready` | Bounded zero-LLM SMS keywords (`STEPS`, `HELP`, `LEGAL`, `988`, `ES`/`EN`, `DELETE`/`BORRAR`) + FCC 7-keyword opt-out + `#c=` purge |
| 3 | `S7-QA-01` | `#207` | `3` | `beaconstep-qa-evals` | `local` | `Pending` | Offline `$0` lockout, CSRF, bfcache `no-store`, FCC 7-keyword purge, `0005`+`0006` & EN/ES Playwright suite |
| 3 | `S7-DEVOPS-02` | `#208` | `2` | `beaconstep-devops-deploy` | `local` | `Pending` | Apply `0005`+`0006`, provision `WEB_SESSION_HMAC_KEY`, run staging chaos + `LIVE_SMOKE=true` & prod monitor |
| 3 | `S7-SMS-01` | `#174` | `2` (Cond.) | `beaconstep-voice-telephony` + `beaconstep-devops-deploy` | `local` | `Held (#60)` | Conditional live `SMS_ENABLED="true"` flip + mobile/landline QA once `#60` clears |
| 4 | `S7-LEAD-01` | `#209` | `2` | `lead-swe` | `local` | `Pending` | 5-axis Sprint 7 release sign-off, S4..S7 longitudinal token calibration & Milestone `#6` closeout |
