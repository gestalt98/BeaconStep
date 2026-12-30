# Blinded Civic Proof Graph: Multi-Source Identity & Authentication Plan (`ADR-004` + `auth-product-brief.md` Draft for Jackie & Shark Review)

- **Status:** Draft for Stakeholder Review (`Jackie` Constituent/Brand + `Shark` Legal/Privacy)
- **Target Window:** Sprint 9+ (Strictly Post-Sprint 8 Live SMS Launch)
- **Budget Lock:** `$0` (Cloudflare Workers Free + D1 Free; zero paid auth SaaS)
- **Compliance Notice:** Engineering guardrails only, not legal advice (`Requires Counsel Review` under `#210` and `#65` before public activation)

---

## Executive Summary & Founder Rulings (2026-12-29)

This plan defines BeaconStep's consumer-facing, **zero-username, zero-password, zero-government-ID** authentication and account-recovery architecture across **Belen voice calls** and **`/notes` web sessions**, built as an expand-only evolution of Sprint 7's `ADR-003`.

### Locked Founder Decisions
1. **True 2FA Consumer Standard:** Routine authenticated access uses **True 2FA** (phone possession via `10`-minute single-use OTP-embedded SMS link `#a=` + knowledge of a **user-created 6-digit PIN**), permeating both Belen voice calls (DTMF keypad) and mobile web (`/notes`, `15`-minute `HttpOnly; Secure; SameSite=Strict` cookie, zero `localStorage`/`sessionStorage`, `Cache-Control: no-store`).
2. **Closed-Choice Non-PII Personal Anchor:** Replaces free-text PII security questions with a 1-time static `1`-`6` menu set once at enrollment and used **only** for PIN reset, landline (`21614`) fallback, or SIM-loss recovery (never slowing down routine calls).
3. **Blinded Social OAuth Proofs (Google / Facebook / Instagram) Over Provider/Buddy Recovery:** Community partner vouching, pocket slips, and recovery buddies are **deferred** so third-party providers and personal contacts do not hold recovery authority yet. Instead, BeaconStep evaluates **optional, blinded OAuth/OIDC proofs via Google, Facebook, and Instagram** storing **only** a keyed one-way hash of the opaque provider subject ID (zero name, zero email, zero friends, zero posting).
4. **Mandatory 2-of-N Quorum for Lost-SIM Migration (`T3`):** **No single proof** (not even a verified Google, Facebook, or Instagram OAuth login alone) may migrate an existing `anon_id` to a new phone number without a second constituent-held proof (such as their `1`-`6` Personal Anchor or existing 6-digit PIN).
5. **Sprint Sequencing:** **Sprint 8 remains 100% focused on Launching Live SMS** (`#60` -> `#174`). This proposal is committed as a GitHub-canonical draft for Jackie and Shark review and Sprint 9+ assessment.

---

## 1. Plain-Language Business Overview (For Jackie, Shark & Counsel)

### The Core Idea: "Private Keybase Using Everyday Proofs Constituents Already Own"

Traditional accounts fail unhoused and justice-impacted constituents because usernames and passwords get forgotten, emails get locked out, and government IDs are a barrier. At the same time, trusting a **phone number alone** fails because Lifeline and prepaid carriers frequently disconnect and recycle numbers within 30 to 60 days, and household phones are often shared.

BeaconStep solves both problems with a **Blinded Civic Proof Graph**:
- Every constituent gets a permanent, anonymous root ID (`anon_id`) in Cloudflare D1 holding **only** non-PII milestone checkmarks.
- Their current phone number (`phone_hmac`) is treated as a **revocable proof** attached to that root ID, not the permanent identity itself.
- Optional **Blinded Social OAuth Proofs** (Google, Facebook, or Instagram) act as an independent online proof of continuity when a constituent loses a phone or switches Lifeline SIMs, **without** BeaconStep ever saving their name, email, photo, or social profile.

### Active Proof Portfolio (Stage 2 Target)

| Proof Factor | Channel | Plain-Language Role | What BeaconStep Stores in D1 (Zero PII) |
| :--- | :---: | :--- | :--- |
| **1. Phone Possession (`phone_hmac` + `STIR/SHAKEN`)** | Voice & SMS | Identifies the handset/line; Twilio `StirVerstat` (`A`/`B`/`C`) provides `$0` passive spoofing risk scoring. | One-way `HMAC-SHA256(ANON_ID_HMAC_KEY, E.164)` in `identity_phone_bindings` (revocable on SIM swap). |
| **2. User-Created 6-Digit PIN** | Voice DTMF & Web | Universal knowledge factor on every touch-tone phone and mobile browser; shared `5`/`10` progressive lockout. | Salted `hmac_sha256_v1$salt$digest` in `caller_auth_credentials`. |
| **3. OTP-Embedded Single-Use SMS Link (`#a=`)** | SMS -> Web (and Voice -> Web Bridge) | `10`-minute single-use link in a neutral `<= 160`-char GSM-7 text proving live phone possession (`Reply STOP to opt out`). | SHA-256 `challenge_hash` with atomic `changes === 1` consumption. |
| **4. Closed-Choice Personal Anchor (`1`-`6`)** | Voice DTMF & Web | One-time enrollment choice (1 of 6 neutral categories x 6 numbered answers: place, season, fruit, color, time of day, sound). Used **only** for recovery or landline fallback. | Salted `HMAC-SHA256(RECOVERY_HMAC_KEY, anon_id:prompt:choice)`. Zero PII, 100% EN/ES parity. |
| **5. Blinded Social OAuth Proof (Google / Facebook / Instagram)** | Web (Optional Recovery Anchor) | Constituent optionally links an existing Google, Facebook, or Instagram login as an independent proof of identity for lost-phone recovery. | **Only** `HMAC-SHA256(RECOVERY_HMAC_KEY, "oidc:" + provider + ":" + opaque_sub)`. Zero name, zero email, zero tokens retained. |

### Deferred or Rejected Proof Schemes (Documented for Alignment)

- **Deferred (Future Stage 3+ Consideration):** Community Partner / CBO Desk Vouching ("Warm Desk Vouch"), Pocket Recovery Slips, Trusted Contact Relay ("Recovery Buddy"), and Personal-Device WebAuthn Passkeys. Held back intentionally so no external provider desk or personal buddy holds recovery power in Stage 2.
- **Explicitly Rejected (Hard Ban):** Free-text PII security questions (mother's maiden name, DOB, street), government ID uploads, court docket/case numbers, public social posting proofs, and voiceprint biometrics (severe PII, UPL, coercion, and statutory biometric liability).

---

## 2. Deep Dive: Blinded Social OAuth Proofs (Google, Facebook, Instagram)

### How Zero-PII Blinded OAuth Works Technically
1. **Minimal Scopes Only:**
   - **Google:** Standard OpenID Connect (`scope=openid` ONLY; explicitly omit `email` and `profile` scopes). Verify Google's RS256 ID token signature + `aud` + `nonce` in the Cloudflare Worker; extract only the opaque numeric `sub` claim.
   - **Facebook / Instagram (Meta):** Minimal OAuth/OIDC login requesting **only** the app-scoped opaque user ID (zero `email`, zero `user_friends`, zero `pages`, zero posting permissions). Discard the OAuth access token immediately after reading the opaque app-scoped `id`.
2. **Immediate Volatile Hashing:** Inside the stateless Cloudflare Worker, compute:
   `verifier_blob = HMAC-SHA256(RECOVERY_HMAC_KEY, "oidc:" + provider + ":" + opaque_sub)`
   Discard the raw ID token, raw `sub`, and OAuth access token in memory before writing to D1. Never log `sub`, `email`, or OAuth query strings.
3. **Strict 2-of-N Quorum Enforcement:**
   - Linking a Google/Facebook/Instagram proof requires an already-authenticated `T1` session (`SMS #a= + 6-Digit PIN`).
   - Using that social proof later to migrate a lost phone (`T3`) **must** be paired with the constituent's **Personal Anchor** (`1`-`6`) (or existing **6-Digit PIN**) plus **new phone possession**.
   - **Why this matters on shared phones:** If an abusive partner or roommate picks up a shared phone that is already signed into Instagram or Facebook, 1-tap OAuth auto-approves, **but** the 2-of-N Quorum still blocks them without the constituent's arbitrary Personal Anchor or 6-digit PIN.

### Dedicated Review Questions for Jackie & Shark

#### For Jackie (Constituent Dignity, Brand & UX)
1. **Discreet Opt-In Framing:** Social OAuth must be **100% optional** (never required to call Belen or use `/notes`). Does offering *"Connect Google, Facebook, or Instagram as a backup key (we never save your name, email, or post anything)"* build trust with Sonoma County constituents, or do Meta/Google brand logos raise surveillance anxiety?
2. **Circular Phone-Loss Risk:** Constituents who lose their phone often cannot pass Google/Facebook's own SMS 2FA to sign back into their social account on a new device. Is that acceptable as an optional convenience proof alongside the `1`-`6` Personal Anchor?

#### For Shark (Legal, Privacy, Platform Policy & Compliance - `Requires Counsel Review`)
1. **Non-ZDR Platform Metadata Disclosure (`/privacy`):** Even though BeaconStep stores zero PII from Google/Meta, initiating an OAuth redirect reveals to Google or Meta that a user authenticated with `beaconstep.org` (timestamp + app-scoped ID in Google/Meta logs). Confirm exact EN/ES CalOPPA/CCPA disclosure wording for `/privacy` before enabling any social OAuth button.
2. **Meta / Google App Verification & Entity Separation (`#65`):** Meta Developer App Review (Facebook/Instagram Login) requires a verified business/nonprofit entity, live `/privacy` URL, and Data Deletion Callback URL (which BeaconStep can wire directly to `deleteCallerData`). Should Meta/Google OAuth registration wait until `#65` (501(c)(3) / fiscal sponsor entity) clears so apps are registered under the institutional entity rather than a personal developer account?
3. **Age & Coercion / DV Considerations:** Verify whether any additional California privacy or minor-access guardrails apply when accepting Meta/Instagram OAuth logins.

---

## 3. Assurance-Tier Matrix (`T0` / `T1` / `T2` / `T3`)

| Tier | Scope Unlocked | Required Proof Combination (Zero Username / Zero Password) | Session & Lockout Rules |
| :---: | :--- | :--- | :--- |
| **`T0` Open Front Door** | All 8 public web routes (`/`, `/steps`, `/help`, `/terms`, `/privacy`, `/sms`, `/how-it-works`, `/about`, static `/notes`), static IVR `0`/`9`, `911`/`988`. | None. | Stateless, zero cookies. |
| **`T1` Routine True 2FA** | Live consented Belen voice calls; `/notes` web checklist read/update; verified D1 resource SMS; Sign Out; Erase My Notes. | - **Voice (`STIR/SHAKEN` A/B):** `phone_hmac` + **6-Digit PIN** (DTMF)<br>- **Voice (Unattested / Landline `21614`):** `phone_hmac` + **6-Digit PIN** + **Personal Anchor** (`1`-`6`)<br>- **Web Direct:** `10`-min single-use **SMS `#a=` OTP Link** + **6-Digit PIN**<br>- **Voice -> Web Bridge:** Live `T1-Voice` call mints `10`-min `#a=` (`voice_2fa_bridge`) bound to `(anon_id, call_sid)` -> 1-tap web sign-in | Voice: signed `turn-state` + `3`-try DTMF cap.<br>Web: `15`-min `__Secure-bs_notes_session` `HttpOnly; Secure; SameSite=Strict; Path=/api/notes`, `Cache-Control: no-store`.<br>Shared D1 `5`/`10` lockout. |
| **`T2` Step-Up & PIN Reset** | Reset forgotten 6-digit PIN; link or unlink a Blinded Social OAuth proof; rotate Personal Anchor. | - **Same Phone:** **SMS `#a=` OTP** + **Personal Anchor** (`1`-`6`) (or **Blinded Social OAuth**)<br>- **Landline Only (`21614`):** Inbound `phone_hmac` (`STIR/SHAKEN` A/B) + **Blinded Social OAuth** + **Personal Anchor** | Invalidates all active `web_auth_codes`, rotates session JTI, appends `pin_rotated` to `identity_sigchain`. |
| **`T3` Lost-SIM Migration (Mandatory 2-of-N Quorum)** | Migrate existing `anon_id` to a **new phone number** (`new_phone_hmac`) and **cryptographically revoke** `old_phone_hmac`. | **New Phone Possession** (verified via SMS OTP or active inbound call) **PLUS Mandatory 2-of-2 Constituent Quorum:**<br>1. **Blinded Social OAuth Proof** (Google, Facebook, or Instagram `verifier_blob` match)<br>2. **Closed-Choice Personal Anchor** (`1`-`6`) **OR** existing **6-Digit PIN** | Atomically marks `old_phone_hmac` as `revoked`, binds `new_phone_hmac -> anon_id`, appends `phone_migrated` to `identity_sigchain`, enforces `24h` migration cooldown. |

---

## 4. Cryptographic & Zero-PII Data Model (Expand-Only D1)

### Key Separation (`src/security/caller-identity.ts`)
Extend `assertDistinctHmacKeys()` with two new Worker secrets (fail-closed if reused):
- `RECOVERY_HMAC_KEY`: peppers Closed-Choice Personal Anchors and Blinded Social OAuth `oidc:<provider>:<sub>` hashes.
- `PROOF_CHAIN_HMAC_KEY`: signs append-only `identity_sigchain` entries.
- OAuth client secrets (`GOOGLE_OIDC_CLIENT_SECRET`, `META_OAUTH_CLIENT_SECRET`) stay strictly in Cloudflare Worker Secrets (never in `wrangler.toml` or git).

### Expand-Only Schema (`migrations/0007_blinded_proof_graph.sql`)

```sql
-- Decouples mutable Lifeline/prepaid SIMs from the immutable root anon_id.
CREATE TABLE IF NOT EXISTS identity_phone_bindings (
  phone_hmac TEXT PRIMARY KEY,
  anon_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
  bound_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_identity_phone_bindings_anon_id
  ON identity_phone_bindings (anon_id, status);

-- Blinded multi-source proofs (zero names, zero emails, zero raw tokens).
CREATE TABLE IF NOT EXISTS identity_proofs (
  proof_id TEXT PRIMARY KEY,
  anon_id TEXT NOT NULL,
  proof_type TEXT NOT NULL CHECK (
    proof_type IN (
      'personal_anchor',
      'oidc_google',
      'oidc_facebook',
      'oidc_instagram'
    )
  ),
  verifier_blob TEXT NOT NULL,
  metadata_enum TEXT, -- e.g. prompt_id ('place','season','fruit','color','time_of_day','sound')
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_identity_proofs_anon_id
  ON identity_proofs (anon_id, proof_type, status);

-- Tamper-evident append-only proof ledger (Keybase-inspired sigchain, zero PII).
CREATE TABLE IF NOT EXISTS identity_sigchain (
  anon_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (
    action IN (
      'genesis_enroll',
      'proof_added',
      'proof_revoked',
      'pin_rotated',
      'phone_migrated'
    )
  ),
  proof_id TEXT,
  prev_chain_sig TEXT NOT NULL,
  chain_sig TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (anon_id, seq)
);

-- Single-use atomic challenges (web 2FA OTP, live voice bridge, OAuth PKCE state).
CREATE TABLE IF NOT EXISTS proof_challenges (
  challenge_hash TEXT PRIMARY KEY,
  target_anon_id TEXT,
  challenge_type TEXT NOT NULL CHECK (
    challenge_type IN (
      'web_2fa_otp',
      'voice_2fa_bridge',
      'oauth_pkce_state'
    )
  ),
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_proof_challenges_anon_id
  ON proof_challenges (target_anon_id);

CREATE INDEX IF NOT EXISTS idx_proof_challenges_expires_at
  ON proof_challenges (expires_at);
```

### Full 8-Table Atomic Erasure Cascade
`D1MilestoneStore.deleteCallerData(anonId)` wipes all 8 tables in a single atomic D1 `batch()`:
`milestones`, `note_codes`, `caller_auth_credentials`, `web_auth_codes`, `identity_phone_bindings`, `identity_proofs`, `identity_sigchain`, and `proof_challenges` - triggered by **Erase My Notes**, `"delete my data"` / `"borrar mis datos"`, SMS `DELETE` / `BORRAR`, any of the **7 FCC opt-out keywords**, or a **Meta Data Deletion Callback**!

---

## 5. Threat Model Summary

| Threat | Defense Built Into Architecture |
| :--- | :--- |
| **Shared Phone / Abusive Partner** | True 2FA on `/notes` (`#a=` + 6-digit PIN), neutral SMS previews, mandatory 2-of-N Quorum (auto-logged-in Facebook/Instagram alone cannot unlock or migrate), arbitrary `1`-`6` Personal Anchor, `no-store` bfcache block, 15-min cookie TTL, one-tap Sign Out & Erase. |
| **Recycled Lifeline Phone (30-60 Days)** | `T3` migration revokes `old_phone_hmac` in `identity_phone_bindings`; next holder of that phone number gets a fresh UUID-seeded `anon_id` with zero access to prior milestones. |
| **OAuth CSRF / Replay / Token Interception** | Strict PKCE (`S256`) + single-use `oauth_pkce_state` consumed atomically (`changes === 1`) in `proof_challenges` + `SameSite=Strict` + immediate volatile discard of OAuth tokens. |
| **Caller-ID Spoofing & Landlines (`21614`)** | `STIR/SHAKEN` `StirVerstat` passive scoring; unattested/landline callers degrade smoothly to `6-Digit PIN + Personal Anchor` via DTMF without crashing or blocking access. |
| **Brute-Force Spraying** | Shared Voice + Web D1 `5`/`10` progressive lockout, constant-time `timingSafeEqual`, uniform `401`/`429` responses (zero phone enumeration), and per-IP Worker rate limiting. |

---

## 6. Phased Rollout (Post-Sprint 8 Live SMS Launch)

1. **Sprint 8 (Active Priority):** Launch Live SMS (`#60` A2P 10DLC -> `#174` live `SMS_ENABLED="true"` + mobile/landline QA + `#224` cleanup). Zero auth schema changes in Sprint 8.
2. **Sprint 9 (Stage 2A - True 2FA + Personal Anchor + Phone Binding):** After Jackie and Shark sign off on this proposal, commit `ADR-004` + `docs/product/auth-product-brief.md`, deploy `0007_blinded_proof_graph.sql`, upgrade `/notes` to True 2FA (`#a=` + 6-digit PIN), and ship the 1-time `1`-`6` Personal Anchor + `identity_phone_bindings` revocation.
3. **Sprint 10 (Stage 2B - Blinded Social OAuth Proofs):** Register Google and Meta (Facebook/Instagram) OAuth apps under the `#65` fiscal sponsor / 501(c)(3) entity, wire PKCE + blinded `oidc_*` proofs + Meta Data Deletion Callback, and enable `T3` 2-of-N Lost-SIM Migration.
4. **Stage 3 (Future Evaluation):** Re-evaluate deferred physical proofs (Community Partner Warm Desk Vouch, Pocket Recovery Slip, Recovery Buddy) and personal-device WebAuthn Passkeys based on live pilot data.
