# BeaconStep Checklists & Notes Product Brief: Gated Procedural Stability (Stages 1 to 3 / Sprints 5 to 10+)

- **Author:** Jackie (Strategic PR, Brand Navigation & Constituent Experience)
- **Co-Aligned Architecture & RevOps Reference:** `belen-gated-data-architecture-brief-v1.1.md` (`beaconstep-architect` + `cro-revenue` + `jackie`)
- **Audience:** BeaconStep Engineering Team (`lead-swe`, `beaconstep-architect`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-qa-evals`, `beaconstep-devops-deploy`), Counsel/Risk Reviewers, and Founder (`role:human(Lee)`)
- **Initiative:** BeaconStep (`beaconstep.org`) | **Voice Guide:** Belen (`beh-LEHN`, bilingual EN/ES, formal `usted` default)
- **Pilot Scope:** 20-participant closed pilot, Sonoma County, California (scaling toward 10,000+ users)
- **Document Date:** December 30, 2026
- **Version:** `v1.3` (Expanded to align with `belen-gated-data-architecture-brief-v1.1.md` and `sms-product-brief-v1.1.md`; supersedes `v1.2`)
- **Governance & Related Docs:** `covenants.md` v1.3, `gitops-policy.md` v1.3, Rulings `S4-5`, `S4-7`, `S5-1`, `S5-2`, `S5-3`, `S6-EXC-01`, `S7-1..S7-4`, `S8-1`; `belen-gated-data-architecture-brief-v1.1.md`, `sms-product-brief-v1.1.md`, `sms-174-live-activation-checklist-v1.0.md`, `phone-pin-auth-product-brief-v1.0.md`, `phone-pin-auth-legal-risk-review-v1.0.md`, `sprint-07-single-pin-risk-review-v1.0.md`, `web-form-and-analytics-plan-v1.0.md`

> **Disclaimer:** This is a product positioning, architecture-alignment, and RevOps gating brief for planning and review only. It is not legal advice, not a privacy certification, not a tax ruling, and not a pull request specification. Written sign-off from licensed California legal, privacy, and tax counsel is required before enabling Zone 3 (HIPAA / 42 CFR Part 2) or Zone 4 (Counsel-Controlled Legal Vault), before executing commercial SaaS contracts alongside any 501(c)(3) / Model A fiscal-sponsored civic line, and before making any public compliance, zero-retention, or privilege claims.

---

## 1. Executive Position (Jackie's Declaration)

**Checklists & Notes** turns Belen from a one-off helpline into a persistent, bilingual, trauma-informed **reentry and life-stabilization partner** operating across five core pillars: **Housing**, **Food**, **Jobs**, **Mental Health** (warm navigation + immediate `988`/`911` crisis escalation, zero diagnosis or therapy), and **Case Management** (procedural checklists, document gathering, and appointment prep that survive across calls).

People living in survival mode rarely fail because they do not know what to do. They fail because six small administrative steps fall apart under stress. Externalizing memory into one calm, portable, pseudonymous ledger changes the odds without asking anyone to carry a binder, maintain an account, or re-explain their worst day from scratch.

At the same time, persistence must **never** create a surveillance trail, a fake claim of "AI privilege," or unpriced regulated-data liability. Checklists & Notes keeps **Stage 1 strictly inside Zone 1 (public directories) and Zone 2 (coarse low-risk navigation state)** while keeping **Zone 3 (HIPAA / 42 CFR Part 2)** and **Zone 4 (Counsel-Controlled Legal Vault)** built as **dark, fail-closed stubs** (`ZONE_3_ENABLED = false`, `ZONE_4_ENABLED = false`) until a funded, contracted partner clears every legal, technical, security, entity, and RevOps gate.

**Binding product positions for engineering, GTM, and RevOps:**

1. **One doable next step:** Belen holds the full chain in the background and surfaces **just one doable next step** at a time, with a built-in Plan B when real-world barriers appear (no ID, no car, no mailing address, shared phone, limited prepaid minutes, or language mismatch).
2. **Explicit 4-Zone + Zone 0 tagging (`public | nav | phi | privileged`):** Every Notes read, write, search, and inference call passes through one **policy-tagged adapter router**. In Stage 1, Notes accepts `public` and `nav` tags only; `phi` and `privileged` routes fail closed at runtime.
3. **User-Held Contact Pattern (no server-side provider linkage):** Notes records only abstract procedural steps server-side (for example, `step: schedule_primary_care`). Actual clinic, doctor, or pharmacy contact details live strictly on the **user's own device** (downloadable vCard `.vcf`, client-side checklist, or neutral opt-in SMS post-`#60`/`#174`).
4. **Privilege realism (zero false promises):** Stage 1 user notes are **never** "privileged" or "attorney-client protected." Under *United States v. Heppner* (S.D.N.Y. Feb. 2026), self-directed consumer AI notes are unprivileged and potentially discoverable. Data minimization is the real defense in Stages 1 and 2.
5. **Hard cross-zone prompt isolation:** Zone 4 counsel-controlled notes may **never** be joined, merged, or retrieved alongside Zones 1, 2, or 3 inside a single LLM prompt, embedding index, or context window.
6. **Auth & link-only SMS alignment:** Option A auth (`anon_id = HMAC-SHA256(AUTH_PHONE_PEPPER, e164_phone)` + salted `PBKDF2-SHA256` 100k PIN hash; Option B encrypted phone vault deferred) remains gated behind `AUTH_ENABLED = "false"` until blockers clear. Under Sprint 7 consolidation, the 20-person closed pilot uses a **single revocable 6-digit Invite PIN** (`INVITE_PINS_ENC`) plus single-use **10-minute `#c=` SMS links** minting a **15-minute `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/notes/*`** (`Cache-Control: no-store`, zero `localStorage`/`sessionStorage`). Replace any overbroad `"zero cookies"` claim on `/privacy` with an accurate functional-cookie disclosure.
7. **No-SMS pilot readiness (`S5-3`):** Twilio A2P 10DLC status (`#60`): **Brand Approved; Starter Campaign Approved (Dec 30, 2026, 1:46 PM PT)**. Issue `#60` remains open solely until the approved sender phone number is attached to the Messaging Service and `#174` live cutover completes. Per Ruling `S5-3`, Stage 1 `/notes` and `/steps` also work cleanly **without SMS** via spoken short-code keypad retrieval on shared or borrowed phones.
8. **Strict UPL and clinical boundaries:** Belen is strictly a procedural guide, never a lawyer (Cal. Bus. & Prof. Code sections 6125-6126) and never a clinician. Acute crisis triggers immediate `988` / `911` escalation.

---

## 2. Core Narrative: The 6-Step Friction Trap

Getting help in California rarely looks like one task. Even something "simple" like securing an intake appointment or replacing an ID quietly fractures into a six-step administrative chain:

1. **Find the right agency number** (not an outdated phone number from an old flyer).
2. **Call inside a narrow intake window** while staying on hold on a prepaid minute plan or borrowed phone.
3. **Track down missing documents** (ID, proof of residency, or referral letter) that the caller may not have.
4. **Arrange transit across town** without a car or bus fare.
5. **Remember exact voicemail instructions or a caseworker's name** days later without a stable desk or notebook.
6. **Call back before a short waitlist or deadline quietly expires.**

Under calm, housed conditions with a desk, a printer, and reliable Wi-Fi, any single step is a minor errand. When someone is sleeping in a car, coming off a substance, or carrying court anxiety, stress eats working memory alive. Systems silently assume a calm, housed person with bandwidth and resources. One dead-end phone tree or one lost scrap of paper feels like hitting a brick wall, and the entire chain collapses.

Checklists & Notes absorbs that friction by holding the six-step chain in the background, surfacing just the next doable action, pairing barriers with practical fallbacks, and saving progress pseudonymously so missing a day never resets a caller to zero.

---

## 3. Target Outcomes (Five Core Pillars, Strict Non-Advisory Boundaries)

Belen never provides legal advice, strategy, diagnosis, dosing guidance, or eligibility guarantees. Target outcomes stay concrete, dignified, and strictly procedural:

| Population / Pillar | Core Friction Point | Measurable, Dignified Outcomes | Boundary / Safety Rule |
| :--- | :--- | :--- | :--- |
| **Housing & Unhoused Callers** | Repeating trauma across fragmented agencies; losing paper packets and IDs; missing shelter callbacks. | Hold **one active thread** across shelter intake, ID and vital-records replacement, mailing-address setup, and Coordinated Entry check-ins without repeating their story. | Procedural checklists only; no housing eligibility guarantees. |
| **Food & Benefits** | Complex CalFresh windows, documentation gaps, and outdated pantry hours. | Sequence CalFresh steps, food bank schedules, and barrier-aware meal access in one doable checklist step. | Verified public directory rows (`0004_county_resources.sql`) only. |
| **Jobs & Work Readiness** | Missing ID/resume prerequisites and scattered reentry-friendly employer leads. | Track ID, resume, and application prerequisites across calls without resetting progress. | No employment guarantees; public programs only. |
| **Mental Health & SUD Navigation** | The fragile window between wanting help and walking in the door; detox fog and transit gaps. | Sequence Medi-Cal or coverage steps, intake prep (call windows, what to bring), and transit workarounds using **User-Held Contacts** only. | Zero clinical advice, diagnosis, or dosing. Instant `988` / `911` escalation in acute crisis. Zero provider-to-user links stored in Zone 2. |
| **Case Management & Justice-Involved Callers** | Overlapping court, probation, and legal-aid deadlines where one missed call creates severe consequences. | Fewer missed dates, completed probation or Day Reporting check-ins, and structured **3-question voicemail or intake prep** for a public defender or legal aid attorney. | Zero legal advice, strategy, or plea/motion guidance. Never claim Stage 1 notes are attorney-client privileged. Warm handoff (`0`) to human intake. |

---

## 4. 4-Zone + Zone 0 Control Spine & Adapter Router Alignment

Every Checklists & Notes operation flows through the **4-Zone + Shared Control Spine** architecture defined in `belen-gated-data-architecture-brief-v1.1.md`, enforced by a single **policy-tagged adapter router** wrapping five ports: `SttAdapter`, `LlmAdapter`, `TtsAdapter`, `StoreAdapter`, and `TelephonyAdapter`.

### 4.1 Zone Mapping for Notes & Checklists

| Zone | Stage 1 Status | Stored Notes / Metadata | Strictly Prohibited | Isolation / Retention Rule |
| :--- | :--- | :--- | :--- | :--- |
| **Zone 0: Control Spine** | Live / Pilot | `tenant_id`, random opaque `subject_id` (mapped from HMAC-SHA256 `anon_id`), append-only `consent_grants`, zero-payload `audit_events`. | Phone numbers, names, emails, note text, transcripts, audio. | Shared metadata spine; zero content payload ever enters `audit_events`. |
| **Zone 1: Public Civic Resources** | Live | Verified county directories (`0004_county_resources.sql`), zero-PII daily rollups (`voice_metrics_daily`). | Any user-level identifier, free text, IP addresses, unverified schedules. | Public read-only data; `verification_status = 'verified'` rows only. |
| **Zone 2: Operational Navigation State** | Live / Pilot | Coarse enum tags (`has_id`, `needs`, `checklist_step`, `callback_pref`, `language`) tied to `subject_id`. | Legal narratives, arrest/court facts, clinical diagnoses, medication names, SUD disclosures, **provider-to-user links**. | 24-hour `/notes#c=` short codes (10-min single-use auth path in Sprint 7); instant delete/wipe (`200 -> 410`). |
| **Zone 3: HIPAA / 42 CFR Part 2 Vault** | **Dark (`ZONE_3_ENABLED = false`)** | Dedicated encrypted health/SUD navigation notes (only post-contract). | Any PHI in SMS bodies, URLs, query strings, logs, or non-BAA vendors. | Separate encrypted DB, per-tenant KMS keys, BAA vendor chain, separate `part2_redisclosure_flag`. |
| **Zone 4: Counsel-Controlled Legal Vault** | **Dark (`ZONE_4_ENABLED = false`)** | Counsel-directed intake/work-product notes under attorney control. | **Joining, merging, or retrieving Zone 4 with Zones 1, 2, or 3 in any single LLM prompt, embedding index, or context window.** | Separate counsel-owned encrypted tenant; counsel controls holds, export, and destruction. |

### 4.2 Policy-Tagged Adapter Router Rules (`public | nav | phi | privileged`)

```text
Notes Policy Tag Enforcement (Fail-Closed at Runtime):
  public     -> Allowed on Zone 1 public directories & approved Stage 1 free tiers.
  nav        -> Requires Presidio + spaCy redaction seam (Cloud Run, 400 ms fail-closed
                timeout) before any non-ZDR LLM; coarse enum state only in D1.
  phi        -> HARD BLOCK unless provider.hasSignedBaa && provider.isZdr
                && ZONE_3_ENABLED === true && active consent_grants verified.
  privileged -> HARD BLOCK unless provider.isZdr && tenant.counselOwned === true
                && ZONE_4_ENABLED === true && crossZoneJoin === false.
```

Attempting to route `phi` or `privileged` notes to a non-ZDR or non-BAA adapter (or attempting to join Zone 4 notes with Zones 1 to 3 inside a single prompt) throws a non-retryable policy error and emits a zero-payload `audit_events` denial entry.

### 4.3 The User-Held Contact Pattern (Why Non-Diagnostic Links Still Trigger Health Law)

Saving "User X bookmarked Clinic Y" or "User X checked off calling Pharmacy Z" is **not** automatically safe just because no diagnosis code is stored. Under current California and federal law:

1. **California CMIA (Cal. Civ. Code section 56 et seq.):** Protects individually identifiable information about medical history, mental or physical condition, or **treatment**, extending obligations to software designed to maintain medical information (including mental health apps).
2. **FTC HBNR & Section 5:** Treats identifiable associations between a user and specific health services, pharmacies, or mental health providers as sensitive health information outside formal HIPAA Covered Entity status.
3. **42 CFR Part 2 (SUD Confidentiality):** Even **acknowledging that a specific person sought care or was referred** to an SUD program can trigger strict Part 2 re-disclosure restrictions.

**How Notes Implements the User-Held Contact Pattern:**
- **Server side (Zone 2):** D1 stores only the abstract procedural step (such as `step: schedule_primary_care` or `step: complete_intake_call`). Zero clinic ID, doctor name, pharmacy address, or provider phone number is joined to `subject_id`.
- **Device side (User-Held):** Specific provider contact details live exclusively in the **user's own hands**: a client-side checklist in local browser view (zero server persistence), a downloadable **vCard (`.vcf`)**, or a single neutral **SMS** (once `#60` and `#174` clear).
- **Result:** The caller keeps the exact phone number and address they need, while BeaconStep's database stays blind to *which* clinic, doctor, or pharmacy they chose.

### 4.4 Legal & Privilege Realism (*United States v. Heppner* vs. *Kovel* / Counsel-Directed Systems)

Engineering, product, and GTM teams must be blunt about privilege law:

1. **No blanket "AI privilege" exists:** Speaking to or saving notes with an AI tool does **not** automatically confer attorney-client privilege or work-product protection.
2. **Self-directed consumer AI vs. counsel-directed workflow:** Federal case law, notably *United States v. Heppner* (S.D.N.Y. Feb. 2026), underscores a sharp boundary: an individual using a consumer AI tool on their own initiative generates **unprivileged** records that can be discoverable or subpoenaed. By contrast, materials created inside a **counsel-directed workflow** (analogous to the *Kovel* doctrine for necessary agents assisting counsel, work-product doctrine, or a confidential attorney-controlled system-of-record processor comparable to Clio) sit inside an established legal-agency framework.
3. **Binding rule for Notes:**
   - **Never call Stage 1 or Stage 2 user notes "privileged" or "attorney-client protected."** Data minimization (zero case narratives, confessions, or legal facts in Zones 1 and 2) is the real defense.
   - **Zone 4 activates only in Stage 3** when a licensed Public Defender office or legal aid organization contracts BeaconStep's separate commercial entity as a confidential processor operating strictly under counsel's direction and control. Written outside California counsel review is mandatory before deployment.

---

## 5. Minimum Expected Functions, UX Standards & SMS Integration

### 5.1 Five Non-Negotiable Baseline Functions (Stage 1 MVP)

| # | Function | Trigger | Constituent Outcome |
| :-: | :--- | :--- | :--- |
| 1 | **Anonymous Checklist Creation** | Consented live Belen voice turn | Saves minimized Zone 2 procedural step state keyed solely by HMAC-SHA256 `anon_id` / `subject_id` in Cloudflare D1 (`milestones`), surfacing one doable next step plus any Plan-B barrier note. |
| 2 | **Calm Web View (`/notes` & `/steps`)** | Opening `/notes#c=<16-char>` or entering a short keypad code | Renders readable, print-ready (`@media print`) single-card steps in EN or ES with immediate `history.replaceState` URL scrubbing, `Cache-Control: no-store`, and zero `localStorage`/`sessionStorage`. |
| 3 | **No-SMS Shared-Phone Retrieval** | Caller dials back or visits `/notes` with spoken short code | Retrieves active progress without requiring SMS or tying data to a phone number; protects callers on shelter desk phones or borrowed devices. |
| 4 | **One-Tap, Voice & SMS Instant Delete** | Saying `"delete my data"` / `"borrar mis datos"`, tapping delete, or texting `DELETE`/`BORRAR` | Deterministic pre-LLM intercept invokes cascading `DELETE subject_id` (`deleteCallerData(anonId)`); `POST /api/notes/delete` enforces single-use `200 -> 410` semantics. |
| 5 | **Warm Human Handoff & Crisis Exit** | Pressing `0`, requesting advice/strategy, or expressing acute crisis | Exits immediately to verified human intake/legal aid guidance or `988` / `911` without trapping the caller inside a checklist loop. |

### 5.2 Visual System & Trauma-Informed UX Rules
- **Single-step focus, zero guilt:** Display the single next doable action first. Missing a day pauses a step cleanly; zero streak-shaming badges, zero countdown timers, zero dark-pattern urgency copy.
- **Visual System (Option C: Guided Single-Card Ledger):** Harbor Navy Dark (`#12243F` canvas, `#1B365D` card, `#FAF8F5` reading ink `>= 14:1` AAA, `#D9822B` accent strictly on `#12243F` `5.32:1` AA, `#A0510A` light-mode accent). Crisp `1px` architectural hairlines (`box-shadow: none`, `0-4px` radii), self-hosted WOFF2 (`Newsreader` display serif, `Atkinson Hyperlegible Next` sans, `JetBrains Mono` indices and status tags).
- **Accessibility & bilingual parity:** WCAG 2.1 AA/AAA, `>= 48px` tap targets, `320px` mobile reflow, `100%` EN/ES parity (`usted` default, `0.90x` to `0.95x` voice pace), `@media print` single-page handout styling, and zero criminal-justice stigma imagery (no gavels, bars, or handcuffs).
- **Shared-device browser hygiene:** Zero `localStorage`, zero `sessionStorage`, zero tracking cookies. `/notes#token=` and `/notes#c=` fragments scrub immediately via `history.replaceState(null, "", location.pathname + location.search)`. If `#157` functional auth cookie is active, disclose it accurately on `/privacy` (`HttpOnly; Secure; SameSite=Strict; Path=/api/notes`, 15-min TTL) instead of claiming `"zero cookies"`. Keep `/sms`, `/steps`, `/notes`, and `/help` 100% free of tracking cookies (Cloudflare Web Analytics `$0` if analytics are added, never default GA4).

### 5.3 SMS Companion Integration (Aligned with `sms-product-brief-v1.1.md`)
- **Link-only checklists:** Outbound SMS bodies stay `<= 160` GSM-7 chars with neutral lock-screen-safe previews (`BeaconStep notes: ...`), opening `/notes#c=<16-char>`. Zero caller names, charges, case numbers, probation terms, medical words, or Zone 3/4 content in SMS.
- **Zero persistent LLM over SMS:** Inbound SMS remains strictly deterministic and zero-LLM.
- **7 FCC opt-out keywords (amended `47 CFR 64.1200(a)(10)`):** `STOP`, `QUIT`, `END`, `REVOKE`, `OPT OUT`, `CANCEL`, `UNSUBSCRIBE` (plus Spanish `ALTO`, `BAJA`, `PARAR`, `CANCELAR`, `DETENER`) revoke SMS consent and purge `#c=`/`#a=` auth codes. Twilio Advanced Opt-Out handles `START`/`UNSTOP` at the carrier layer (app-level gap in `src/voice/sms-keywords.ts` tracked for `#174` live QA).
- **Current A2P 10DLC truth:** Brand Approved; Starter Campaign Approved (`#60`, Dec 30, 2026, 1:46 PM PT). Issue `#60` stays open solely until the sender number is attached to the Messaging Service and `#174` live cutover completes; `/sms` route (`#221`) is closed via PR `#222`.

---

## 6. Schema, Cascading Deletion & Standardized Governance

### 6.1 Cloudflare D1 Schema, Ruling `S5-1` & Auth Posture
- **Existing D1 tables (`DB`):** `milestones` (`0001_milestones.sql`), `idempotency_keys` (`0001_milestones.sql`), `delete_tokens` (`0001_milestones.sql`, single-use `200 -> 410`), `quota_counters` (`0002_quota_counters.sql`), `note_codes` (`0003_short_note_codes.sql`), `county_resources` (`0004_county_resources.sql`, 5 verified `sonoma_ca` rows eligible for `#156` SMS), and SMS nudge telemetry (`0007_sms_nudge_telemetry.sql`). **Zero KV namespaces** (Ruling `S4-7`).
- **Planned Auth / Consent table (`migrations/0006_auth_credentials.sql`):** Non-PII SMS consent provenance (`sms_opt_in`, `sms_opt_in_at`, `sms_consent_channel`, `sms_consent_version`, `sms_opt_out_at`, `sms_suppressed`, optional `last_otp_message_sid` ref) keyed to `anon_id`. Option A only; Option B deferred; `AUTH_ENABLED = "false"` until blockers clear.
- **Ruling `S5-1` (3-Layer Separation):** (1) Worker TS & env vars own runtime flags/routing (`SMS_ENABLED`, `STATIC_IVR_ONLY`, `ZONE_3_ENABLED`, `ZONE_4_ENABLED`); (2) D1 owns county resources; (3) `.md` prompt/skill files own timeless instructions only (zero `[BRACKET_VARS]`, zero runtime flag names).
- **Payload log scrubbing (all 3 hops):** Twilio (zero call recording, minimal SMS logging), Cloudflare Workers (`[observability] enabled = false`, zero Logpush; `cid`/`stage`/`status`/`ms` only), GCP Cloud Run Presidio (`cid`, status, latency only).
- **Truthful privacy claim:** Never claim "We never save your phone number or PIN." State truthfully that raw phone numbers and plaintext PINs are not stored in D1, disclosing transient Twilio/Cloudflare processing and HMAC-SHA256 pseudonymization (`anon_id`).

### 6.2 Cascading `DELETE subject_id` (Honoring Zone 4 Legal Holds Only)

BeaconStep exposes one deterministic deletion command: `DELETE subject_id`.

- **Zone 2:** Immediately deletes all coarse navigation state, active short codes (`#c=` / `#a=`), session references, and pending nudges for `subject_id`.
- **Zone 3 (when enabled in Stage 2):** Deletes all tenant-scoped encrypted records and invalidates active consent grants (retaining only legally mandated, content-free compliance/audit tombstone IDs if required by applicable law/counsel).
- **Zone 4 (when enabled in Stage 3):** Executes deletion **only if no active counsel-placed legal hold exists** on that `subject_id` / tenant record. If an active legal hold applies, **Zone 4 deletion is paused**, Zones 2 and 3 still clear immediately, and the system records a hold-respected status in `audit_events` without exposing case content.
- **Zone 0:** Retains only minimal non-content revocation/deletion tombstone metadata required to honor suppression lists (such as SMS opt-out under amended `47 CFR 64.1200(a)(10)`) and audit integrity.

---

## 7. Standardized Presets, Entity Separation & RevOps Controls (`cro-revenue`)

### 7.1 Standardized Vault Presets (Ban on Bespoke Per-Tenant Rules)
- **Standardized vault presets only:** Ship a fixed menu: `preset: standard_90d_nav`, `preset: hipaa_part2_standard`, `preset: counsel_hold_standard`. Regulated vaults use standardized, pre-audited presets rather than bespoke per-tenant retention engineering.
- **One reusable Procurement Trust Binder:** Pre-package MSA + Order Form template (separating ongoing service terms from one-time compliance onboarding), standard BAA/DPA template (vendor-eligible SKUs), Subprocessor Matrix (ZDR vs. non-ZDR and BAA status), Non-ZDR vs. ZDR Architecture Sheet, and Security/Audit/Incident Response One-Pager.

### 7.2 Entity & Billing Separation (Public-Safe Boundary)

Regulated commercial Zone 3 and Zone 4 deployments must **never** be commingled with a 501(c)(3) nonprofit or Model A fiscally sponsored civic line. Civic pilot funds support public non-advisory navigation (Zones 0, 1, and 2), while any future regulated commercial contracts operate under a separate legal entity, separate billing/vendor accounts, and counsel-reviewed licensing terms.

**Hard Activation Rules:**
- **No activation on LOIs or promises:** Never flip `ZONE_3_ENABLED` or `ZONE_4_ENABLED` on an LOI, verbal commitment, pilot handshake, or pending grant.
- **Contract + upfront compliance readiness:** Activation requires a signed annual contract under a separate commercial entity covering required vendor compliance tiers, legal review, and security setup upfront.
- **Named compliance owners before activation:** Document who staffs ongoing Privacy/Security Officer duties, annual HIPAA SRA refreshes, subprocessor BAA audits, breach tabletop drills, annual workforce training, and Zone 4 legal-hold operations.
- **Stage 1 procurement focus:** Keep Stage 1 strictly out of **6 to 18 month formal county/defender RFP cycles**; focus on fast discretionary or micro-purchase pilots first.

---

## 8. Dual-Track Messaging & Claim Hygiene (`jackie`)

### 8.1 "Say This / Never Say This" Claim Hygiene for Notes & Checklists

| Topic | Say This (Verified & Defensible) | Never Say This (Legal / Trust / RevOps Exposure) |
| :--- | :--- | :--- |
| **Privilege / Stage 1 Notes** | "Stage 1 notes hold only abstract civic checklist steps and are not attorney-client privileged. Zone 4 is designed for counsel-directed use under a legal office's control once contracted." | "Your BeaconStep notes are privileged." / "Talking to Belen is protected like talking to your lawyer." |
| **HIPAA / Zone 3 Status** | "HIPAA-ready and counsel-controlled vault boundaries are designed into the architecture; regulated vaults are currently disabled." | "BeaconStep is HIPAA-compliant." / "Belen protects your medical notes under HIPAA." |
| **Clinic / Pharmacy Links** | "Notes tracks abstract steps like scheduling care and sends clinic contact info directly to your own phone." | "Belen remembers your doctor, pharmacy, and clinic visits for you." |
| **Zero Data Retention (ZDR)** | "Stage 1 pilot uses automated fail-closed PII redaction before free-tier AI processing. Enterprise ZDR activates once funded by a signed contract." | "We run enterprise zero data retention today." / "Your words are never processed by third-party AI." |
| **Cookies / Web Auth** | "Notes uses zero tracking cookies and zero localStorage. If PIN/link web auth is enabled, it uses one short-lived functional `HttpOnly` cookie scoped to `/api/notes/*`." | Claiming `"zero cookies"` once `#157` functional auth cookie is enabled. |
| **Legal Advice / UPL** | "Belen shares public civic steps and helps you prepare questions for a real lawyer. Belen is not a lawyer and cannot give legal advice." | "Belen helps you fight your charge." / "Belen tells you what to plead or file." |
| **Entity / Nonprofit Separation** | "BeaconStep is seeking a Model A 501(c)(3) fiscal sponsor for the Sonoma County pilot (Zones 0-2); regulated commercial vaults operate under separate entity contracts and billing." | "BeaconStep is a 501(c)(3) nonprofit" (pre-agreement) or "Donations fund our commercial HIPAA and Public Defender software." |
| **Standardized Vault Presets** | "Regulated note vaults deploy with standardized, pre-audited retention and consent presets documented in our Procurement Trust Binder." | "We will build custom bespoke HIPAA or legal note-retention rules for standard deployments." |

### 8.2 Dual-Track GTM & Institutional Tone
- **Track A (Institutional Buyers, CalAIM ECM, Public Defenders, Legal Aid, Fiscal Sponsors):** Awareness -> Consideration (architecture, claim-hygiene brief, Procurement Trust Binder) -> Evaluation (15-min risk briefing) -> Commitment (discretionary pilot MOU in Stage 1; signed annual contract + compliance onboarding + BAA/processor contract in Stages 2/3) -> Expansion & Stewardship. Track reply rate, qualified discovery, cycle time, and partner retention. Zero end-user PII in partner CRM trackers.
- **Track B (Low-Trust End Users):** Zero-account discovery -> Upfront plainspoken disclosures -> Affirmative opt-in -> Concrete value moment (one doable step) -> Safe exit / warm handoff (`0`) / instant delete (`200 -> 410`). Optimize for **faster, calmer resolution**, not time-on-site or re-engagement spikes.

---

## 9. Phased Roadmap & Go/No-Go Gates (Stage 1 -> Stage 2 -> Stage 3)

### 9.1 Stage Summaries (Aligned with Sprint Phases 1 to 4)

- **Stage 1 (`$0` Pilot, Zones 0, 1, and 2 Only; Phases 1-2 / Sprints 5-9):** Anonymous voice-created checklists in D1 `milestones`; calm `/notes` and `/steps` web views; no-SMS spoken short-code retrieval; User-Held Contact Pattern (`.vcf` / neutral opt-in SMS post-`#60`/`#174`); deterministic `"delete my data"` / `DELETE` wipe; Press `0` handoff; single-nudge cap (`#159`). Stay out of 6-18 mo formal RFPs. Keep `ZONE_3_ENABLED = false` and `ZONE_4_ENABLED = false`.
- **Stage 2 (First Anchor Partner Funds Zone 3; HIPAA / 42 CFR Part 2):** Triggered only when a contracted CalAIM ECM provider or county behavioral health partner executes a **signed annual contract + separate compliance onboarding**. Separate encrypted DB, per-tenant KMS keys, BAA vendor chain, standardized `preset: hipaa_part2_standard`, Part 2 re-disclosure flag, named Privacy/Security Officers.
- **Stage 3 (Counsel-Directed Zone 4; Public Defender / Legal Aid):** Triggered only when a Public Defender office or legal aid organization executes a **signed annual processor contract + separate compliance onboarding** under counsel's explicit direction. Counsel-owned isolated tenant, standardized `preset: counsel_hold_standard`, legal-hold pause on `DELETE`, hard ban on Z1-Z3 + Z4 prompt joins.

### 9.2 Stage 1 / Stage 2 / Stage 3 Go/No-Go Gate Table

| Gate Transition | Legal Approval | Technical Approval | Vendor / Security Approval | Commercial / RevOps / Entity Gate | PR / Messaging Approval |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Stage 1 Live** (`Zones 0, 1, 2`) | Entity shield (`#65`) + written CA counsel sign-off (`#210`) on EN/ES disclosures & tester agreement | Fail-closed Presidio seam verified; `ZONE_3_ENABLED=false` & `ZONE_4_ENABLED=false`; `200 -> 410` delete verified; User-Held Contact Pattern enforced | Twilio Brand Approved + Starter Campaign Approved (`#60`, Dec 30, 2026, 1:46 PM PT); sender attached to Messaging Service & `#174` cutover complete for SMS path; `help@beaconstep.org` live (`#187`); Sonoma schedules verified (`#176`) | Strictly `$0` infra (scoped `S6-EXC-01` exception only); **no 6-18 mo formal RFPs**; fast pilot tracking completion & return usage; philanthropic/pilot ledger separated | Public `/privacy`, `/sms`, `/terms` live HTTP `200`; functional-cookie disclosure accurate if `#157` enabled; zero HIPAA/privilege/ZDR/nonprofit-subsidy claims |
| **Stage 2: Unlock Zone 3** (`HIPAA / Part 2`) | Signed entity/partner BAA (per legal-entity rule); Privacy & Security Officers named; SRA + Breach Plan approved | Separate encrypted DB + per-tenant KMS keys; router blocks non-BAA/non-ZDR `phi` traffic; Part 2 re-disclosure flag tested; cascading `DELETE` verified | Paid enterprise SKUs funded; signed BAAs + subprocessor flow-downs on file; cyber/E&O bound | **Signed annual contract + separate compliance onboarding** covering 100% upfront setup; ongoing Compliance OpEx owner funded; **separate commercial entity & billing ledger** (arm's-length license); standard presets + Trust Binder | Updated `/privacy` & partner trust packet approved; exact vendor-scoped HIPAA claims verified; zero bespoke custom-rule promises for standard deployments |
| **Stage 3: Unlock Zone 4** (`Counsel Vault`) | Signed counsel-directed processor agreement + outside counsel privilege/*Kovel* / *Heppner* review completed | Counsel-owned encrypted tenant live; legal-hold pause on `DELETE` tested; hard block preventing Z1-Z3 + Z4 prompt joins verified | Enterprise ZDR contracts active; model-training opt-out verified in writing; cyber/E&O & audit logging verified | **Signed annual contract + separate compliance onboarding**; legal-hold OpEx owner staffed/funded; **zero commingling with 501(c)(3)/Model A ledger**; arm's-length license cleared; standardized Trust Binder presets only | Public Defender pitch strictly uses "counsel-directed, ZDR, minimal state"; zero blanket "AI privilege" claims; clear commercial vs. civic entity disclosure |

---

## 10. Open Questions for Counsel, Tax & Partner Discovery

### For Licensed California Legal, Privacy & Tax Counsel
- [ ] Confirm whether Zone 2's coarse enum tags (`has_id`, `needs`, `checklist_step`, `callback_pref`, `language`) combined with the **User-Held Contact Pattern** stay cleanly outside CMIA, FTC HBNR, and 42 CFR Part 2 obligations in California.
- [ ] Confirm exact statutory wording and consent-capture format required for Stage 2 **42 CFR Part 2** re-disclosure flags when a behavioral health partner also provides SUD referrals.
- [ ] Define required legal-tombstone retention (if any) when a user invokes `DELETE subject_id` while preserving SMS opt-out suppression under amended `47 CFR 64.1200(a)(10)`.
- [ ] Review Stage 3 processor agreements for **Public Defender** deployments against *United States v. Heppner* (S.D.N.Y. Feb. 2026) and California attorney-client / work-product / *Kovel* standards.
- [ ] Confirm final entity-shield structure (`#65` Model A fiscal sponsorship vs. separate commercial entity), **arm's-length IP licensing** terms between civic and commercial lines, and nonprofit/commercial entity-separation guardrails before enabling any Zone 3 or Zone 4 contract.

### For Institutional Partner Discovery & RevOps Calibration
- [ ] **CalAIM ECM / Behavioral Health Partners:** Which intake barrier or missed-appointment handoff creates the highest cost today, and does your discretionary/pilot budget support a fast Stage 1 test before a funded Zone 3 annual contract?
- [ ] **Compliance OpEx Staffing:** Who owns ongoing Privacy/Security Officer duties, annual SRA refreshes, breach drills, and legal-hold operations post-activation?
- [ ] **Public Defenders / Legal Aid:** Can your office accept **standardized vault presets** from the Procurement Trust Binder rather than custom bespoke per-office rules?

---

## 11. Engineering Acceptance Guardrails (Summary)

Before shipping any Checklists & Notes change across Stages 1 to 3 (Sprints 5 to 10+), engineering must verify:

- [ ] Every Notes operation passes through the single policy-tagged adapter router (`public | nav | phi | privileged`); `ZONE_3_ENABLED = false` and `ZONE_4_ENABLED = false` fail closed in Stage 1.
- [ ] Hard ban enforced in code preventing any join, merge, or retrieval of Zone 4 notes with Zones 1 to 3 in a single LLM prompt, embedding index, or context window.
- [ ] User-Held Contact Pattern verified: zero clinic, doctor, or pharmacy IDs/links joined to `subject_id` in Zone 2 D1.
- [ ] Cascading `DELETE subject_id` wipes Zone 2 immediately (`200 -> 410`), clears Zone 3 when enabled, pauses Zone 4 **only** when an active counsel legal hold exists (while still clearing Zones 2/3), and preserves minimal Zone 0 suppression tombstones.
- [ ] Standardized presets only; zero bespoke per-tenant retention rule engineering for standard deployments.
- [ ] `/notes` scrubs `#token=` / `#c=` immediately via `history.replaceState`, sets `Cache-Control: no-store`, writes zero `localStorage`/`sessionStorage`, passes WCAG 2.1 AA/AAA, and reflows cleanly at `320px` in EN and ES.
- [ ] Payload log scrubbing verified across Twilio, Cloudflare Workers (`[observability] enabled = false`), and GCP Cloud Run Presidio (`cid`, status, latency only).
- [ ] Truthful privacy, cookie, privilege, and entity-separation wording verified on all caller-facing and partner-facing surfaces; zero overbroad `"We never save your phone number or PIN."`, `"zero cookies"` (post-`#157`), or `"AI privilege"` claims.
- [ ] All public docs, code, and GitHub Issues pass `node scripts/check-no-dashes.mjs` (zero em/en-dashes) and `scripts/check-public-hygiene.sh --tracked` (zero secrets, private phone numbers, PINs, or internal Drive IDs).

---

*End of brief. Prepared under `jackie` aligned with `belen-gated-data-architecture-brief-v1.1.md`. Strictly UTF-8, ASCII clean, LF line endings, zero em/en-dashes, zero smart quotes, zero Drive IDs or URLs.*
