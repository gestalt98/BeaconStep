# BeaconStep SMS Product Brief: Constituent Companion Messaging (Sprints 5 to 10)

- **Author:** Jackie (Strategic PR, Brand Navigation & Constituent Experience)
- **Audience:** BeaconStep Engineering Team (`lead-swe`, `beaconstep-architect`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-qa-evals`, `beaconstep-devops-deploy`) and Founder (`role:human(Lee)`)
- **Initiative:** BeaconStep (`beaconstep.org`) | **Voice Guide:** Belen (`beh-LEHN`, bilingual EN/ES, `usted` default)
- **Pilot Scope:** 20-participant controlled pilot, Sonoma County, California (scaling toward 10,000+ users)
- **Document Date:** December 25, 2026
- **Version:** `v1.0` (Product Position & 6-Sprint Roadmap)
- **Governance Alignment:** `covenants.md` v1.3, `gitops-policy.md` v1.3, Rulings `S4-5`, `S5-1`, `S5-2`, and `S5-3`

---

## 1. Executive Position (Jackie's Declaration)

SMS is a **dignified paper-trail replacement**, not a second chatbot.

When a constituent leaves a courthouse, sits at a bus stop, or calls from a shelter hallway, they rarely have a pen, reliable Wi-Fi, or mental bandwidth to memorize three phone numbers and four steps. A calm, single-screen text message turns a phone call into something they can act on ten minutes later.

At the same time, SMS is **never private by default**. Carrier networks retain message bodies, and many constituents share phones with family members, partners, or roommates. Texting case details or inviting open-ended AI chat over SMS exposes constituents to privacy harm, unredacted PII leaks, missed mental health crises, and California unauthorized practice of law (UPL) risk.

**My binding product positions for engineering:**

1. **Minimum SMS role:** One-way, caller-triggered, bilingual (EN/ES) companion messaging that hands constituents a verified link or a verified public phone number in a single `<= 160`-character text.
2. **Persistent AI inference over SMS:** **NO.** Do not connect the LLM inference layer to open-ended two-way SMS conversations during the 6-sprint horizon. Any future two-way SMS must remain strictly deterministic and keyword-bounded (`STOP`, `HELP`, `STEPS`, `988`, `ES`/`EN`, one-time auth codes), never free-form AI chat.
3. **Checklists vs. phone numbers:**
   - **Checklists:** Deliver via short, erasable companion links (`/notes#c=<code>` or `/steps`), **never** as raw multi-text dumps containing case facts.
   - **Verified public phone numbers:** **YES, send directly in SMS on request** (only entries marked `verified` in Cloudflare D1). Direct numbers become one-tap clickable links on every phone, including Lifeline talk-and-text-only devices with no mobile data.
4. **Sprint 5 prototype posture:** Ship the already-built Sprint 4 SMS stack via conditional task `S5-SMS-01` as soon as US A2P 10DLC carrier approval (`#60`) clears, without blocking Sprint 5 closeout if carrier review is still pending.

---

## 2. Minimum Expected Functions for SMS (MVP / Prototype)

To launch responsibly, BeaconStep SMS must support four non-negotiable baseline functions:

| # | Function | Trigger | Constituent Outcome |
| :-: | :--- | :--- | :--- |
| 1 | **Welcome / Written Guide SMS** | Caller presses `9` or opts in on voice | Receives a single EN/ES text with `https://beaconstep.org/steps`, plain AI/non-advisory disclosure, and `Reply STOP to opt out`. |
| 2 | **Post-Call Summary Link SMS** | End of consented live Belen turn (once per call, D1-deduped) | Receives `https://beaconstep.org/notes#c=<16-char>` to view non-PII milestone checkmarks on web and erase them with one tap (`200 -> 410`). |
| 3 | **Verified Resource Phone Referral SMS** | Caller asks for a human intake line or crisis fallback | Receives a clickable, verified public intake number (starting with Legal Aid of Sonoma County or `988`/`911` in crisis) with zero unverified or conflicting hours. |
| 4 | **Compliance & Graceful Failure Controls** | Inbound `STOP`/`HELP`, unprompted replies, or landline numbers | Carrier-enforced instant `STOP`/`HELP`; calm inbound auto-reply explaining the line does not read free-text replies; non-fatal handling of landline error `21614`; strict per-call replay deduplication. |

---

## 3. Expected SMS Behavior & Brand Standards

Every SMS leaving BeaconStep must pass our **Dual-Audience Test**: grounding and clear on a cracked phone screen in harsh sunlight (Constituent), and quietly authoritative if read by a judge, public defender, or grantmaker (Institutional).

### 3.1 Constituent-First Behavioral Rules
- **Affirmative opt-in only:** Never send an unsolicited text. Every outbound text requires an explicit voice opt-in or keypad action (`Press 1`, `say yes`, or `Press 9`).
- **Single-segment GSM-7 cap (`<= 160` characters):** Prepaid and Lifeline plans often charge per segment or scramble multipart messages. Keep every message to one clean segment, using plain ASCII/GSM-7 characters and zero em-dashes or en-dashes.
- **Shared-device discretion (zero PII, zero case facts):** Never include caller names, charges, case numbers, probation terms, court dates, or street addresses in an SMS body. Keep the preview text neutral (`BeaconStep notes: ...`) so a notification banner on a locked or shared screen never outs a constituent's legal situation.
- **Bilingual EN/ES parity (`usted` default):** Match the caller's selected language automatically, using respectful formal Spanish (`usted`) and plain everyday vocabulary.
- **Calm, non-coercive tone:** Short sentences, active verbs, and factual disclosures (`General steps only, not legal advice`). Zero countdowns, zero all-caps urgency, and zero legal-system stigma wording.
- **Unified trusted sender:** Voice and SMS originate from the same local Sonoma County `707` number so callers recognize Belen immediately and can tap the sender to call back.
- **Silent landline resilience:** If a caller dials from a landline (Twilio `21614`), never crash the call or read an error aloud; log only sanitized status metadata and continue the voice call smoothly.

### 3.2 Inbound Reply Behavior (Pre-Keyword Phase)
If a constituent replies to an SMS with anything other than carrier-handled `STOP` or `HELP`:
- Do **not** route the reply to an LLM.
- Do **not** store or log the message body.
- Return a single calm auto-reply (EN/ES): *"BeaconStep does not read text replies yet. Call this number to talk with Belen, visit https://beaconstep.org/help, or call 988/911 in an emergency. Reply STOP to opt out."*

---

## 4. Architectural Decisions: Inference Layer, Checklists & Phone Numbers

### 4.1 Should the Inference Layer Persistently Interact via SMS?
**Decision: NO (Prohibited across Sprints 5 to 10).**

Engineering must keep the LLM inference layer strictly behind the voice pipeline (with mandatory Cloud Run Presidio EN+ES redaction) and **never** wire free-form inbound SMS directly to an LLM. Five constraints drive this decision:

1. **Carrier retention breaks privacy:** SMS travels in plaintext across telecom carriers with zero ZDR guarantee. Encouraging free-form texting invites constituents to type sensitive PII, case narratives, and mental health details into permanent carrier logs.
2. **Asynchronous crisis hazard:** A constituent texting an acute crisis over SMS cannot receive real-time interruption and warm handoff the way voice handles `988`/`911` escalation.
3. **Cal. Bus. & Prof. Code 6125-6126 (UPL) exposure:** Multi-turn written Q&A creates a permanent written record that looks far more like tailored legal advice than ephemeral voice navigation paired with vetted static guides.
4. **Budget and quota discipline (`$0` pilot lock):** Open-ended SMS threads create unbounded Twilio segment charges and free-tier LLM token burn.
5. **Better alternative:** Deterministic, zero-LLM keyword replies (Sprint 8) deliver 90% of the utility for talk-and-text-only users with zero hallucination, zero PII retention, and predictable cost.

### 4.2 Should We Send Checklists and Phone Numbers via SMS?

| Content Type | Send via SMS? | Required Implementation Pattern |
| :--- | :---: | :--- |
| **Action Checklists & Saved Notes** | **Link Only** | Send `https://beaconstep.org/notes#c=<16-char>` (or `/steps`). Keeps texts `<= 160` chars, protects shared-device privacy, allows one-tap erase, and renders accessibly on mobile/print. Never dump multi-item checklists into raw SMS bodies. |
| **Verified Public Phone Numbers** | **Yes (Direct)** | Send verified public intake numbers directly in SMS when requested (for example, Legal Aid of Sonoma County, Public Defender, `988`). Phone numbers are one-tap clickable on every phone, even without mobile data. **Hard gate:** Only `verification_status = "verified"` rows from Cloudflare D1 may be sent; never send `verify_before_live`, `conflicting_sources`, or personal operator numbers. |
| **Sensitive Case Details / Dates / Names** | **Never** | Strictly banned from SMS payloads at all stages. |

---

## 5. Prototype Capability Available in Sprint 5

Engineering has already built and deployed roughly 95% of the SMS prototype stack during Sprint 4. No major new SMS architecture is required to go live in Sprint 5.

### What Works Today (Ready to Activate Under `S5-SMS-01`)
- Single-segment GSM-7 (`<= 160` char) bilingual EN/ES templates for Welcome Guide (`/steps`), Post-Call Summary (`/notes#c=<16-char>`), and Press-9 Opt-Out SMS with `Reply STOP to opt out`.
- Short 16-character D1-backed capability codes (`migrations/0003_short_note_codes.sql`) that hydrate `/notes` checkmarks, scrub the URL fragment via `history.replaceState`, and support one-time deletion (`200 -> 410`).
- Per-call D1 replay deduplication and non-fatal Twilio `21614` landline handling.
- Instant kill switch via `SMS_ENABLED = "false"` in `wrangler.toml`.

### Remaining Activation Requirements (Sprint 5 Conditional Goal `S5-SMS-01`)
1. **External human/carrier gate (`#60`):** Complete Sole Proprietor A2P 10DLC Brand + Campaign vetting on the unified `707` DID (approved under Ruling `S4-5`, `<= $25` one-time + `$2/mo`; typical carrier review is 5 to 15 business days).
2. **Configuration & inbound safety:** Set `PILOT_INBOUND_DID` and `SMS_ENABLED = "true"` via PR, verify `TWILIO_FROM_NUMBER` matches the approved `707` DID, and enable Twilio Messaging Service `STOP`/`HELP` plus the calm inbound auto-reply.
3. **Live verification:** Confirm single-segment delivery, `/notes#c=` hydration and erase, landline `21614` tolerance, `STOP` opt-out, and zero PII across Cloudflare and Twilio logs.
4. **Public vs. PIN scope decision:** While production voice stays on `STATIC_IVR_ONLY = "true"` pending `#65` (501(c)(3) fiscal sponsor shield), confirm with Lee whether Press-9 Welcome SMS is open on the static IVR or restricted to PIN-authenticated pilot calls until `#65` clears.

---

## 6. Six-Sprint SMS Development Roadmap (Sprints 5 to 10)

| Sprint | Milestone Theme | SMS Capability Delivered | Retention & Cost Posture | Key Gate / Dependency |
| :--- | :--- | :--- | :--- | :--- |
| **Sprint 5** | **Prototype Activation (Conditional)** | Flip live one-way SMS (`S5-SMS-01`): Welcome Guide (`/steps`), Post-Call Summary (`/notes#c=<code>`), Press-9 Opt-Out, Twilio `STOP`/`HELP`, calm inbound auto-reply, landline `21614` handling. | Zero PII in SMS; `$0` unapproved spend (Ruling `S4-5` 10DLC fee only). | External A2P 10DLC approval (`#60`); does not block Sprint 5 closeout. |
| **Sprint 6** | **D1 Verified Resource Referral SMS** | Allow Belen and IVR menus to text a caller's requested **verified** Sonoma County resource phone number and brief hours directly from Cloudflare D1 (`migrations/0004_county_resources.sql`) in `<= 160` chars. | Only `verification_status = "verified"` D1 rows allowed; zero PII; zero LLM SMS. | `S5-DATA-01` + `S5-HUMAN-01` (human verification of the 5 Sonoma schedules). |
| **Sprint 7** | **Unified Single-PIN Voice + Web Auth (`#157`) & Bounded Keyword Router (`#158`)** | Consolidate to ONE revocable 6-digit PIN per closed-pilot tester (`<= 20` testers, pre-`#65`; retiring cleanly to optional personal PINs post-`#65`), `10`-min single-use `#c=` SMS links, `15`-min `HttpOnly; Secure; SameSite=Strict; Path=/api/notes` functional cookie with `Origin`/`Sec-Fetch-Site` CSRF + `no-store` bfcache defense + progressive `5`/`10` lockout, TCR-safe `/terms` Closed Pilot Access notice + `/privacy` CalOPPA cookie disclosure, plus deterministic **zero-LLM** inbound SMS keywords (`STEPS`, `HELP`, `LEGAL`, `988`/`CRISIS`, `ES`/`EN`, `DELETE`/`BORRAR`) and full FCC 7-keyword opt-out (`STOP`, `QUIT`, `END`, `REVOKE`, `OPT OUT`, `CANCEL`, `UNSUBSCRIBE` + `ALTO`/`BAJA`) with atomic `#c=` token purge. | Zero raw phone numbers, transcripts, free-text notes, PINs, or codes stored in D1; fixed-enum milestones only; offline tester waivers stored outside D1. | ADR-003 + Rulings `S7-1..S7-4`; live `SMS_ENABLED="true"` (`#174`) remains gated on `#60`. |
| **Sprint 8** | **Post-Pilot Expansion & Hardening** | Expand verified county resources and multi-turn Belen quality refinements based on 20-person Sonoma County pilot feedback. | Strictly `verified` D1 rows; `$0` free-tier discipline. | Sprint 7 pilot cohort findings. |
| **Sprint 9** | **Opt-In Micro-Nudges & Delivery Health** | Single caller-requested follow-up reminder (for example, 24-hour check-in with zero case facts and hard 1-nudge cap) plus PII-free delivery, bounce, and opt-out telemetry. | Strictly numeric telemetry; instant `STOP` honored; zero case details in body. | Pilot participant feedback from 20-person Sonoma cohort. |
| **Sprint 10** | **501(c)(3) Charity 10DLC & Multi-County Scale** | Re-register A2P 10DLC under 501(c)(3) Charity EIN (higher throughput, lower carrier fees), enable multi-county D1 SMS referrals, and run a formal counsel + ZDR review before ever considering bounded redacted SMS Q&A. | Enterprise ZDR + nonprofit credit verification (`#7`); zero premature AI texting. | `#65` fiscal sponsor shield + written grant/credit confirmation (`#7`). |

---

## 7. Engineering Acceptance Guardrails (Summary)

Before shipping any SMS change across Sprints 5 to 10, engineering must verify:

- [ ] Every outbound template is `<= 160` GSM-7 characters (EN and ES), includes `Reply STOP to opt out`, and passes zero-dash checks (`node scripts/check-no-dashes.mjs`).
- [ ] Zero caller PII, case facts, unverified D1 resources (`verify_before_live` / `conflicting_sources`), or personal phone numbers appear in any SMS body, log, or public fixture.
- [ ] Inbound SMS never invokes an external LLM; unmapped inbound texts receive the calm static auto-reply without logging message content.
- [ ] `SMS_ENABLED = "false"` remains a single-flag instant kill switch in `wrangler.toml` with zero impact on voice calls.
- [ ] All public docs, code, and GitHub Issues pass `scripts/check-public-hygiene.sh --tracked` with zero secrets, private paths, or internal Drive IDs.
