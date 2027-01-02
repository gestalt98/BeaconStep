# BeaconStep Sprint 9 Release Sign-Off (5-Axis Tech Lead Review)

- **Milestone:** `Sprint 9 / Closed-Pilot Voice Fixes & Recovery Journeys Phase 1` (`#8`)
- **Release PRs:** `#276` (Wave 0: `#265`, `#266`, `#267`, `docs/product/recovery-journeys-product-brief.md`, Rulings `S9-1..S9-2`), `#277` (Wave 1: `#268`, `#269`, `#270`), `#278` (Wave 2: `#271`), plus this Wave 3 closeout PR
- **Sign-Off Date:** January 2, 2027
- **Sign-Off Verdict:** **`APPROVED FOR CLOSED-PILOT DEPLOYMENT (20/20 PTS SHIPPED; ALL 7 PILOT ISSUES CLOSED; POST-PILOT PHASES 2-5 HELD CLEANLY IN BACKLOG)`**
- **Actual Infrastructure & API Spend:** **`$0.00`** (`$0` unapproved spend, `$0` overages, `$0` paid API spend)

---

## 1. 5-Axis Release Sign-Off Matrix

| Axis | Verdict | Concrete Evidence |
| --- | --- | --- |
| **1. Architecture & Modularity** | `PASS` | Published phased [recovery-journeys-product-brief.md](../product/recovery-journeys-product-brief.md) and Rulings `S9-1..S9-2` (`PR #276`). Reserved `0008_blinded_proof_graph.sql` for Sprint 10 `ADR-004` per `Ruling S8-2`; shipped strictly expand-only `migrations/0009_caller_journeys.sql` (with forward-compatible `barrier_count` and `sms_slot`) and `migrations/0010_recovery_journey_resources.sql` behind narrow `JourneyStore` port and `D1JourneyStore` (`PR #277`). Shipped zero-dep Option B hybrid `src/core/recovery-journeys.ts` (`PR #278`). |
| **2. Privacy, Security & Non-Advisory Guardrails** | `PASS` | Upfront closed-pilot PIN gate is DTMF-only (`input="dtmf"`, zero voice capture prior to PIN + disclosure, `Ruling S9-1`). Direct post-disclosure inference (`Ruling S9-2`) preserves mandatory fail-closed 400 ms Presidio redaction, prompt-injection defense, and UPL boundaries. Zone 2 `caller_journeys` stores strictly coarse enums keyed by `anon_id` with zero health-provider linkage (User-Held Contact Pattern) and joins atomic `deleteCallerData(anonId)` erasure across voice, SMS, and web (`PR #277`). Zero LLM on inbound SMS. |
| **3. Bilingual Parity & Constituent Experience** | `PASS` | 100% EN/ES (`usted` default) parity across upfront closed-pilot PIN gate, wrong-PIN retry prompt, short lockout/rejection apology, new 7-service Belen opening & return-caller scripts (`#268`), tappable runtime Belen phone number in inbound SMS fallback (`#267`), and all 21 verified Sonoma County / CA referral SMS templates (`<= 160` GSM-7 chars). |
| **4. Voice, Telephony & Automated QA** | `PASS` | Fixed `numDigits="6"` PIN truncation and `#` bleed-through (`finishOnKey="#"`, arbitrary `4-32` digit PINs, 3-retry short hangup, `#265`). Dropped deprecated `enhanced="true"` and restored `speechTimeout="auto"` for natural storytelling (`#266`). Verified Option B hybrid multi-journey detection, unconditional tag stripping before TTS, remembered return-call greetings, and post-call referral SMS bounded by `MAX_SMS_PER_CALL=3` (`#271`). All `39/39` Vitest suites (`234/234` tests, `0` skipped) and 8/8 GitHub Actions CI gates passed across PRs `#276`, `#277`, and `#278`. |
| **5. DevOps, Deployments & Rollback** | `PASS` | Strictly expand-only D1 migrations (`0009`, `0010`), zero runtime npm dependencies, zero secrets/phone numbers committed to git (`check-public-hygiene.sh` + `check-no-dashes.mjs` passed), and instant `STATIC_IVR_ONLY` / `SMS_ENABLED` kill switches preserved. |

---

## 2. Live Deployment & Pilot Verification Checklist

Run via GitHub Actions (`deploy-staging.yml` -> `deploy-production.yml`, applying `0009_caller_journeys.sql` and `0010_recovery_journey_resources.sql`):

1. **Upfront Closed-Pilot PIN Gate (`#265`):**
   - Call `PILOT_INBOUND_DID` -> confirm immediate bilingual closed-pilot PIN prompt (zero IVR menu before PIN).
   - Enter wrong PIN twice -> confirm calm retry prompt; 3rd wrong PIN -> confirm short apology (`"Sorry, I could not verify your PIN. Goodbye."`) and hangup.
   - Enter valid PIN (6, 7, or 8+ digits) followed by `#` -> confirm immediate acceptance with zero `#` bleed-through.
2. **Direct Post-Disclosure Voice Inference & Recovery Journeys (`#266`, `#268`, `#271`):**
   - Hear updated Belen opening script listing all 7 Recovery Journeys -> speak a multi-need request immediately (e.g., warm meal + lost ID + free phone) without pressing `1`.
   - Confirm calm voice reply with zero `[JOURNEYS:...]` or `[STATUS:...]` tags spoken aloud.
   - Confirm verified `<= 160` GSM-7 referral SMS arrive for the requested journeys.
   - Call back -> enter PIN -> confirm Belen remembers active journeys (*"Last time we looked at..."*) and updates status on voice follow-up.
3. **Inbound SMS Fallback (`#267`):**
   - Text a free-form message to `PILOT_INBOUND_DID` -> confirm reply includes the tappable formatted Belen phone number (`<= 160` GSM-7, EN and ES).

---

## 3. Carried Backlog (Gated)
- **Sprint 10 Ready:** `ADR-004` Stage 2A (`#232..#235`, reserved migration `0008_blinded_proof_graph.sql`).
- **Held Recovery Journeys Phases (`held`):** `#272` (Phase 2 / Stage 1B two-way batched SMS + journey-specific `STUCK` handoffs), `#273` (Phase 3 / Stage 1C opt-in outbound follow-up calls), `#274` (Phase 4 / Stage 2 / Zone 3 HIPAA), `#275` (Phase 5 / Stage 3 / Zone 4 Counsel Vault).
- **External Human Gates:** `#65` (fiscal sponsor shield), `#210` (CA counsel sign-off including `Ruling S9-2` direct post-disclosure wording), `#7` (enterprise ZDR / carrier credits).
