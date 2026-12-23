# ADR-001 Addendum v4: Sprint 4 Option C UI, Encrypted Invite PINs, Worker-Secret Prompt Compiler, Groq Primary & Short SMS Codes

- **Date:** December 22, 2026
- **Status:** ACCEPTED (Sprint 4 v1.0 LOCKED)
- **Owners:** `beaconstep-architect`, `lead-swe`, `beaconstep-frontend-a11y`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-devops-deploy`
- **Extends:** `docs/adr/adr-001-sprint1-quota-policy.md`, `docs/adr/adr-001-sprint2-staging-addendum.md`, `docs/adr/adr-001-sprint3-live-call-addendum.md`

---

## 1. Option C Direct `/` Routing, Dark-Mode Tokens, CSP `font-src 'self'` & Asset Budgets (Rulings S4-1, S4-2, S4-4, S4-6)

- **Direct `/` Home & 7-Route Sitemap:** `src/index.ts` serves `/` directly as the Option C Guided Single-Card Ledger Home page (replacing the Sprint 2/3 `302 -> /steps` redirect) with a server-injected top-of-page native RFC 3966 `<a href="tel:+1...">` **Call Belen Now** button sourced strictly from `env.PILOT_INBOUND_DID` (degrading cleanly to `/help` when unset or `TBD_*`; never pointed at Legal Aid intake lines). Full sitemap expands to 7 routes: `/`, `/steps`, `/notes`, `/privacy`, `/help`, `/how-it-works`, and `/about`.
- **Zero-Storage State Persistence:** `web/scripts/companion.js` (`<= 6 KB` raw / `< 2.5 KB` gzip) preserves zero cookies, zero `localStorage`, and zero `sessionStorage` to protect callers on shared shelter, library, or courthouse devices. Theme (`[data-theme="dark"]` default, `[data-theme="light"]` toggle) and language (`en` / `es`) propagate via URL query parameters (`?lang=es&theme=light`).
- **CSP & Static Asset Budgets:**
  - Update `STRICT_CSP` in `src/index.ts` to include `font-src 'self'` and allow `/assets/fonts/*` in `isAllowedStaticAssetPath` and `wrangler.toml` production routes (`Cache-Control: public, max-age=31536000, immutable`).
  - Self-host Latin/Spanish WOFF2 subsets (`Atkinson Hyperlegible Next`, `Newsreader`, `JetBrains Mono`) under `web/assets/fonts/` (`< 120 KB` total, `font-display: swap`, zero third-party font CDNs).
  - Compress all rendered `/assets/brand/*.png` lockups and seals to `< 25 KB` each (`<= 320px` display width).
- **Entity Registry Guard (`#85`):** Upgrade `data/sonoma_county/resources.json` with explicit `verification_status` (`VERIFIED` | `UNVERIFIED`), `verified_at_iso`, and BeaconStep nonprofit/fiscal-sponsor independence metadata. Automated CI tests fail if `TBD_VERIFY` or unverified phone numbers render in HTML, i18n JSON, or voice scripts.

---

## 2. Short `< 160`-Char SMS Capability Codes (`migrations/0003_short_note_codes.sql`, Ruling S4-5)

- Full HMAC capability tokens (`~100` chars) push SMS summary links over the single-segment 160-character GSM-7 limit.
- Expand-only migration `migrations/0003_short_note_codes.sql` introduces:
  ```sql
  CREATE TABLE IF NOT EXISTS note_codes (
    code_hash TEXT PRIMARY KEY,
    anon_id TEXT NOT NULL,
    jti TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_note_codes_expires_at ON note_codes (expires_at);
  ```
- Mint a 16-character URL-safe random code (`>= 96` bits of entropy), store only `SHA-256(code)` in `note_codes.code_hash`, and deliver `https://beaconstep.org/notes#c=<code>` inside `< 160`-char SMS messages.
- `web/scripts/companion.js` parses `#c=` (or legacy `#token=`), immediately scrubs the fragment via `history.replaceState`, and posts `{ code }` to `POST /api/notes/summary` (non-burning read, `Cache-Control: no-store`) and `POST /api/notes/delete` (single-use atomic consumption, `200 -> 410`).

---

## 3. Groq Primary -> Gemini Secondary Failover with Presidio Defense-in-Depth (Ruling S4-10)

- **Mandatory Pre-Condition:** Every consented turn MUST pass Cloud Run Presidio EN+ES redaction (`HttpRedactionGate`, `<= 400 ms` fail-closed timeout) BEFORE invoking any external LLM.
- **Provider Order (`wrangler.toml`):**
  1. **Primary (`LLM_PRIMARY_PROVIDER = "groq_free"`, `LLM_PRIMARY_BUDGET_RATIO = "0.48"` -> `~1200 ms`):** `openai/gpt-oss-20b` (`reasoning_effort="low"`, `reasoning_format="hidden"`, Groq Console Global ZDR enabled, `10 RPM` / `100 RPD` -> `95%` D1 hard stop = 95 sub-second turns/day).
  2. **Secondary (`gemini_free`):** `gemini-3.1-flash-lite` (`reasoning_effort="minimal"`, `15 RPM` / `250 RPD` -> `95%` D1 hard stop = 237 overflow turns/day).
  3. **Fail-Closed Fallback:** Deterministic bilingual `safeFallback` static guidance / Press-0 Legal Aid directory when both providers fail, time out, or hit `QuotaExceededError`.
- **Combined Capacity & Cost:** `332` free live turns/day at `$0.00`. Because free-tier console ZDR is not a signed enterprise DPA/BAA, code keeps `retention: "redacted_non_zdr"` and pilot scripts retain the honest non-enterprise-ZDR disclosure until `#7` credits clear.

---

## 4. Build-Time Belen Prompt Compiler -> Cloudflare Worker Secret (Ruling S4-7)

- **Trust Boundary:** Neither plaintext private operational prompts nor encrypted prompt ciphertext are committed to the public GitHub repository.
- **Compile & Deploy Pipeline (`scripts/compile-belen-prompt.mjs`):**
  - Runs at CI/deploy time using GitHub Environment secret `BELEN_PRIVATE_OVERLAY_B64`, enforces `<= 4,800` chars, runs zero-PII / zero-secret / zero-dash fail-closed checks, computes `prompt_sha256`, verifies 100% EN/ES UPL refusal eval pass, and pushes the compiled string directly into Cloudflare Worker secret `BELEN_COMPILED_PROMPT` (`<= 5 KB` Worker secret cap, `< 0.1 ms` isolate read, zero KV namespaces).
  - When `BELEN_COMPILED_PROMPT` is unset in local dev/offline CI, `src/voice/promptLoader.ts` falls back cleanly to a minimal safe public baseline prompt.

---

## 5. Encrypted JSON Invite PIN Gate & Quiet `*` DTMF Trigger (Ruling S4-8)

- **Purpose:** Grant invited testers **unfettered Belen LLM inference** on the live line while unauthenticated public callers remain cleanly on `STATIC_IVR_ONLY="true"` static IVR + Legal Aid referrals until `#65` fiscal sponsor shield and California counsel delta clear.
- **Storage & Cryptography:**
  - Store an AES-256-GCM encrypted JSON PIN registry in Cloudflare Worker secret `INVITE_PINS_ENC` with 32-byte key `INVITE_PINS_KEY` (decrypted once per isolate cold start via WebCrypto `crypto.subtle`; zero plaintext PINs in repo, config, or logs).
  - Entry schema: `[{ pinHash, label, expiresAtIso, revoked }]` where `pinHash = HMAC-SHA256(pin, INVITE_PINS_KEY)`.
  - Operator helper `scripts/manage-invite-pins.mjs` encrypts/adds/revokes PINs locally and updates `INVITE_PINS_ENC` via `wrangler secret put` with zero code deploys.
- **Call-Flow & Lockout:**
  - Mandatory opening AI-identity, Cal. Penal Code sections 632/632.7 recording/transcription, and Cal. Bus. & Prof. Code sections 6125-6126 UPL disclaimers ALWAYS play first.
  - Invited testers press the quiet `*` DTMF trigger (never confusing public callers with a password wall), enter their DTMF PIN, and on match receive `ivrOnlyOverride: true` inside the signed `?st=` `TurnStatePayload` (`v: 2`, 30-min exp) for full multi-turn Belen inference.
  - Invalid/timeout/skipped PINs fall back gracefully to static IVR; 3 failed attempts per caller hash (`anonId`) trigger temporary lockout tracked in existing D1 `idempotency_keys` (`pin_lockout:<anonId>`). Zero raw PIN values are ever logged.

---

## 6. Interim Press-0 Warm Handoff & Unified `707` SMS Budget Exception (Rulings S4-5, S4-9)

- **Press-0 Interim `<Dial>` (`S4-VOICE-02`):** Routes to `WARM_HANDOFF_TARGET_E164` (Cloudflare Worker secret only; never committed to GitHub) behind `WARM_HANDOFF_ENABLED="true|false"` off-hours kill switch, using `<Dial timeout="18" action="/webhooks/handoff-status">` so unanswered calls fall back to read-aloud Legal Aid of Sonoma County intake numbers *before* personal voicemail (~25s) answers. Pre-transfer EN/ES prompt explicitly identifies BeaconStep's pilot coordinator and never implies Legal Aid or a licensed attorney.
- **Unified `707` Voice+SMS A2P 10DLC (`S4-VOICE-01`, `#60`):** Human-owner-approved budget exception (`<= $25` one-time + `$2/mo` Sole Proprietor A2P 10DLC operator identity vetting on Lee's existing `707` Twilio DID, migrating to 501(c)(3) Charity EIN once `#65` clears). `SMS_ENABLED` stays `"false"` until carrier campaign approval lands; landline error `21614` is caught gracefully without dropping the call.

---

## 7. Rollback & Exit Criteria

- Migration `0003_short_note_codes.sql` is strictly expand-only (`CREATE TABLE IF NOT EXISTS`), keeping 5-minute `wrangler rollback` 100% non-destructive.
- Instant operational kill switches remain active per environment: `STATIC_IVR_ONLY="true"`, `INVITE_PIN_GATE_ENABLED="false"`, `WARM_HANDOFF_ENABLED="false"`, `SMS_ENABLED="false"`, and `LLM_PRIMARY_PROVIDER="gemini_free"`.

---

## 8. 6-Specialist Acceptance Conditions (Locked December 22, 2026)

1. **Dark-Mode WCAG SC 1.4.11 Contrast (`S4-A11Y-01a`):** Use `#D9822B` for dark-mode `--bs-focus-ring-color` (`5.32:1` on `#12243F`, `4.14:1` on `#1B365D`) and `#D8D0C3` for dark-mode `--bs-text-secondary` (`7.96:1` AAA); never pair normal-size `#D9822B` text inside `#1B365D` cards.
2. **Production Routes & CI `GET /` `200` Sync (`S4-A11Y-01a/d/e`):** Add `/assets/fonts/*`, `/help`, `/how-it-works`, `/about` (plus `/*`) to `wrangler.toml`, and update `deploy-staging.yml`, `deploy-production.yml`, and `monitor-health.yml` from `302` to `200` on `/` in the same PR as `S4-A11Y-01d`.
3. **PIN Key Separation, UTF-8 Byte Cap & Lockout (`S4-VOICE-04`, `S4-VOICE-00`):** Derive separate AES-256-GCM and HMAC-SHA256 subkeys via HKDF-SHA256 from `INVITE_PINS_KEY` (96-bit CSPRNG IV + AAD + `timingSafeEqualStr` + `assertDistinctHmacKeys`), enforce `Buffer.byteLength <= 4800` UTF-8 bytes on `BELEN_COMPILED_PROMPT` and `INVITE_PINS_ENC`, evaluate `STATIC_IVR_ONLY && !state.ivrOnlyOverride` after `?st=` verification using DTMF-only `<Gather input="dtmf" finishOnKey="#">`, keep `consented: false` until full disclosure + affirmative `Press 1 / say yes`, and fail closed on `anonId === null` with an atomic D1 lockout counter (`1800s` TTL).
4. **SMS GSM-7 Single-Segment Normalization (`S4-VOICE-01`, Option A Approved):** Normalize non-GSM-7 Spanish accents (`á, í, ó, ú -> a, i, o, u`) in SMS transport only (keeping `Belén`, `ñ`, `¿`, `¡` intact within 160-char GSM-7 single segments while preserving full accents in voice TTS and web copy); back SMS idempotency with D1 `idempotency_keys` and catch Twilio `21614` non-fatally.
5. **Prompt Secret Ordering & Dynamic Leak Guard (`S4-VOICE-03`):** Run `wrangler secret put BELEN_COMPILED_PROMPT` strictly *before* `wrangler deploy`, document explicit `<version-id>` rollbacks, add dynamic 8-word n-gram overlap detection in `validateLlmOutput`, and append a per-turn EN/ES locale directive.
6. **Warm Handoff Auth & No-Record (`S4-VOICE-02`):** Route `/webhooks/handoff-status` through shared Twilio HMAC + D1 replay guards and emit `<Dial timeout="18" record="do-not-record">`.
7. **`note_codes` Erasure & GC (`S4-ARCH-02`):** Include `idx_note_codes_anon_id`, cascade-delete `note_codes` in `deleteCallerData(anonId)`, prune expired rows in `pruneExpiredRecords()`, and consume atomically via conditional `UPDATE`.
