# BeaconStep Sprint 4 Status Board (Sanitized)

- **Milestone:** `Sprint 4 / Visual Overhaul, Voice PIN Access, SMS & Pilot Polish` (`#3`)
- **Plan Baseline:** Sprint 4 Atomized Plan `v1.0 LOCKED` (19 engineering tasks across Waves 0 to 4, Rulings `S4-1` to `S4-10`, approved December 22, 2026)
- **Prior Baseline:** Sprint 3 **COMPLETE & SIGNED OFF** ([sprint-03-signoff.md](releases/sprint-03-signoff.md), `main` at `f304a69`, `$0.00` actual spend)
- **Governance Active:** Covenants v1.2, Agent GitOps Policy v1.1, ADR-001 + Addenda v2, v3, and v4
- **Budget Lock:** `$0` unapproved spend, `$0` overages, `$0` paid API spend; sole human-owner-approved exception (`Ruling S4-5`): `<= $25` one-time + `$2/mo` Sole Proprietor A2P 10DLC operator identity vetting on existing `707` Voice+SMS DID (enterprise ZDR stays `enabled: false` pending `#7`)
- **Held / Tracked Backlog:** `#7` (carrier/ZDR credit gates), `#87` (optional staging `-staging` hostname cleanup)
- **Sprint State:** **`WAVES 0-2 + OFFLINE WAVE 3 COMPLETE -> AWAITING #114 SECRETS & LIVE DEPLOY/QA (#131/#132)`**
- **Last Updated:** December 23, 2026

---

## Stop/Go Checkpoints

| Gate | Scope | Status |
| --- | --- | --- |
| `CP-S4-0` | Wave 0: Sprint 3 milestone & `#63` closed, Sprint 4 board mirrored (`S4-LEAD-01`), ADR-001 Addendum v4 + Rulings `S4-1..S4-10` merged (`S4-ARCH-01`) | `CLEARED` |
| `CP-S4-1` | Wave 1: Option C dark-mode-first 7-route site (`S4-A11Y-01a..f`), `< 25 KB` brand PNGs, `< 120 KB` WOFF2 fonts (`#66`), `#85` entity guard, `/notes#c=` short codes (`S4-ARCH-02`) | `CLEARED` |
| `CP-S4-2` | Wave 2: Shark scripts (`S4-VOICE-00`), Groq Primary failover (`S4-ARCH-03`), `BELEN_COMPILED_PROMPT` Worker secret (`S4-VOICE-03`), quiet `*` PIN gate (`S4-VOICE-04`), `18s` Press-0 `<Dial>` (`S4-VOICE-02`), SMS (`S4-VOICE-01`) | `CLEARED` |
| `CP-S4-3` | Wave 3: Playwright/axe 7-route gate (`S4-A11Y-01g`), staging/prod deploys (`S4-OPS-01`), live Groq-primary smoke, PIN-gated unfettered PSTN QA, Press-0 fallback & 4-surface zero-PII audit (`S4-QA-01`) | `PENDING` |
| `CP-S4-4` | Wave 4: 5-axis `lead-swe` release sign-off (`S4-LEAD-02`), budget/rollback proof, `#65` public voice cutover ruling | `PENDING` |

---

## Human Prerequisite Tasks (`role:human(Lee)`)

| Issue | Task ID | Priority | Status |
| --- | --- | --- | --- |
| `#60` | `S4-HUMAN-01` | `P1` | `Ready (Sole Proprietor A2P 10DLC on existing 707 DID per Ruling S4-5)` |
| `#65` | `S4-HUMAN-02` | `P0 (Public Voice Flip)` | `Open (gates flipping prod STATIC_IVR_ONLY="false"; does not block Waves 0-3 or PIN testers)` |
| `#114` | `S4-HUMAN-03` | `P0 (Wave 2)` | `Ready (provision INVITE_PINS_ENC, INVITE_PINS_KEY, WARM_HANDOFF_TARGET_E164, BELEN_PRIVATE_OVERLAY_B64)` |

---

## Sprint 4 Engineering Task Tracker (19 Vertical-Slice Tasks, Waves 0 to 4)

| Wave | Task ID | Issue | Owner | Retention | Status | PR / Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `S4-LEAD-01` | `#115` | `lead-swe` | `local` | `Done` | PR `#134` (Sprint 3 closed, Milestone `#3` + Issues `#114..#133` mirrored) |
| 0 | `S4-ARCH-01` | `#116` | `beaconstep-architect` | `local` | `Done` | ADR-001 Addendum v4 + Rulings `S4-1..S4-10` |
| 1 | `S4-A11Y-01a` | `#117` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#137` (Dark tokens, hairlines, `0-4px` radii, WOFF2 fonts; Closes `#66`) |
| 1 | `S4-A11Y-01b` | `#118` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#138` (Option C shell, `< 25 KB` PNGs, zero-storage `EN/ES` & `Dark/Light`) |
| 1 | `S4-A11Y-01c` | `#119` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#139` (Top-of-page RFC 3966 `tel:` Call Belen Now CTA + `/help` fallback) |
| 1 | `S4-A11Y-01d` | `#120` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#139` (Option C `/` Home ledger + `/steps` overview, Shark EN/ES copy) |
| 1 | `S4-A11Y-01e` | `#121` | `beaconstep-frontend-a11y` | `local` | `Done` | PR `#140` (`/help`, `/how-it-works`, `/about` + `TBD_VERIFY` guard; Closes `#85`) |
| 1 | `S4-A11Y-01f` | `#122` | `beaconstep-frontend-a11y` | `local` | `Done` | `/privacy` & `/notes` dark-mode polish + Shark copy + `#c=`/`#token=` scrub |
| 1 | `S4-ARCH-02` | `#123` | `beaconstep-architect` | `local` | `Done` | PR `#136` (`0003_short_note_codes.sql` + `/notes#c=` 16-char SMS capability code) |
| 2 | `S4-VOICE-00` | `#124` | `beaconstep-voice-telephony` | `local` | `Done` | PR `#142` (Dec 22 Shark EN/ES scripts + GSM-7 SMS + affirmative opt-in) |
| 2 | `S4-ARCH-03` | `#125` | `beaconstep-architect` | `redacted_non_zdr` | `Done` | PR `#143` (`LLM_PRIMARY_PROVIDER="groq_free"` `0.48` -> `gemini_free` failover) |
| 2 | `S4-VOICE-03` | `#126` | `beaconstep-voice-telephony` | `redacted_non_zdr` | `Done` | PR `#144` (Build-time prompt compiler -> `BELEN_COMPILED_PROMPT` + 8-gram leak guard) |
| 2 | `S4-VOICE-04` | `#127` | `beaconstep-voice-telephony` | `redacted_non_zdr` | `Done` | PR `#145` (Encrypted JSON Invite PIN secret + quiet `*` DTMF unfettered inference) |
| 2 | `S4-VOICE-02` | `#128` | `beaconstep-voice-telephony` | `local` | `Done` | Press-0 `<Dial timeout="18">` interim warm handoff + `/webhooks/handoff-status` |
| 2 | `S4-VOICE-01` | `#129` | `beaconstep-voice-telephony` | `redacted_non_zdr` | `Done` | Feature-flagged `<= 160`-char `/notes#c=` SMS + D1 dedupe + Twilio `21614` handling |
| 3 | `S4-A11Y-01g` | `#130` | `beaconstep-qa-evals` | `local` | `Done` | PR `#147` (7-route Playwright + axe-core WCAG 2.1 AA/AAA CI gate, 6/6 CI green) |
| 3 | `S4-OPS-01` | `#131` | `beaconstep-devops-deploy` | `local` | `In progress` | Offline runbooks (`pilot-voice-activation.md`, rollback v4) merged; awaiting `#114` secrets + live staging/prod deploy |
| 3 | `S4-QA-01` | `#132` | `beaconstep-qa-evals` | `redacted_non_zdr` | `Ready` | `run-live-smoke.mjs` flipped to 8 Groq / 2 Gemini; awaiting `#114` + live staging/PIN PSTN QA |
| 4 | `S4-LEAD-02` | `#133` | `lead-swe` | `local` | `Backlog` | 5-axis Sprint 4 release sign-off (`docs/releases/sprint-04-signoff.md`) |
