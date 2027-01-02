# BeaconStep Recovery Journeys Product Brief: Phased, Gated Constituent Navigation (Phases 1 to 5 / Stages 1 to 3)

- **Audience:** BeaconStep Engineering Team (`lead-swe`, `beaconstep-architect`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-qa-evals`, `beaconstep-devops-deploy`), Counsel/Risk Reviewers, and Founder (`role:human(Lee)`)
- **Initiative:** BeaconStep (`beaconstep.org`) | **Voice Guide:** Belen (`beh-LEHN`, bilingual EN/ES, formal `usted` default)
- **Pilot Scope:** 20-participant closed pilot, Sonoma County, California (scaling toward 10,000+ constituents)
- **Document Date:** January 2, 2027
- **Version:** `v1.0`
- **Governance & Related Docs:** `docs/product/sms-product-brief.md` (`v1.1`), `docs/product/checklists-product-brief.md` (`v1.3`), `docs/adr/adr-005-gated-four-zone-data-architecture.md`, `docs/adr/adr-003-unified-voice-web-auth.md`, `docs/adr/adr-002-three-layer-prompt-separation.md`, `docs/governance/covenants.md`, `docs/rulings-ledger.md`

> **Disclaimer:** This is a product positioning, phased-gating, and architecture-alignment brief for planning and review only. It is not legal advice, not a privacy certification, and not a pull request specification. Written sign-off from licensed California legal, privacy, and tax counsel is required before enabling outbound automated follow-up calls at public scale, before enabling Zone 3 (HIPAA / 42 CFR Part 2) or Zone 4 (Counsel-Controlled Legal Vault), and before making any public compliance, zero-retention, or privilege claims.

---

## 1. Executive Position

A **Recovery Journey** is a calm, stepped, state-remembering navigation track that helps a constituent move from *"I need help and do not know where to start"* to concrete real-world action without having to repeat their story from scratch on every call.

Today, Belen handles individual voice turns and static referrals well, but loses context between turns and calls. Constituents on a path to recovery rarely have a single isolated question: they need food today, a county case worker, a replacement ID, a free cell phone, Medi-Cal coverage, free county mental health support, and stable housing. Each of those services requires multiple follow-through steps where a dead-end phone tree, a missed office window, or a lost scrap of paper can derail progress.

**Binding product principles for Recovery Journeys:**

1. **Seven core recovery tracks (plus existing legal/court navigation):** `food`, `county_assistance`, `id_recovery`, `free_cell_phone`, `medi_cal`, `mental_health`, and `housing` (alongside existing `legal_aid` and `court` referrals).
2. **Start simple, gate every expansion:** Phase 1 (closed pilot) ships single-step navigation, remembered journey position in Cloudflare D1, and a post-call SMS carrying the verified referral contact number. Follow-up check-in texts, outbound follow-up voice calls, and regulated health/legal vaults unlock strictly behind explicit phase gates.
3. **Zero PII and User-Held Contact Pattern in Zone 2 D1:** The navigation database stores only pseudonymous `anon_id` keys, coarse journey enums, step indices, and status timestamps. It stores zero caller names, zero raw phone numbers, zero free-text stories, and zero server-side links between a constituent and a specific health clinic, doctor, pharmacy, or SUD provider.
4. **Deterministic SMS, conversational voice:** Voice calls handle empathetic storytelling, barrier triage, and status updates through fail-closed PII redaction + LLM. Text messages remain strictly deterministic, single-segment (`<= 160` GSM-7), neutral on lock screens, and zero-LLM.
5. **Dignified, guilt-free persistence:** Missing a step or needing a Plan B never shames the constituent or resets them to zero. Saying `"delete my data"`, texting `DELETE`/`BORRAR`, or tapping delete on `/notes` erases all Zone 2 journey state immediately.

---

## 2. The Seven Core Recovery Journeys

Each journey maps to verified Sonoma County public resources (`verification_status = "verified"` in D1 `county_resources` and `VERIFIED_RESOURCE_SMS_PHONE_ALLOWLIST`) and progresses through small, concrete steps.

| Journey Key | Constituent Goal (Voice Script) | Pilot v1 Referral & Data Coverage | Example Multi-Step Progression (Phase 2+) |
| :--- | :--- | :--- | :--- |
| `food` | Finding food or a warm meal | Redwood Empire Food Bank + newly verified Sonoma County warm-meal / dining-room sites | `identified` -> `referral_sent` -> `visited_or_called` -> `completed` (Plan B: transit/hours fallback) |
| `county_assistance` | Getting assistance from the County (getting or identifying a county case worker) | Sonoma County Human Services / Benefits, Adult & Aging, Day Reporting Center + verified case-worker / 211 intake path | `identified` -> `referral_sent` -> `intake_contacted` -> `caseworker_identified` -> `completed` |
| `id_recovery` | Getting your ID back | Newly verified CA DMV reduced/no-fee ID voucher (DL 937 / AB 1733), local voucher issuers (e.g. Caritas / Human Services), and vital records | `identified` -> `voucher_referral_sent` -> `voucher_obtained` -> `dmv_step_sent` -> `completed` |
| `free_cell_phone` | Getting a free cell phone | Newly verified California LifeLine intake number & eligibility checklist | `identified` -> `referral_sent` -> `application_started` -> `phone_received` -> `completed` |
| `medi_cal` | Medi-Cal signup | Sonoma County Medi-Cal & Benefits (`(707) 565-2715`, lobby + phone hours) and verified community clinic enrollment support | `identified` -> `referral_sent` -> `enrollment_started` -> `completed` (User-Held Contact Pattern for clinics) |
| `mental_health` | Physical or mental health services (free county-provided via County Behavioral Health) | Newly verified Sonoma County Behavioral Health 24/7 Access/Crisis line + existing `988`, `911`, and NAMI WarmLine | `identified` -> `referral_sent` -> `intake_reached` -> `completed` (strict User-Held Contact Pattern; zero diagnosis/provider linkage in Zone 2; instant `988`/`911` crisis bypass) |
| `housing` | Finding housing | Caritas Center, COTS Mary Isaak Center, Sonoma County Housing Authority, Legal Aid housing line | `identified` -> `referral_sent` -> `intake_contacted` -> `waitlist_or_shelter_active` -> `completed` |

*(Existing `legal_aid` and `court` referral domains remain supported alongside the seven Recovery Journeys and stay strictly non-advisory under Cal. Bus. & Prof. Code sections 6125-6126.)*

---

## 3. Data Architecture & Privacy Boundaries (4-Zone Alignment)

Recovery Journeys operate strictly inside **Zones 0, 1, and 2** during Phases 1 through 3 (`ZONE_3_ENABLED = false`, `ZONE_4_ENABLED = false`), aligned with `docs/adr/adr-005-gated-four-zone-data-architecture.md`.

### 3.1 Zone 2 Navigation Database Model (`caller_journeys` in Cloudflare D1)

To remember a constituent's exact location in one or more journeys without storing sensitive personal narratives or health linkages:

- **Table:** `caller_journeys` (expand-only D1 migration, keyed by `(anon_id, journey_key)`).
- **Columns (strictly non-PII enums and timestamps):**
  - `anon_id` (`TEXT`, HMAC-SHA256 pseudonymized caller identifier)
  - `journey_key` (`TEXT`, enum: `food | county_assistance | id_recovery | free_cell_phone | medi_cal | mental_health | housing | legal_aid | court`)
  - `current_step` (`INTEGER`, `1..N`, starting at `1` in Phase 1)
  - `status` (`TEXT`, enum: `active | referral_sent | awaiting_followup | barrier_plan_b | completed | paused`)
  - `barrier_count` (`INTEGER`, default `0`, tracks repeat `STUCK` escalations per step)
  - `sms_slot` (`INTEGER | NULL`, deterministic `1..7` slot for Phase 2 batched SMS replies)
  - `locale` (`TEXT`, `en-US | es-US`)
  - `followup_opt_in` (`INTEGER`, `0 | 1`, Phase 2+ explicit opt-in flag)
  - `next_followup_at` (`TEXT | NULL`, ISO-8601 UTC timestamp, Phase 2+ scheduler)
  - `updated_at` (`TEXT`, ISO-8601 UTC)
  - `created_at` (`TEXT`, ISO-8601 UTC)
- **Strictly Prohibited in Zone 2 `caller_journeys`:**
  - Zero raw phone numbers, names, SSNs, DOBs, case numbers, or street addresses.
  - Zero free-text caller stories, LLM transcripts, or clinical notes.
  - **Zero health-provider IDs linked to `anon_id`:** For `mental_health` and `medi_cal`, Zone 2 records only the abstract journey and step (`journey_key = 'mental_health', status = 'referral_sent'`). Verified public contact numbers ship straight to the user's phone via neutral SMS or voice readout (**User-Held Contact Pattern**), keeping D1 blind to which specific clinic or provider the constituent chose.
- **Atomic Cascading Erasure:** `store.deleteCallerData(anonId)` (triggered by voice `"delete my data"`, SMS `DELETE`/`BORRAR`, or web `/notes` delete) immediately wipes all `caller_journeys` rows alongside `milestones`, `note_codes`, `web_auth_codes`, and `sms_micro_nudges`.

### 3.2 Closed-Pilot Entry & Voice Experience Alignment

- **Upfront Closed-Pilot PIN Gate:** During closed pilot, inbound calls start immediately with a DTMF-only PIN prompt (*"I am currently in a closed pilot and can only interact with you if you have a PIN. If you have a PIN, please enter it now followed by pound."*). Arbitrary-length PINs are accepted via `<Gather input="dtmf" finishOnKey="#" timeout="10">` (no `numDigits` truncation). Up to 3 wrong attempts replay a calm retry prompt before a short apology (*"Sorry, I could not verify your PIN. Goodbye."*) and `<Hangup/>`. Zero speech is captured before PIN acceptance.
- **Updated Belen Opening Script & Direct Voice Inference:** Once PIN is accepted, Belen plays the updated recovery-path introduction listing the services and compliance disclosures, then immediately listens for what the caller needs (`consented: true`, zero extra `Press 1` friction wall) using `speechTimeout="auto"` (without deprecated `enhanced="true"`). Belen replies directly from inference under all existing UPL, prompt-injection, and fail-closed Presidio redaction guardrails.

---

## 4. Phased Delivery Plan & Go/No-Go Gates

Recovery Journeys roll out across five strictly gated phases aligned with BeaconStep's Stage 1 -> Stage 2 -> Stage 3 architecture.

### Phase 1: Closed-Pilot Single-Step Navigation & Remembered State (Stage 1A / Zones 0-2)

- **Scope:**
  - All 7 Recovery Journeys verified and seeded in D1 `county_resources` + `VERIFIED_RESOURCE_SMS_PHONE_ALLOWLIST`.
  - Belen identifies the constituent's requested journey(s) from their voice call, provides one calm spoken referral and next step, and writes `(anon_id, journey_key, current_step=1, status='referral_sent')` to D1 `caller_journeys`.
  - **Single-step post-call SMS:** Right out of the call, BeaconStep sends a single-segment (`<= 160` GSM-7, neutral lock-screen framing, EN/ES) SMS containing the verified referral contact number (respecting `SMS_ENABLED`, per-call/daily caps, opt-out, and landline `21614` tolerance).
  - **Remembered state on return calls:** When the constituent calls back and enters their PIN, Belen reads their active `caller_journeys` rows from D1 and acknowledges where they left off (*"Last time we looked at getting your ID back. How did that go, or what would you like to work on today?"*) and updates status in D1 based on their voice response.
- **Gate to Ship Phase 1:**
  - Upfront PIN gate + speech capture fixes verified on live pilot calls.
  - All 7 journey contact numbers verified against official Sonoma County / California sources (`verification_status = "verified"`).
  - `#60` sender attached + `#174` live SMS smoke tests green.
  - `caller_journeys` wired into `deleteCallerData()`, `ZONE_3_ENABLED = false`, `ZONE_4_ENABLED = false`, `$0` infra spend, zero PII in D1 and logs.

### Phase 2: Two-Way Deterministic SMS Follow-Ups & Multi-Step Progression (Stage 1B / Zones 0-2)

- **Scope:**
  - Expand each journey from 1 step to a small, barrier-aware multi-step sequence (`step 1..N`) with built-in Plan B fallbacks (e.g., no ID, missed office hours, no transit).
  - **Scheduled opt-in batched SMS check-ins:** Only when the constituent explicitly opts in during voice, send **one** calm, lock-screen-neutral numbered check-in text across active journeys (e.g. `1=Food 2=ID 3=Housing`, using neutral labels like `Care`/`Benefits` for sensitive tracks; 9 AM to 7 PM PT quiet hours, hard cap of 1 check-in per step, `<= 160` GSM-7 chars).
  - **Deterministic zero-LLM batched SMS updates:** Constituent replies with simple bilingual keywords (`DONE 1`, `DONE 1 3`, `ALL DONE`/`TODO LISTO`, `NEXT`/`SIGUIENTE`, `STUCK 2`/`AYUDA 2`, `PAUSE 3`/`PAUSA 3`, `STOP`, `DELETE`/`BORRAR`). `/webhooks/sms` maps slot indices via deterministic `sms_slot` ordering in `caller_journeys`, updates D1 atomically without invoking an LLM, and never logs message bodies.
  - **Handling `STUCK` (`barrier_plan_b`) with Journey-Specific Handoffs:** Texting `STUCK <slot>` (or `AYUDA <slot>`) sets `status = 'barrier_plan_b'`, increments `barrier_count` without resetting progress, pauses further auto-nudges on that step, and replies immediately (`<= 160` GSM-7, EN/ES, zero LLM) using a deterministic `(journey_key, step/barrier_count)` lookup backed by verified D1 `county_resources` IDs:
    - `food`: Verified same-day warm meal / drop-in dining site or **211 Sonoma** for nearest open pantry today + Belen voice number.
    - `housing`: **Caritas Center Drop-In** (`(707) 308-4684`) or **COTS** (`(707) 765-6530`) walk-in intake (or **Legal Aid Housing** `(707) 843-4432` for eviction barriers).
    - `id_recovery`: Local **DL 937 fee-waiver voucher issuer** (Caritas Drop-In / County Human Services) for in-person voucher signing.
    - `county_assistance`: **Sonoma County Human Services lobby walk-in** (`2550 Paulin Dr`, Mon-Fri 8-4) or **211 Sonoma** live county navigation.
    - `medi_cal`: **Medi-Cal lobby walk-in** (`2550 Paulin Dr`, open Mon-Fri 8-4 including Thursdays when phone line is closed) or verified community clinic enrollment assister (lock-screen neutral label `Benefits`).
    - `mental_health`: **NAMI Sonoma WarmLine** (`(866) 960-6264`, peer support) + **`988`** (24/7 immediate support), lock-screen neutral framing (`BeaconStep info:`).
    - `free_cell_phone`: **California LifeLine live support** or local drop-in center (**Caritas / Human Services**) for in-person document/address help.
    - `legal_aid` / `court`: **Legal Aid** (`(707) 542-1290`), **Public Defender** (`(707) 565-2791`), or **Superior Court Self-Help** (`(707) 521-6534`).
  - **Second `STUCK` Escalation (`barrier_count >= 2`):** Escalate to live human navigation (call Belen and press `0` for warm handoff when enabled, or direct live navigator: **211 Sonoma** for basic needs, **Legal Aid** for legal/housing, **`988`** for behavioral health) and pause automated check-ins until the constituent reaches back out. On the next voice call, Belen sees `barrier_plan_b` and gently troubleshoots via voice inference.
  - **Unified voice + SMS state:** Status updated via SMS is immediately visible to Belen on the next voice call, and vice versa.
- **Gate to Unlock Phase 2:**
  - Phase 1 live pilot completion & SMS delivery telemetry verified (low bounce/opt-out rate, zero PII leaks).
  - Quiet-hours scheduler, per-step nudge cap, and FCC 7-keyword `STOP` suppression tested end-to-end.
  - Confirm `START`/`UNSTOP` carrier behavior and neutral lock-screen copy review (zero sensitive health/court terms in SMS previews).

### Phase 3: Opt-In Outbound Voice Follow-Up Calls & Multi-Journey Orchestration (Stage 1C / Zones 0-2)

- **Scope:**
  - **Opt-in outbound follow-up calls:** For constituents who explicitly request a phone check-in (especially callers with low literacy, talk-only phones, or high-friction steps like county case-worker follow-up or housing intake), Belen places a scheduled outbound call inside their chosen time window.
  - **Voice-driven status updates:** On the follow-up call, Belen checks how the current step went, listens to barriers, updates `caller_journeys` (`completed`, `barrier_plan_b`, or `paused`) in D1, and dispatches the next verified referral SMS if requested.
  - **Outbound call safety controls:** Explicit prior express consent recorded in Zone 0 `consent_grants`, strict quiet hours, max 1 retry on no-answer, neutral voicemail-safe message (zero sensitive details on shared voicemail), immediate DTMF opt-out, and instant outbound kill switch (`OUTBOUND_VOICE_ENABLED = "false"`).
  - **Multi-journey triage & `/notes` sync:** Surface active Recovery Journeys alongside `/notes` milestones so constituents can see and erase their progress across voice, SMS, and web.
- **Gate to Unlock Phase 3:**
  - `#65` fiscal sponsor / entity shield and `#210` California counsel written sign-off (including TCPA / Cal. automatic-dialing consent wording for outbound follow-up calls).
  - Approved telephony minute budget (outbound PSTN minutes exit the `$0` free-tier envelope and require an explicit budget ruling or sponsor funding).
  - Dedicated outbound rate-limiting, `QuotaGovernor` daily call cap, and kill-switch chaos test passing.

### Phase 4: Regulated Health & Behavioral Health Journeys (Stage 2 / Unlocks Zone 3)

- **Scope:**
  - Deepen `mental_health`, `medi_cal`, and SUD navigation journeys for contracted CalAIM ECM or county behavioral health partners inside encrypted **Zone 3** (`ZONE_3_ENABLED = true`), supporting warm care-coordination handoffs and 42 CFR Part 2 consent flags.
  - Standard A2P 10DLC SMS remains **strictly PHI-free** (`TelephonyAdapter` hard-blocks `phi` tags); SMS carries only neutral check-in prompts or authenticated portal links.
- **Gate to Unlock Phase 4:**
  - Signed annual commercial contract + separate compliance onboarding under a separate commercial entity (never commingled with 501(c)(3)/Model A civic pilot funds).
  - Signed BAAs across all Zone 3 subprocessors, separate encrypted DB + per-tenant KMS keys, named Privacy/Security Officers, SRA + Breach Plan, and standardized `preset: hipaa_part2_standard`.

### Phase 5: Counsel-Directed Legal Journeys (Stage 3 / Unlocks Zone 4)

- **Scope:**
  - Expand `legal_aid` and `court` journeys into counsel-directed workflows inside isolated **Zone 4** (`ZONE_4_ENABLED = true`) for contracted Public Defender or Legal Aid offices, with counsel-controlled legal holds on `DELETE` and hard bans on joining Zone 4 with Zones 1-3 in any prompt or context window.
- **Gate to Unlock Phase 5:**
  - Signed counsel-directed processor contract + outside California counsel privilege/*Kovel*/*Heppner* review + separate commercial entity + enterprise ZDR contracts + standardized `preset: counsel_hold_standard`.

---

## 5. Phase Gate Summary Matrix

| Phase | Stage & Zones | Constituent Capabilities | DB State & Channels | Hard Unlock Gate |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | Stage 1A (Zones 0-2) | 7 Recovery Journeys, single-step voice navigation, remembered state on return calls, post-call referral SMS | `caller_journeys` in D1 (coarse enums, zero PII); inbound voice + one-way referral SMS | Verified 7-journey resources, PIN/speech fixes, `#174` live SMS QA green |
| **Phase 2** | Stage 1B (Zones 0-2) | Multi-step journeys + Plan B fallbacks, opt-in check-in SMS, deterministic keyword replies updating D1 | Voice + two-way deterministic keyword SMS (zero LLM) updating `caller_journeys` | Phase 1 pilot QA green, quiet-hours & 1-nudge-per-step caps, FCC opt-out verified |
| **Phase 3** | Stage 1C (Zones 0-2) | Opt-in scheduled outbound follow-up voice calls, voice status updates to D1, multi-journey `/notes` sync | Inbound/outbound voice + deterministic SMS + `/notes` web view | `#65` entity shield, `#210` CA counsel TCPA sign-off, funded outbound voice budget, kill switch |
| **Phase 4** | Stage 2 (Zones 0-3) | Contracted CalAIM ECM / Behavioral Health care-coordination journeys | Encrypted Zone 3 DB + KMS + Part 2 flag; SMS stays strictly PHI-free | Signed commercial annual contract + compliance onboarding + BAAs + separate entity |
| **Phase 5** | Stage 3 (Zones 0-4) | Counsel-directed legal/court milestone journeys | Isolated Zone 4 counsel tenant + legal holds; zero Z1-Z3 prompt joins | Signed counsel processor contract + outside counsel privilege review + enterprise ZDR |

---

## 6. Success Metrics (Zero-PII Aggregate Rollups Only)

Track strictly aggregate, non-PII counters (`voice_metrics_daily` / `sms_delivery_telemetry`) with zero constituent-level surveillance:
- **Phase 1:** Referral SMS delivery rate (excluding expected landline `21614` skips), return-call recognition rate, zero-PII audit pass rate (`100%`), opt-out rate.
- **Phase 2:** Step-completion rate via SMS keyword (`DONE`/`LISTO`) or return call, Plan B recovery rate (`STUCK` -> completed), average steps completed per active journey.
- **Phase 3:** Opt-in follow-up call answer/completion rate, reduced drop-off between referral and completed intake, zero quiet-hours or opt-out violations.

---

## 7. Engineering Acceptance Guardrails (Phase 1 Kickoff)

- [ ] Upfront closed-pilot PIN gate uses commercial DTMF (`finishOnKey="#"`, no `numDigits` cap, arbitrary-length PINs, 3 retries then calm apology + `<Hangup/>`).
- [ ] `buildTurnTwiml` removes deprecated `enhanced="true"` and uses `speechTimeout="auto"` for natural storytelling.
- [ ] All 7 Recovery Journeys have verified Sonoma County / California rows (`verification_status = "verified"`) in D1, `data/sonoma_county/resources.json`, and `VERIFIED_RESOURCE_SMS_PHONE_ALLOWLIST`.
- [ ] `caller_journeys` D1 table stores strictly non-PII enums/timestamps keyed by `anon_id`, enforces User-Held Contact Pattern (zero health-provider linkage), and is wiped atomically by `deleteCallerData(anonId)`.
- [ ] Every outbound SMS stays `<= 160` GSM-7 chars (EN/ES), neutral on lock screens, includes `Reply STOP to opt out`, and obeys `SMS_ENABLED` + daily/per-call caps.
- [ ] Inbound SMS status updates remain 100% deterministic and zero-LLM; fallback SMS includes a tappable runtime phone number.
- [ ] **100% EN/ES script and behavior parity (`usted` default):** Every new or updated voice script, closed-pilot PIN prompt, wrong-PIN retry, short hangup apology, Belen opening/triage prompt, journey referral SMS, and inbound SMS fallback/keyword reply ships with matching natural formal Spanish (`es-US`) parity and bilingual test coverage.
- [ ] Zero em-dashes/en-dashes (`node scripts/check-no-dashes.mjs`) and zero secrets/PII (`scripts/check-public-hygiene.sh`).
