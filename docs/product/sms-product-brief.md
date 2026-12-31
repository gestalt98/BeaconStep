# BeaconStep SMS Product Brief: Gated Companion Messaging (Stages 1 to 3 / Sprints 5 to 10+)

- **Author:** Jackie (Strategic PR, Brand Navigation & Constituent Experience)
- **Co-Aligned Architecture & RevOps Reference:** `belen-gated-data-architecture-brief-v1.1.md` (`beaconstep-architect` + `cro-revenue` + `jackie`)
- **Audience:** BeaconStep Engineering Team (`lead-swe`, `beaconstep-architect`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-qa-evals`, `beaconstep-devops-deploy`), Counsel/Risk Reviewers, and Founder (`role:human(Lee)`)
- **Initiative:** BeaconStep (`beaconstep.org`) | **Voice Guide:** Belen (`beh-LEHN`, bilingual EN/ES, formal `usted` default)
- **Pilot Scope:** 20-participant closed pilot, Sonoma County, California (scaling toward 10,000+ users)
- **Document Date:** December 30, 2026
- **Version:** `v1.1` (Expanded to align with `belen-gated-data-architecture-brief-v1.1.md`; supersedes `v1.0` at `docs/product/sms-product-brief.md` on `gestalt98/BeaconStep` `main`)
- **Governance & Related Docs:** `covenants.md` v1.3, `gitops-policy.md` v1.3, Rulings `S4-5`, `S5-1`, `S5-2`, `S5-3`, `S6-EXC-01`, `S7-1..S7-4`, `S8-1`; `belen-gated-data-architecture-brief-v1.1.md`, `checklists-product-brief-v1.3.md`, `sms-174-live-activation-checklist-v1.0.md`, `phone-pin-auth-product-brief-v1.0.md`, `phone-pin-auth-legal-risk-review-v1.0.md`, `sprint-07-single-pin-risk-review-v1.0.md`, `web-form-and-analytics-plan-v1.0.md`

> **Disclaimer:** This is a product positioning, architecture-alignment, and RevOps gating brief for planning and review only. It is not legal advice, not a privacy certification, not a tax ruling, and not a pull request specification. Written sign-off from licensed California legal, privacy, and tax counsel is required before enabling Zone 3 (HIPAA / 42 CFR Part 2) or Zone 4 (Counsel-Controlled Legal Vault), before executing commercial SaaS contracts alongside any 501(c)(3) / Model A fiscal-sponsored civic line, and before making any public compliance, zero-retention, or privilege claims.

---

## 1. Executive Position (Jackie's Declaration)

SMS is a **dignified paper-trail replacement**, not a second chatbot and never a conduit for regulated health or legal-vault payloads.

When a constituent leaves a courthouse, sits at a bus stop, or calls from a shelter hallway, they rarely have a pen, reliable Wi-Fi, or mental bandwidth to memorize three phone numbers and four steps. A calm, single-screen text message turns a phone call into something they can act on ten minutes later.

At the same time, SMS is **never private by default**. Carrier networks retain message bodies in plaintext with zero ZDR guarantee, and many constituents share phones with family members, partners, or roommates. Texting case details, clinic names linked to a person, or open-ended AI chat over SMS exposes constituents to privacy harm, unredacted PII leaks, missed mental health crises, California Confidentiality of Medical Information Act (CMIA) / 42 CFR Part 2 exposure, and California unauthorized practice of law (UPL) risk.

**Binding product positions for engineering, GTM, and RevOps:**

1. **Minimum SMS role:** One-way, caller-triggered, bilingual (EN/ES, formal `usted` default) companion messaging that hands constituents a verified link or a verified public phone number in a single `<= 160`-character GSM-7 text.
2. **Operational Zones 0, 1, and 2 only in Stage 1:** Standard A2P 10DLC SMS carries strictly public civic directory info (Zone 1) and neutral short-code links to low-risk procedural steps (Zone 2). Regulated **Zone 3 (PHI / 42 CFR Part 2)** and **Zone 4 (Privileged Counsel Vault)** content **never** flows over standard A2P 10DLC SMS in Stage 1, and zero PHI or privileged text ever appears in SMS bodies, URLs, query parameters, or lock-screen previews even in Stage 2 or Stage 3.
3. **Persistent AI inference over SMS:** **NO.** Do not connect the LLM inference layer to open-ended two-way SMS conversations. Any inbound two-way SMS stays strictly deterministic, HMAC-verified, and keyword-bounded (`STOP`, `QUIT`, `END`, `REVOKE`, `OPT OUT`, `CANCEL`, `UNSUBSCRIBE`, `ALTO`, `BAJA`, `PARAR`, `CANCELAR`, `DETENER`, `HELP`, `AYUDA`, `STEPS`, `PASOS`, `LEGAL`, `ABOGADO`, `988`, `CRISIS`, `ES`, `EN`, `DELETE`, `BORRAR`, plus carrier-layer `START`/`UNSTOP` verification), never free-form AI chat.
4. **User-Held Contact Pattern for health/clinic referrals:** Server-side Zone 2 logs only an abstract procedural step (for example, `step: schedule_primary_care`). Verified public clinic, doctor, or pharmacy contact details ship straight to the user's own device as a neutral opt-in SMS (post-`#60`/`#174`) or downloadable vCard (`.vcf`), keeping BeaconStep's database blind to which provider the caller picked.
5. **Checklists vs. verified public phone numbers:**
   - **Checklists:** Deliver via short, erasable companion links (`/notes#c=<16-char>` or `/steps`), **never** as raw multi-text dumps containing case facts.
   - **Verified public phone numbers:** **YES, send directly in SMS on request** (only rows marked `verification_status = "verified"` in Cloudflare D1 `0004_county_resources.sql`). Direct numbers become one-tap clickable links on every phone, including Lifeline talk-and-text-only devices with no mobile data.
6. **Current live activation truth (`#60` and `#174`):** Twilio A2P 10DLC status (`#60`): **Brand Approved; Starter Campaign Approved (Dec 30, 2026, 1:46 PM PT)**. Issue `#60` remains open solely until the approved sender phone number is attached to the Messaging Service and `#174` live cutover completes; do not claim live US SMS is active until `#174` smoke tests pass. Issue `#221` (missing `/sms` HTML page route) is **CLOSED** via PR `#222` (Dec 29, 2026). Per Ruling `S5-3`, no-SMS Stage 1 pilot usage still works via spoken short-code keypad retrieval on `/notes` and `/steps`.

---

## 2. 4-Zone + Zone 0 Control Spine Alignment

To align SMS cleanly with `belen-gated-data-architecture-brief-v1.1.md`, every SMS read, write, template render, and carrier dispatch sits inside the **4-Zone + Shared Control Spine** architecture behind a single **policy-tagged adapter router** (`TelephonyAdapter` alongside `SttAdapter`, `LlmAdapter`, `TtsAdapter`, and `StoreAdapter`).

### 2.1 Zone Mapping for SMS Traffic

| Zone | Stage 1 Status | SMS Relationship | Strictly Prohibited in SMS |
| :--- | :--- | :--- | :--- |
| **Zone 0: Control Spine** | Live / Pilot | Tracks `tenant_id`, opaque random `subject_id` (mapped from HMAC-SHA256 `anon_id`), append-only `consent_grants` (SMS opt-in scope, channel, disclosure version, `granted_at`, `revoked_at`), and zero-payload `audit_events` (`cid`, `stage`, `status`, `ms`). | Raw phone numbers, names, emails, SMS message bodies, OTPs, PINs, transcripts. |
| **Zone 1: Public Civic Resources** | Live | Supplies verified public intake numbers and brief hours (`0004_county_resources.sql`, `verification_status = "verified"` only) for direct SMS dispatch; records zero-PII daily rollups (`voice_metrics_daily`). | Any `verify_before_live` or `conflicting_sources` rows (`TBD_VERIFY`), personal operator numbers, caller IDs, or IPs. |
| **Zone 2: Operational Navigation State** | Live / Pilot | Triggers neutral link-only SMS (`https://beaconstep.org/notes#c=<16-char>` or `/steps`) pointing to coarse enum tags (`has_id`, `needs`, `checklist_step`, `callback_pref`, `language`) and single opt-in gentle nudges (1-nudge cap, zero case facts). | Legal narratives, arrest/court facts, clinical diagnoses, medication names, SUD disclosures, **provider-to-user links**. |
| **Zone 3: HIPAA / 42 CFR Part 2 Vault** | **Dark (`ZONE_3_ENABLED = false`)** | Fail-closed stub only. No Zone 3 record may touch standard A2P 10DLC SMS in Stage 1. Even in Stage 2 (post-contract), **zero PHI** ever enters SMS bodies, URLs, query strings, or lock-screen previews. | Any PHI, diagnosis, SUD treatment acknowledgment, clinic-to-user association, or unconsented Part 2 re-disclosure. |
| **Zone 4: Counsel-Controlled Legal Vault** | **Dark (`ZONE_4_ENABLED = false`)** | Fail-closed stub only. Standard A2P 10DLC SMS is never a counsel-privileged channel. Zone 4 content is **never** sent in SMS payloads and **never** joined with Zones 1 to 3 in a single LLM prompt, embedding index, or context window. | Case narratives, work product, legal strategy, attorney-client facts, or mixing Zone 4 with Zones 1 to 3. |

### 2.2 Policy-Tagged Adapter Router Enforcement (`TelephonyAdapter`)

Every outbound and inbound SMS path carries an immutable classification tag: `public | nav | phi | privileged`.

```text
SMS Policy Tag Enforcement (Fail-Closed at Runtime):
  public     -> Allowed for Zone 1 verified public directory SMS & /steps links
                (once #60 clears and SMS_ENABLED = "true").
  nav        -> Allowed for neutral /notes#c= links & coarse 1-nudge reminders
                after active consent_grants check; zero PII or provider links.
  phi        -> HARD BLOCK on SMS transport. SMS never carries PHI bodies,
                URLs, or query params (even when ZONE_3_ENABLED === true).
  privileged -> HARD BLOCK on SMS transport. Standard A2P 10DLC SMS is never
                a privileged counsel channel (even when ZONE_4_ENABLED === true).
```

Physical enforcement lives inside the adapter router (not prompt text). Attempting to route `phi` or `privileged` tags through `TelephonyAdapter` throws a non-retryable policy denial and emits a zero-payload `audit_events` entry.

### 2.3 Why the User-Held Contact Pattern Matters for SMS

A common mistake is assuming that texting "Here is your saved reminder for Clinic Y" or logging "User X asked for Pharmacy Z" is harmless because there is no diagnosis code. Under California and federal law, **linking an identifiable or pseudonymous person to a specific health provider, clinic, or pharmacy can still trigger health-privacy liability**:

1. **California Confidentiality of Medical Information Act (CMIA, Cal. Civ. Code section 56 et seq.):** Protects individually identifiable information regarding a person's medical history, mental or physical condition, or **treatment**, extending obligations to software designed to maintain medical information (including mental health apps).
2. **FTC Health Breach Notification Rule (HBNR) & Section 5:** Treats identifiable associations between a user and specific health services, pharmacies, or mental health providers as sensitive health information outside formal HIPAA Covered Entity status.
3. **42 CFR Part 2 (SUD Confidentiality):** Even **acknowledging that a specific person sought care or was referred** to a substance-use disorder (SUD) program can trigger strict Part 2 re-disclosure restrictions.

**How SMS Implements the User-Held Contact Pattern:**
- **Server side (Zone 2):** Belen records only the abstract step (for example, `step: schedule_primary_care` or `step: complete_intake_call`). Zero clinic ID, doctor name, pharmacy address, or provider phone number is joined to `subject_id` in D1.
- **Device side (User-Held):** When a caller selects a provider from Zone 1's verified public directory, the contact details ship straight to the **user's own device** via a single neutral **SMS** (once `#60` and `#174` clear) or a downloadable **vCard (`.vcf`)**. The caller leaves with the exact phone number and address saved on their phone while BeaconStep's database remains blind to *which* provider they chose.
- **Lock-screen note for sensitive categories:** When texting a verified public number for behavioral health, housing, or legal aid, use neutral framing (`BeaconStep info: ...` or `BeaconStep notes: ...`) and let the caller confirm delivery aloud first, because locked screens on shared phones display incoming SMS banners.

---

## 3. Minimum Expected Functions for SMS (Stage 1 MVP / Prototype)

To launch responsibly under Stage 1 (`Zones 0, 1, and 2`), BeaconStep SMS supports four non-negotiable baseline functions:

| # | Function | Trigger | Constituent Outcome |
| :-: | :--- | :--- | :--- |
| 1 | **Welcome / Written Guide SMS** | Caller presses `9` or opts in on voice | Receives a single EN/ES text with `https://beaconstep.org/steps`, plain AI/non-advisory disclosure, and `Reply STOP to opt out`. |
| 2 | **Post-Call Summary Link SMS** | End of consented live Belen turn (once per call, D1-deduped) | Receives `https://beaconstep.org/notes#c=<16-char>` to view coarse non-PII milestone checkmarks on web and erase them with one tap (`200 -> 410`). |
| 3 | **Verified Resource Phone Referral SMS** | Caller asks for a human intake line or crisis fallback | Receives a clickable, verified public intake number (starting with Legal Aid of Sonoma County or `988`/`911` in crisis) with zero unverified or conflicting hours. |
| 4 | **Compliance, Opt-Out & Graceful Failure Controls** | Inbound opt-out keywords, `HELP`/`AYUDA`, `DELETE`/`BORRAR`, unprompted replies, or landline numbers | Carrier + app-enforced opt-out across all 7 FCC keywords (+ ES equivalents); calm static auto-reply explaining the line does not read free-text replies; non-fatal handling of landline error `21614`; strict per-call replay deduplication. |

---

## 4. Expected SMS Behavior, Opt-Out & Shared-Device Safety

Every SMS leaving BeaconStep must pass the **Dual-Audience Test**: grounding and clear on a cracked phone screen in harsh sunlight (Constituent), and quietly authoritative if reviewed by a judge, public defender, sponsor, or grantmaker (Institutional).

### 4.1 Trauma-Informed & Shared-Device Behavioral Rules
- **Affirmative opt-in only:** Never send an unsolicited text. Every outbound text requires an explicit voice opt-in or keypad action (`Press 1`, `say yes`, or `Press 9`).
- **Single-segment GSM-7 cap (`<= 160` characters):** Prepaid and Lifeline plans often charge per segment or scramble multipart messages. Keep every message to one clean segment, using plain ASCII/GSM-7 characters and zero em-dashes or en-dashes.
- **Shared-device & lock-screen neutral preview safety:** Never include caller names, charges, case numbers, probation terms, court dates, street addresses, or sensitive words (such as *court*, *arrest*, *probation*, *mental health*, *clinic*, *addiction*, or *shelter*) in outbound SMS previews or notification copy. Use neutral previews (`BeaconStep notes: ...` / `BeaconStep steps: ...`). Always offer the no-SMS spoken short-code keypad option for callers on borrowed or shared phones.
- **Bilingual EN/ES parity (`usted` default):** Match the caller's selected language automatically, using respectful formal Spanish (`usted`) and plain everyday vocabulary.
- **Calm, non-coercive tone:** Short sentences, active verbs, and factual disclosures (`General steps only, not legal advice`). Zero countdowns, zero all-caps urgency, zero guilt prompts, and zero legal-system stigma wording.
- **Unified trusted sender:** Voice and SMS are designed to originate from the same E.164 sender number (`TWILIO_FROM_NUMBER` / `PILOT_INBOUND_DID`) so callers recognize Belen immediately. Note the open pre-activation verification item in `sms-174-live-activation-checklist-v1.0.md`: confirm in Twilio Console that the approved `#60` campaign type matches the exact E.164 sender number (local `707` A2P 10DLC vs. `8xx` Toll-Free) before flipping `SMS_ENABLED = "true"`.
- **Silent landline resilience:** If a caller dials from a landline (Twilio `21614`), never crash the call or read an error aloud; log only sanitized status metadata (`cid`, `stage`, `status`, `ms`) and continue the voice call smoothly.

### 4.2 Clean Opt-Out, `START`/`UNSTOP` Note & Pre-Keyword Inbound Behavior
- **7 FCC Mandatory Opt-Out Keywords (amended `47 CFR 64.1200(a)(10)`, effective November 25, 2026):** Deterministically honor `STOP`, `QUIT`, `END`, `REVOKE`, `OPT OUT`, `CANCEL`, and `UNSUBSCRIBE` (plus `STOPALL` at Twilio Advanced Opt-Out and Spanish equivalents `ALTO`, `BAJA`, `PARAR`, `CANCELAR`, `DETENER`).
  - `/webhooks/sms` returns empty `<Response/>` (`HTTP 200`), purges unconsumed `#c=`/`#a=` auth codes (`purgeWebAuthCodes`), cancels any pending SMS nudge (`cancelNudge`), and records revocation (`sms_opt_in = 0`, `sms_opt_out_at = now()`, `sms_suppressed = 1`) keyed to `anon_id` without storing message bodies.
- **`START` / `UNSTOP` Re-Opt-In Note (Twilio Advanced Opt-Out & Verified App Gap):**
  - Twilio Advanced Opt-Out handles `START` / `UNSTOP` re-opt-in at the carrier/Twilio layer.
  - **Flagged code gap (do not assume fixed):** As documented in `sms-174-live-activation-checklist-v1.0.md`, `src/voice/sms-keywords.ts` currently has **no** explicit app-level `START` or `UNSTOP` handler (if Twilio forwards `START` to `/webhooks/sms`, it hits `fallback`). Verify live behavior on a controlled test mobile phone during `#174` smoke tests and open a focused follow-up issue if an app-level handler is needed.
- **Data Erasure (`DELETE` / `BORRAR`) kept distinct from SMS opt-out:** Triggers immediate cascading `DELETE subject_id` / `store.deleteCallerData(anonId)` before any LLM call (see Section 5.3).
- **Zero-LLM inbound fallback:** Any unprompted reply outside deterministic keywords (`STOP` set, `HELP`/`AYUDA`, `STEPS`/`PASOS`, `LEGAL`/`ABOGADO`, `988`/`CRISIS`/`EMERGENCIA`, `ES`/`EN`, `DELETE`/`BORRAR`) never reaches an LLM and its body is never logged. Return a single calm bilingual static auto-reply pointing callers to voice, `https://beaconstep.org/help`, and `988`/`911`.

---

## 5. Technical Decisions: Inference, Content Rules & Cascading Deletion

### 5.1 Should the Inference Layer Persistently Interact via SMS?
**Decision: NO (Prohibited across Stage 1 / Sprints 5 to 10).**

1. **Carrier retention breaks privacy:** SMS travels in plaintext across telecom carriers with zero ZDR guarantee.
2. **Asynchronous crisis hazard:** Texting cannot deliver real-time voice interruption and warm handoff for acute `988`/`911` crises.
3. **Cal. Bus. & Prof. Code sections 6125-6126 (UPL) exposure:** Multi-turn written Q&A creates a permanent written record resembling tailored legal advice.
4. **Budget discipline (`$0` pilot lock):** Open-ended SMS threads create unbounded Twilio segment charges and LLM token burn.
5. **Deterministic alternative:** Zero-LLM keyword replies cover the highest-value talk-and-text-only workflows with predictable cost and zero hallucination.

### 5.2 Content Dispatch Matrix

| Content Type | Send via SMS? | Required Implementation Pattern |
| :--- | :---: | :--- |
| **Action Checklists & Saved Notes (Zone 2)** | **Link Only** | Send `https://beaconstep.org/notes#c=<16-char>` (or `/steps`). Keeps texts `<= 160` GSM-7 chars, protects shared-device privacy, enables one-tap erase (`200 -> 410`). |
| **Verified Public Phone Numbers (Zone 1)** | **Yes (Direct)** | Send verified public intake numbers directly on request (`verification_status = "verified"` in `0004_county_resources.sql`). Supports one-tap calling without mobile data. Never send `verify_before_live`, `conflicting_sources`, or personal operator numbers. |
| **User-Held Clinic/Pharmacy Contact** | **Yes (Direct, Unlinked)** | Ship directly to the user's device via neutral SMS or downloadable vCard (`.vcf`); **never** store the provider-to-user link in Zone 2 D1. |
| **Sensitive Case Details, Names, Court Dates** | **Never** | Strictly banned from SMS payloads at all stages. |
| **Zone 3 PHI / 42 CFR Part 2 Records** | **Never** | Physically blocked by `TelephonyAdapter` policy tag `phi`. |
| **Zone 4 Privileged Counsel Vault Content** | **Never** | Physically blocked by `TelephonyAdapter` policy tag `privileged`. |

### 5.3 Cascading `DELETE subject_id` Interaction with SMS

BeaconStep exposes one deterministic deletion command: `DELETE subject_id` (invoked in SMS via `DELETE` / `BORRAR`, in voice via `"delete my data"` / `"borrar mis datos"`, or on `/notes` via single-use `200 -> 410` delete):

- **Zone 2:** Immediately deletes all coarse navigation state, active `/notes#c=` and `#a=` codes (`purgeWebAuthCodes`), session references, and pending SMS nudges (`cancelNudge`) for `subject_id`.
- **Zone 3 (when enabled in Stage 2):** Deletes all tenant-scoped encrypted records and invalidates active consent grants (retaining only legally mandated, content-free compliance/audit tombstone IDs if required by applicable law/counsel).
- **Zone 4 (when enabled in Stage 3):** Executes deletion **only if no active counsel-placed legal hold exists** on that `subject_id` / tenant record. If an active hold applies, Zone 4 deletion pauses while Zones 2 and 3 still clear immediately, recording a hold-respected status in `audit_events` with zero payload.
- **Zone 0 (SMS Suppression Integrity):** Retains only minimal non-content revocation/deletion tombstone metadata required to honor SMS opt-out suppression under amended `47 CFR 64.1200(a)(10)` and audit integrity. Carrier/Twilio message logs sit outside D1 and are disclosed honestly as separate.

### 5.4 Payload Log Scrubbing (All 3 Hops) & Truthful Privacy Disclosure
- **Twilio:** Disable call recording; minimize/avoid SMS body logging; exclude PII from webhook callback URLs; enforce `X-Twilio-Signature` validation (unsigned `POST` returns HTTP `403`).
- **Cloudflare Workers:** Keep `[observability] enabled = false` (zero Logpush) in both staging and production; emit JSON events containing strictly `cid`, `stage`, `status`, and `ms` (`sms_optout`, `sms_help`, `sms_inbound`).
- **GCP Cloud Run Presidio:** Log `cid`, status code, and latency only; zero raw text or phone numbers.
- **Truthful privacy wording:** Never say "We never touch, see, or process your phone number." Always state truthfully that raw phone numbers are not stored in the milestone database (D1), while disclosing transient processing by Twilio and Cloudflare during calls, texts, or sign-in and HMAC-SHA256 pseudonymization (`anon_id`).

---

## 6. Standardized Presets, Entity Separation & RevOps Rules (`cro-revenue`)

### 6.1 Standardized Vault Presets & Reusable Procurement Trust Binder
Custom per-county SMS retention schedules, one-off legal clauses, and bespoke HIPAA/legal engineering destroy margin and trap small teams in consulting.

- **Standardized presets only:** Deploy only fixed, pre-engineered presets (`preset: standard_90d_nav`, `preset: hipaa_part2_standard`, `preset: counsel_hold_standard`). Regulated vaults use standardized, pre-audited presets rather than bespoke per-tenant retention engineering.
- **Reusable Procurement Trust Binder:** Assemble one standardized folder before Stage 2/3 enterprise cycles containing: MSA + Order Form template (separating ongoing service terms from one-time compliance onboarding), standard BAA/DPA template (aligned to verified vendor-eligible SKUs), Subprocessor Matrix (exact ZDR vs. non-ZDR and BAA-eligible status), Non-ZDR vs. ZDR Architecture Sheet, and Security/Audit/Incident Response One-Pager.

### 6.2 Entity & Billing Separation (Public-Safe Boundary)

Regulated commercial Zone 3 and Zone 4 deployments must **never** be commingled with a 501(c)(3) nonprofit or Model A fiscally sponsored civic line. Civic pilot funds support public non-advisory navigation (Zones 0, 1, and 2), while any future regulated commercial contracts operate under a separate legal entity, separate billing/vendor accounts, and counsel-reviewed licensing terms.

**Hard Rules:**
- Never unlock Zone 3 or Zone 4 on an LOI, verbal promise, pilot handshake, or pending grant.
- Never unlock Zone 3 or Zone 4 without a signed annual contract under a separate commercial entity, covering required vendor compliance tiers, legal review, and security setup upfront.
- Keep **Stage 1** strictly out of **6 to 18 month formal county/defender RFP cycles**; focus on fast discretionary or micro-purchase pilot partnerships to prove completion, `#174` SMS delivery reliability, and voluntary return usage first.

---

## 7. Messaging, Claim Hygiene & Dual-Track GTM (`jackie`)

### 7.1 "Say This / Never Say This" Claim Hygiene for SMS Copy

| Topic | Say This (Verified & Defensible) | Never Say This (Legal / Trust / RevOps Exposure) |
| :--- | :--- | :--- |
| **A2P 10DLC / Live SMS Status** | "Twilio Brand and Starter Campaign (`#60`) are approved (Dec 30, 2026, 1:46 PM PT). Live US SMS activates once the sender number is attached and `#174` smoke tests pass." | "Live US texting is already active for everyone" (before sender attachment and `#174` live cutover complete). |
| **SMS Privacy & Shared Phones** | "SMS carries neutral links and verified public numbers only. Because carriers log texts and screens can be shared, you can always use a spoken code instead." | "Our texts are private, encrypted, and HIPAA-protected." |
| **Stored Phone Numbers** | "We do not store your raw phone number in our milestone database; numbers pass transiently through our phone carrier and edge network during calls, texts, or sign-in." | "We never touch, see, or process your phone number." |
| **Health / Clinic Referrals** | "Belen texts verified public clinic info straight to your phone so you hold it yourself; we do not link which clinic or pharmacy you chose to your profile." | "Belen remembers your doctor, pharmacy, and clinic visits for you." |
| **HIPAA / Zone 3** | "HIPAA-ready vault boundaries are designed into the architecture and currently disabled. Standard SMS never carries medical records or PHI." | "BeaconStep is HIPAA-compliant." / "Text us your medical questions." |
| **Attorney-Client Privilege / Zone 4** | "Standard SMS is never attorney-client privileged. Zone 4 is a dark, counsel-directed processor vault disabled in Stage 1." | "Texting Belen is protected like talking to your lawyer." |
| **Zero Data Retention (ZDR)** | "Stage 1 uses fail-closed PII redaction on voice before free-tier AI. Standard SMS uses zero LLM processing. Enterprise ZDR activates only when funded by contract." | "We run enterprise zero data retention today." |
| **Opt-Out / `START`** | "Reply STOP (or QUIT, END, REVOKE, OPT OUT, CANCEL, UNSUBSCRIBE, ALTO, BAJA, PARAR) to opt out; Twilio Advanced Opt-Out handles START/UNSTOP (app-level gap tracked for `#174` live QA)." | Promising app-level `START` persistence before `#174` confirms live carrier handling. |
| **Entity / Nonprofit Separation** | "BeaconStep is seeking a Model A 501(c)(3) fiscal sponsor for the civic pilot (Zones 0-2). Regulated commercial vaults run under separate entity contracts and compliance onboarding." | "BeaconStep is a 501(c)(3) nonprofit" (pre-agreement) or "Donations fund our commercial HIPAA SaaS." |
| **Standardized Vault Presets** | "Regulated vaults deploy with standardized, pre-audited presets documented in our Procurement Trust Binder." | "We will build custom bespoke HIPAA or legal SMS-retention rules for standard deployments." |

### 7.2 Dual-Track GTM & Post-Modern Institutional Tone
- **Track A (Institutional Buyers/Partners/Sponsors):** Awareness -> Consideration (architecture, claim-hygiene brief, Procurement Trust Binder) -> Evaluation (15-min risk briefing) -> Commitment (discretionary pilot MOU in Stage 1; signed annual license + compliance onboarding + BAA in Stages 2/3) -> Expansion & Stewardship. Lead with deterministic guardrails, zero-PHI SMS boundaries, and honest readiness. Zero end-user PII in partner CRM trackers.
- **Track B (Low-Trust End Users):** Zero-account discovery -> Upfront plainspoken disclosures -> Affirmative opt-in -> Concrete value moment (one doable step or verified public number) -> Safe exit / warm handoff (`0`) / instant `DELETE`. Optimize for **faster, calmer resolution**, not engagement spikes.
- **Design Direction:** Crisp `1px` architectural hairlines, shadow-free tonal stepping, generous whitespace, `Newsreader` serif display + `Atkinson Hyperlegible Next` sans + `JetBrains Mono` indices/status tags, zero dark-pattern urgency, zero criminal-justice stigma imagery.

---

## 8. Prototype Baseline & Current Operational Status (December 30, 2026)

### What Already Exists on `gestalt98/BeaconStep` (`main`)
- Single-segment GSM-7 (`<= 160` char) bilingual EN/ES templates for Welcome Guide (`/steps`), Post-Call Summary (`/notes#c=<16-char>`), and Press-9 Opt-Out SMS with `Reply STOP to opt out`.
- Short 16-character D1-backed capability codes (`migrations/0003_short_note_codes.sql`) hydrating `/notes`, scrubbing URL fragments via `history.replaceState`, and enforcing `200 -> 410` single-use delete.
- Seeded `sonoma_ca` rows in `0004_county_resources.sql` (5 `verified` eligible for `#156` SMS: `988`, `911`, and 3 Legal Aid lines; 8 blocked `verify_before_live` / `conflicting_sources`).
- `/sms` HTML page route live in `wrangler.toml` and `src/index.ts` (`#221` **CLOSED** via PR `#222`, Dec 29, 2026).
- Deterministic keyword router (`src/voice/sms-keywords.ts`) honoring FCC opt-out keywords, `HELP`/`AYUDA`, `STEPS`/`PASOS`, `LEGAL`/`ABOGADO`, `988`/`CRISIS`, `ES`/`EN`, `DELETE`/`BORRAR` (with `START`/`UNSTOP` flagged for `#174` live verification).
- Instant fail-closed kill switch via `SMS_ENABLED = "false"` in `wrangler.toml` and `scripts/check-sms-deploy-guard.mjs` (enforcing Ruling `S8-1`: `PILOT_INBOUND_DID` and `TWILIO_FROM_NUMBER` stored as Worker secrets only).
- Scoped budget exception **Ruling `S6-EXC-01`** approved paid Twilio A2P 10DLC vetting as the lone exception to the `$0` upfront pilot rule (superseding the earlier `S4-5` reference).

### Remaining Pre-Activation Steps (Ref: `sms-174-live-activation-checklist-v1.0.md`)
1. **Brand Approved; Starter Campaign Approved (Dec 30, 2026, 1:46 PM PT):** Keep `#60` open solely until the sender phone number is attached to the Messaging Service and `#174` live cutover completes.
2. Confirm approved campaign type matches exact E.164 sender number (`707` local vs. `8xx` Toll-Free) and attach in Sender Pool.
3. Verify `https://beaconstep.org/sms`, `/terms`, and `/privacy` return HTTP `200` with login-free EN/ES disclosures and TCR non-sharing clause.
4. Provision `PILOT_INBOUND_DID` and `TWILIO_FROM_NUMBER` secrets via Wrangler (`--env staging` and prod), run `check-sms-deploy-guard.mjs --dry-run`, flip `SMS_ENABLED = "true"` staging first, then prod.
5. Run all 9 manual smoke tests from a controlled test mobile phone (including `START`/`UNSTOP` carrier-layer check, landline `21614`, unsigned `403`, and zero-PII log check). Keep `STATIC_IVR_ONLY = "true"` until `#65` and `#210` clear.

---

## 9. Phased Roadmap & Go/No-Go Gates (Stage 1 -> Stage 2 -> Stage 3)

### 9.1 Sprint-to-Stage Alignment

| Stage | Sprint Alignment | SMS Capability | Data Zones Active | Budget / Commercial Posture |
| :--- | :--- | :--- | :--- | :--- |
| **Stage 1** | Sprints 5 to 9 (`#174` activation, `#156`-`#159` hardening) | One-way EN/ES Welcome (`/steps`), Summary (`/notes#c=`), Verified D1 phone referrals (`#156`), unified single-PIN + 10-min `#c=` auth (`#157`), deterministic zero-LLM keywords (`#158`), 1-nudge cap (`#159`), User-Held Contact `.vcf`/SMS handoff. | Zones 0, 1, 2 only. **Zones 3 & 4 DARK (`false`).** | `$0` upfront infra (scoped `S6-EXC-01` Twilio vetting only). **Zero 6-18 mo formal RFPs.** |
| **Stage 2** | Post-pilot / Anchor Partner (`HIPAA / Part 2`) | Neutral opt-in appointment/check-in nudges only (pointing to authenticated web shell); **zero PHI** ever enters SMS bodies, URLs, or previews. | Zones 0, 1, 2 + **Zone 3** (separate encrypted DB, KMS keys, BAAs, Part 2 flag). | Signed annual contract + **separate compliance onboarding** + separate commercial entity. |
| **Stage 3** | Counsel-Directed (`Public Defender / Legal Aid`) | Same strict non-privileged SMS boundary (neutral link/callback notice only). Standard A2P 10DLC SMS never carries Zone 4 work product. | Zones 0, 1, 2 + **Zone 4** (counsel-owned tenant, legal holds, zero Z1-Z3 prompt joins). | Signed counsel processor contract + **separate compliance onboarding** + separate commercial entity. |

### 9.2 Stage 1 / Stage 2 / Stage 3 Go/No-Go Gate Table

| Gate Transition | Legal Approval | Technical Approval | Vendor / Security Approval | Commercial / RevOps / Entity Gate | PR / Messaging Approval |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Stage 1 Live** (`Zones 0, 1, 2`) | Entity shield (`#65`) + written CA counsel sign-off (`#210`) on EN/ES disclosures & tester agreement | `ZONE_3_ENABLED=false`, `ZONE_4_ENABLED=false`; `TelephonyAdapter` blocks `phi`/`privileged`; `#174` smoke tests pass; `check-sms-deploy-guard.mjs` green | Twilio Brand Approved + Starter Campaign Approved (`#60`, Dec 30, 2026, 1:46 PM PT); sender attached to Messaging Service & `#174` cutover complete; `help@beaconstep.org` live (`#187`); Sonoma schedules verified (`#176`); `[observability] enabled = false` | Strictly `$0` infra (scoped `S6-EXC-01` exception only); **no 6-18 mo formal RFPs**; fast pilot tracking completion & return usage; philanthropic/pilot ledger separated | `/sms`, `/privacy`, `/terms` live HTTP `200`; claim-hygiene audit passed (no HIPAA/privilege/ZDR/nonprofit-subsidy claims) |
| **Stage 2: Unlock Zone 3** (`HIPAA / Part 2`) | Signed entity/partner BAA (per legal-entity rule); Privacy & Security Officers named; SRA + Breach Plan approved | Separate encrypted DB + per-tenant KMS keys; router still blocks **all** `phi` from SMS; Part 2 flag tested; cascading `DELETE` verified | Paid enterprise SKUs funded; signed BAAs + subprocessor flow-downs on file; cyber/E&O bound | **Signed annual contract + separate compliance onboarding** covering 100% upfront setup; ongoing Compliance OpEx owner funded; **separate commercial entity & billing ledger** (arm's-length IP license); standard presets + Trust Binder | Updated `/privacy`, `/sms`, & partner trust packet approved; exact vendor-scoped HIPAA claims verified; zero bespoke custom-rule promises for standard deployments |
| **Stage 3: Unlock Zone 4** (`Counsel Vault`) | Signed counsel-directed processor agreement + outside counsel privilege/*Kovel* review completed | Counsel-owned encrypted tenant live; legal-hold pause on `DELETE` tested; hard block keeping `privileged` off SMS & preventing Z1-Z3 + Z4 prompt joins | Enterprise ZDR contracts active; model-training opt-out verified in writing; cyber/E&O & audit logging verified | **Signed annual contract + separate compliance onboarding**; legal-hold OpEx owner staffed/funded; **zero commingling with 501(c)(3)/Model A ledger**; arm's-length license cleared; standardized Trust Binder presets only | Public Defender pitch strictly uses "counsel-directed, ZDR, minimal state"; zero blanket "AI privilege" claims; clear commercial vs. civic entity disclosure |

---

## 10. Engineering Acceptance Guardrails (Summary)

Before shipping any SMS change across Stages 1 to 3 (Sprints 5 to 10+), engineering must verify:

- [ ] Every outbound template is `<= 160` GSM-7 characters (EN and ES), includes `Reply STOP to opt out`, uses neutral lock-screen-safe previews, and passes zero-dash checks (`node scripts/check-no-dashes.mjs`).
- [ ] `TelephonyAdapter` physically rejects `phi` and `privileged` tags (fail-closed) with zero-payload `audit_events` denial logging; `ZONE_3_ENABLED = false` and `ZONE_4_ENABLED = false` in Stage 1.
- [ ] User-Held Contact Pattern verified: zero clinic, doctor, or pharmacy IDs/links joined to `subject_id` in Zone 2 D1.
- [ ] Zero caller PII, case facts, unverified D1 resources (`verify_before_live` / `conflicting_sources`), or personal phone numbers appear in any SMS body, log, or public fixture.
- [ ] All 7 FCC opt-out keywords (+ ES equivalents) purge `#c=`/`#a=` codes and cancel pending nudges; `START`/`UNSTOP` carrier handling verified live in `#174`; `DELETE`/`BORRAR` executes cascading deletion honoring legal holds (Zone 4 only) while preserving minimal suppression tombstones (Zone 0).
- [ ] Inbound SMS never invokes an external LLM; unmapped inbound texts receive the calm static auto-reply without logging message content.
- [ ] `SMS_ENABLED = "false"` remains a single-flag instant kill switch in `wrangler.toml`, and `[observability] enabled = false` stays enforced in both staging and production.
- [ ] All public docs, code, and GitHub Issues pass `scripts/check-public-hygiene.sh --tracked` with zero secrets, private paths, or internal Drive IDs.

---

*End of brief. Prepared under `jackie` aligned with `belen-gated-data-architecture-brief-v1.1.md`. Strictly UTF-8, ASCII clean, LF line endings, zero em/en-dashes, zero smart quotes, zero Drive IDs or URLs.*
