# ADR-005: Gated Four-Zone Data Architecture & Policy-Tagged Adapter Router

- **Status:** Proposed (Engineering Review Pending)
- **Date:** 2026-12-30
- **Supersedes / Extends:** Extends `ADR-002` (Three-Layer Prompt Separation) and `ADR-003` (Unified Voice + Web Auth); distinct from `ADR-004` (Blinded Civic Proof Graph)
- **Related Issues / PRs:** `#60`, `#174`, PR `#257` (`docs/product/sms-product-brief.md` v1.1 sync)

> **Disclaimer:** This ADR defines engineering architecture boundaries, runtime policy enforcement, and deletion semantics only. It is not legal advice, not a HIPAA certification, and not an authorization to enable regulated data zones. Written sign-off from licensed counsel and completion of security/vendor gates are required before flipping any Zone 3 or Zone 4 feature flag.

---

## 1. Context

BeaconStep / Belen is evolving from a one-off bilingual (EN/ES) referral hotline into a persistent reentry and life-stabilization platform spanning five pillars: housing, food, jobs, mental health (warm navigation plus immediate `988`/`911` crisis escalation), and case management.

Two future partner classes impose strict statutory data-handling boundaries that are incompatible with Stage 1 free-tier infrastructure:

1. **Health & SUD navigation partners (HIPAA / 42 CFR Part 2 / California CMIA):** Require paid enterprise BAA-eligible vendor chains, separate encrypted storage with per-tenant KMS keys, and explicit Part 2 re-disclosure controls.
2. **Public Defenders & legal aid offices (counsel-directed work product):** Require counsel-owned isolated tenants, attorney-controlled legal holds, and strict separation from non-privileged navigation prompts.

Waiting until a partner contract executes to introduce trust boundaries would require a disruptive rewrite. At the same time, storing sensitive payloads or linking users to specific clinics/pharmacies in Stage 1 creates unnecessary statutory exposure. This ADR establishes the modular boundaries and fail-closed stubs now while keeping regulated vaults dark.

---

## 2. Decision

Adopt a **4-Zone + Zone 0 Control Spine** architecture enforced at runtime by a **single policy-tagged adapter router** (`public | nav | phi | privileged`). Zones 0, 1, and 2 operate in Stage 1. Zones 3 and 4 remain **dark, fail-closed stubs** (`ZONE_3_ENABLED = false`, `ZONE_4_ENABLED = false`) until formal activation gates pass.

### 2.1 ASCII Data-Flow & Trust-Boundary Diagram

```text
+-----------------------------------------------------------------------------+
| CALLER / USER DEVICE (Phone PSTN Audio, DTMF, SMS, /notes Web Shell)        |
| * Holds user-owned vCards (.vcf), clinic/pharmacy contacts, local view      |
+------------------------------------+----------------------------------------+
                                     |
                                     v
+-----------------------------------------------------------------------------+
| EDGE CONSENT & DISCLOSURE GATE (Cloudflare Worker, Live / Pilot)            |
| * AI identity, Cal. Penal Code 632/632.7 notice, UPL boundary               |
| * Affirmative opt-in, penalty-free exit, 7 FCC SMS opt-out keywords         |
| * Immediate 988 / 911 acute crisis bypass                                   |
+------------------------------------+----------------------------------------+
                                     |
                                     v
+-----------------------------------------------------------------------------+
| POLICY-TAGGED ADAPTER ROUTER [tag: public | nav | phi | privileged]         |
| * Single interface wrapping Stt, Llm, Tts, Store, and Telephony adapters    |
| * Fail-closed: blocks phi/privileged from non-ZDR, non-BAA, or SMS routes   |
| * Presidio + spaCy redaction seam (Cloud Run, 400 ms fail-closed timeout)   |
+----+---------------+------------------+-------------------+-----------------+
     |               |                  |                   |
     v               v                  v                   v
+----------+   +-----------+   +-----------------+   +------------------------+
| ZONE 0   |   | ZONE 1    |   | ZONE 2          |   | ZONES 3 & 4 (DARK)     |
| Control  |   | Public    |   | Operational     |   | Fail-Closed Stubs      |
| Spine    |   | Civic     |   | Navigation      |   |                        |
| (LIVE)   |   | Resources |   | State           |   | [ZONE 3: DISABLED]     |
|          |   | (LIVE)    |   | (LIVE / PILOT)  |   | HIPAA / 42 CFR Part 2  |
| tenant_id|   |           |   |                 |   | Vault (per-tenant key, |
| subject_ |   | Verified  |   | Coarse enums:   |   | BAA vendors only,      |
| id (rand)|   | county    |   | has_id, needs,  |   | Part 2 re-disclosure)  |
| consent_ |   | directory |   | checklist_step, |   |                        |
| grants   |   |           |   | callback_pref,  |   | [ZONE 4: DISABLED]     |
| audit_   |   | voice_    |   | language        |   | Counsel-Controlled     |
| events   |   | metrics_  |   |                 |   | Legal Vault (counsel   |
| (zero    |   | daily     |   | ZERO legal      |   | owns keys/holds; NEVER |
| payload) |   | (0 PII)   |   | narratives      |   | joined with Z1-Z3 in   |
|          |   |           |   | ZERO diagnoses  |   | one LLM prompt)        |
|          |   |           |   | ZERO provider-  |   |                        |
|          |   |           |   | to-user links   |   |                        |
+----------+   +-----------+   +-----------------+   +------------------------+
```

### 2.2 Zone Definitions & Stage 1 Status

| Zone | Stage 1 Status | Permitted Data | Prohibited Data |
| :--- | :--- | :--- | :--- |
| **Zone 0: Control Spine** | Live / Pilot | `tenant_id`, random opaque `subject_id` (mapped behind Worker secret boundary from HMAC-SHA256 `anon_id`), append-only `consent_grants`, zero-payload `audit_events` (`event_id`, `timestamp_utc`, `actor`, `zone`, `record_id`, `action`, `status_code`). | Raw phone numbers, names, emails, request bodies, transcripts, audio, PINs, OTPs. |
| **Zone 1: Public Civic Resources** | Live | Verified county directories (`0004_county_resources.sql`, `verification_status = 'verified'` for SMS dispatch), zero-PII daily aggregates (`voice_metrics_daily`). | Any user-level identifier, free text, IP addresses, unverified schedules (`verify_before_live`, `conflicting_sources`). |
| **Zone 2: Operational Navigation State** | Live / Pilot | Coarse enum tags tied to `subject_id`: `has_id`, `needs`, `checklist_step`, `callback_pref`, `language`. | Legal narratives, arrest/court facts, diagnoses, medications, SUD disclosures, **provider-to-user links**. |
| **Zone 3: HIPAA / 42 CFR Part 2 Vault** | **Dark (Stub)** | Dedicated encrypted store (separate DB, per-tenant KMS keys), BAA-only vendor chain, explicit `part2_redisclosure_flag` (post-activation only). | Any PHI in SMS bodies, URLs, query parameters, lock-screen previews, logs, or non-BAA vendors. |
| **Zone 4: Counsel-Controlled Legal Vault** | **Dark (Stub)** | Counsel-owned encrypted tenant, counsel-controlled retention, legal holds, export, and destruction (post-activation only). | Any join, merge, or retrieval with Zones 1, 2, or 3 inside a single LLM prompt, embedding index, or context window. |

### 2.3 Single Policy-Tagged Adapter Router

All external and persistence calls pass through one router wrapping five adapter ports:

- `SttAdapter` (speech-to-text)
- `LlmAdapter` (language model inference)
- `TtsAdapter` (text-to-speech)
- `StoreAdapter` (Zone 0 to 4 persistence)
- `TelephonyAdapter` (PSTN/SIP/SMS transport)

Each call carries an immutable policy tag: `public | nav | phi | privileged`.

```text
Runtime Enforcement Policy (Fail-Closed):
  public     -> Allowed on Zone 1 public endpoints & approved Stage 1 free tiers.
  nav        -> Requires Presidio + spaCy redaction seam before any non-ZDR LLM.
  phi        -> HARD BLOCK on Store/Llm/Stt/Tts unless provider.hasSignedBaa
                && provider.isZdr && ZONE_3_ENABLED === true
                && active consent_grants verified.
                HARD BLOCK on standard SMS transport in all stages.
  privileged -> HARD BLOCK on Store/Llm/Stt/Tts unless provider.isZdr
                && tenant.counselOwned === true && ZONE_4_ENABLED === true
                && crossZoneJoin === false.
                HARD BLOCK on standard SMS transport in all stages.
```

Enforcement lives inside the router code (not prompt text). Policy violations throw non-retryable errors and emit zero-payload `audit_events` denial records.

### 2.4 User-Held Contact Pattern (Zone 2)

Non-diagnostic links between a person (`subject_id`) and a specific clinic, doctor, or pharmacy can still trigger California CMIA (Cal. Civ. Code section 56 et seq.), FTC Health Breach Notification Rule / Section 5, and 42 CFR Part 2 obligations.

- **Server side (Zone 2):** Store only the abstract procedural step (for example, `step: schedule_primary_care`). Never join a clinic ID, doctor name, pharmacy address, or provider phone number to `subject_id`.
- **Device side (User-Held):** Ship selected Zone 1 public provider contact details straight to the user's own device as a downloadable vCard (`.vcf`), a local client-side view, or a neutral opt-in SMS (once `#60` sender attachment and `#174` cutover complete).

### 2.5 Hard Single-Prompt Isolation Ban (Zone 4)

Zone 4 records must **never** be joined, merged, or retrieved alongside Zones 1, 2, or 3 inside a single LLM prompt, embedding index, or context window. Zone 4 inference runs solely on an isolated `privileged` route with `crossZoneJoin === false` and zero cross-zone tool calls.

### 2.6 Cascading `DELETE subject_id` (Legal-Hold Aware)

Expose one deterministic deletion command: `DELETE subject_id` (reachable via voice `"delete my data"` / `"borrar mis datos"`, SMS `DELETE` / `BORRAR`, and `/notes` single-use `200 -> 410` delete):

- **Zone 2:** Immediately deletes all coarse navigation state, active `#c=`/`#a=` codes (`purgeWebAuthCodes`), session references, and pending SMS nudges (`cancelNudge`).
- **Zone 3 (when enabled):** Deletes tenant-scoped encrypted records and revokes active consent grants (retaining only legally mandated, content-free tombstone metadata if required by applicable law/counsel).
- **Zone 4 (when enabled):** Executes deletion **only when no active counsel-placed legal hold exists** on that `subject_id` / tenant record. If an active legal hold applies, **Zone 4 deletion is paused**, Zones 2 and 3 still clear immediately, and a hold-respected status is written to `audit_events` with zero case payload.
- **Zone 0:** Retains only minimal non-content revocation/suppression tombstone metadata needed to honor SMS opt-out under amended `47 CFR 64.1200(a)(10)` and audit integrity.

---

## 3. Non-Goals & Out of Scope

This public engineering ADR intentionally excludes:

- Pricing models, contract structures, compliance onboarding fee formulas, and gross-margin targets.
- Corporate entity formation memos, fiscal-sponsorship negotiations, tax/UBIT opinions, and arm's-length IP licensing agreements.
- Go-to-market playbooks, outbound sales sequences, and partner CRM workflows.
- Implementing live Zone 3 or Zone 4 vendor integrations in Stage 1 (both remain disabled fail-closed stubs).
- Adding free-form LLM chat over SMS (prohibited per `docs/product/sms-product-brief.md`).

---

## 4. Consequences

### Positive
- Enforces hard privacy and compliance boundaries in executable adapter code rather than fragile prompt instructions.
- Eliminates provider-to-user health linkage in Zone 2 while keeping real-world continuity via the User-Held Contact Pattern.
- Keeps Stage 1 infrastructure at `$0` free-tier (plus scoped A2P 10DLC vetting under Ruling `S6-EXC-01`) with zero premature HIPAA/vault overhead.
- Prevents cross-zone prompt contamination if Zone 4 is activated in the future.
- Preserves deterministic, auditable deletion behavior across active zones while respecting counsel legal holds in Zone 4.

### Trade-offs & Risks
- Adds a small typed routing layer and stub interfaces to maintain during Stage 1.
- Disallows server-side "remember my clinic/pharmacy" features in Zone 2; users must save vCards or neutral SMS messages on their own devices.
- Requires offline contract tests to prove fail-closed denials for `phi`, `privileged`, `crossZoneJoin === true`, and SMS egress tags before any future zone flag can flip.

---

## 5. Activation Gates (Summary)

| Flag | Default | Required Gate Before Flipping `true` |
| :--- | :---: | :--- |
| `ZONE_3_ENABLED` | `false` | Signed partner + vendor BAAs on paid enterprise SKUs, separate encrypted DB with per-tenant KMS keys, Part 2 re-disclosure flag tested, named Privacy/Security Officers, SRA and Breach Plan approved, cascading `DELETE` verified. |
| `ZONE_4_ENABLED` | `false` | Signed counsel-directed processor agreement, outside counsel privilege/*Kovel* review, counsel-owned encrypted tenant live, legal-hold pause on `DELETE` tested, hard `crossZoneJoin === false` verification passed, enterprise ZDR verified in writing. |

---

## 6. Open Engineering Review Questions

1. Where should the canonical `PolicyTag` enum (`public | nav | phi | privileged`) and `AdapterRouter` live in `src/` so Worker routes, voice handlers, and SMS dispatch share a single enforcement seam?
2. Should `ZONE_3_ENABLED` and `ZONE_4_ENABLED` be validated by a deploy-time guard script (parallel to `scripts/check-sms-deploy-guard.mjs`) that fails closed if enabled without required secret bindings?
3. What minimal schema contract should `consent_grants` and `audit_events` use in a future D1 migration without conflicting with `0006_auth_credentials.sql` or `ADR-003`?
4. How should offline CI tests deterministically assert zero provider-to-user linkage in Zone 2 writes and hard `crossZoneJoin === false` enforcement on Zone 4 stubs?
5. What tombstone structure in Zone 0 cleanly separates `DELETE subject_id` erasure from SMS opt-out suppression (`47 CFR 64.1200(a)(10)`)?
