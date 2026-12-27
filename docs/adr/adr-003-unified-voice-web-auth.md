# ADR-003: Single-PIN Closed-Pilot & Unified Voice + Web Authentication

- **Status:** Accepted (Sprint 7 Wave 0 Baseline, synced to Shark Sprint 7 Single-PIN Risk Review)
- **Date:** December 27, 2026
- **Owners:** `beaconstep-architect`, `beaconstep-privacy-security`, `lead-swe`
- **Related Issues:** `#157`, `#158`, `#60`, `#65`, `#7`
- **Related Rulings:** `S4-8`, `S6-1`, `S6-2`, `S7-1`, `S7-2`, `S7-3`, `S7-4`

---

## 1. Context & Problem

Sprint 4 introduced an operator-issued 6-digit Invite PIN (`INVITE_PINS_ENC`, Ruling `S4-8`) to gate live Belen AI inference for invited pilot testers while public traffic remains on `STATIC_IVR_ONLY="true"` pending fiscal sponsorship (`#65`). The Sprint 5 SMS Product Brief (`#157`) separately proposed a caller-chosen personal PIN for cross-channel Voice + Web `/notes` continuity.

Running two distinct PIN systems simultaneously creates unacceptable cognitive load for unhoused, disabled, and crisis-impacted constituents and fragments security lockout paths. Conversely, gating the entire public website behind a PIN would break US A2P 10DLC carrier vetting (`#60`) and block crisis callers from `911`, `988`, and verified Legal Aid numbers.

---

## 2. Architectural Decision

### 2.1 One Code Per Stage (Single-PIN Consolidation, Ruling `S7-1`)
- **Stage 1 (Closed Pilot, pre-`#65`):** Consolidate strictly to **one** individually revocable 6-digit Invite PIN per participant (`<= 20` active testers in `INVITE_PINS_ENC`; zero shared master PINs). Each PIN unlocks:
  1. Live Belen Presidio-redacted AI inference (`/webhooks/turn`)
  2. PIN-gated outbound SMS triggers (Press `7` / spoken verified resource referrals + post-call summary links)
  3. `/notes` checklist hydration (via either `10`-minute single-use `#c=` SMS link or direct PIN entry on `/notes`)
- **Stage 2 (Public Launch, post-`#65`):** Flip `STATIC_IVR_ONLY="false"` and retire operator-issued Pilot Invite PINs completely. `#157` then transitions cleanly to a single optional caller-chosen personal PIN for returning callers who want persistent non-PII milestones (one-time callers require zero PIN).

### 2.2 Public Static Front Door vs. PIN-Gated Interactive Surfaces (A2P 10DLC Safety)
- **Always 100% Public (Zero PIN, Zero Cookies Pre-Login):** All 8 web routes (`/`, `/steps`, `/help`, `/terms`, `/privacy`, `/how-it-works`, `/about`, and the static unhydrated `/notes` shell), static assets, and static `0`/`9` IVR menus.
- **Public `/terms` & `/privacy` Redlines (Ruling `S7-4`):**
  - Keep the 20-person Closed-Pilot Tester Acknowledgment strictly offline / in onboarding email (signed receipts stored outside Cloudflare D1).
  - Publish one concise, TCR-safe EN/ES **Closed Pilot Access** paragraph on `/terms`.
  - Replace any "zero cookies" statement on `/privacy` with Shark's CalOPPA/CCPA EN/ES disclosure for the single 15-minute strictly-necessary functional cookie scoped to `/api/notes/*`.

### 2.3 Strict Non-PII Enum-Only Storage & Schema (`migrations/0006_unified_auth.sql`, Ruling `S7-2`)
- **Hard Ban:** Zero raw transcripts, free-text notes, caller names, DOBs, case numbers, or uploads in Cloudflare D1 even behind an authenticated PIN while `#7` (ZDR) and `#65` (entity shield) remain open.
- **Permitted D1 Data Only:** Fixed-enum procedural milestone IDs, boolean completion + ISO-8601 UTC timestamps, `en`/`es` + county enum (`sonoma_ca`), and hashed capability/auth verifiers (`note_codes`, `caller_auth_credentials`, `web_auth_codes`).
- **Expand-Only Schema (`migrations/0006_unified_auth.sql`):**
  - `caller_auth_credentials (anon_id TEXT PRIMARY KEY, pin_hash TEXT NOT NULL, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until INTEGER, admin_review_required INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`
  - `web_auth_codes (code_hash TEXT PRIMARY KEY, anon_id TEXT NOT NULL, purpose TEXT NOT NULL, expires_at TEXT NOT NULL, consumed_at TEXT)` (`10`-minute TTL for single-use `#c=` / `#a=` links)
- **Full Erasure Cascade:** `deleteCallerData(anonId)` MUST atomically delete rows across `milestones`, `note_codes`, `caller_auth_credentials`, and `web_auth_codes`.

### 2.4 Web Session, CSRF, bfcache & Brute-Force Controls (Ruling `S7-3`)
- **Key Separation:** Add `WEB_SESSION_HMAC_KEY` to `assertDistinctHmacKeys()` (`src/security/caller-identity.ts`), distinct from `ANON_ID_HMAC_KEY`, `DELETE_TOKEN_HMAC_KEY`, `TURN_STATE_HMAC_KEY`, and `INVITE_PINS_KEY`.
- **Functional Session Cookie:** `POST /api/notes/auth` mints one signed `HttpOnly; Secure; SameSite=Strict; Path=/api/notes; Max-Age=900` (15-minute) cookie. `POST /api/notes/logout` expires it immediately. Zero `localStorage` and zero `sessionStorage` across the entire site.
- **Shared-Device & bfcache Safety:**
  - Client JS (`web/scripts/companion.js`) immediately scrubs `#c=` / `#a=` via `history.replaceState(null, "", "/notes")` before exchanging via `POST`.
  - Worker serves `Cache-Control: no-store, max-age=0` and `Pragma: no-cache` on every `/api/notes/*` response and `/notes` so Back navigation cannot restore checklist state from bfcache.
  - Provide one-tap **Sign Out** alongside **Erase My Notes** (`200 -> 410`).
- **CSRF Defense:** Validate strict `Origin` (matching `PUBLIC_ORIGIN`) and `Sec-Fetch-Site: same-origin` on every state-changing `/api/notes/*` `POST`/`PATCH`/`DELETE` request alongside `SameSite=Strict`.
- **Single-PIN Brute-Force Protection:** Enforce per-IP and per-account rate limits, constant-time comparison (`timingSafeEqual`) against salted hashes, and progressive exponential lockout (`5` consecutive fails = `15`-minute lock, `10` fails = admin review required).
- **Atomic Single-Use `#c=` Invalidation & FCC 7-Keyword Purge (Ruling `S7-4`):**
  - Mark hashed `#c=` / `#a=` tokens consumed atomically on first successful exchange (fail closed on replay).
  - Immediately purge all active unconsumed `#c=` / `#a=` tokens for `anon_id` upon `DELETE`/`BORRAR` wipe OR receipt of any of the 7 FCC opt-out keywords (`47 CFR 64.1200(a)(10)`): `STOP`, `QUIT`, `END`, `REVOKE`, `OPT OUT`, `CANCEL`, `UNSUBSCRIBE` (plus Spanish `ALTO`, `BAJA`).

---

## 3. Compliance, Retention & Budget Posture
- **Retention Tier:** `local` (Cloudflare D1 only; zero external PII transmission).
- **Cost:** `$0.00` (Cloudflare Workers Free + D1 Free; zero new npm runtime dependencies).
- **Pre-Onboarding Blockers (California Counsel Checklist):** Written CA counsel sign-off on the offline 20-person Tester Acknowledgment, entity/fiscal sponsor confirmation (`#65`), and verification that Cal. Penal Code 632/632.7 opening disclosures run prior to PIN entry on EN/ES flows.
