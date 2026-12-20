# ADR-001 Addendum v3: Sprint 3 Live Call State, Global Quota, Failover & `/notes#token`

- **Date:** December 20, 2026
- **Status:** ACCEPTED (Sprint 3 v1.0 Locked)
- **Owners:** `beaconstep-architect`, `lead-swe`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-devops-deploy`
- **Extends:** `docs/adr/adr-001-sprint1-quota-policy.md`, `docs/adr/adr-001-sprint2-staging-addendum.md`

---

## 1. Live Voice Transport & Press-0 Handoff Contract (Rulings S3-1, S3-2, S3-3)

- **Transport:** Sprint 3 live voice runs over Twilio HTTPS webhooks (`/webhooks/inbound`, `/webhooks/turn`) using `<Gather input="dtmf speech" bargeIn="true" speechTimeout="auto">` and Twilio Neural `<Say>` (`Polly.Joanna-Neural` for `en-US`, `Polly.Lupe-Neural` for `es-US`) with SSML `<prosody rate="90%">` and calm pause breaks (`500 ms` / `800 ms` / `1000 ms`). This fits inside Cloudflare Workers Free (`10 ms` CPU / `128 MB` RAM) with zero Durable Objects or WebSocket hops while keeping Deepgram streaming adapters behind `SttAdapter`/`TtsAdapter` ports for Sprint 4+.
- **Press-0 Directory Only:** Pressing `0` reads verified Legal Aid of Sonoma County intake numbers aloud (`(707) 542-1290` main, `(707) 843-4432` housing, `(707) 340-5610` elder 60+) with slow digit cadence and repeat-on-request (`8`). Live `<Dial>` call transfer is deferred to Sprint 4+.
- **Voice-First (`SMS_ENABLED="false"`):** All live SMS dispatch and US carrier SMS registration (`#60`) are deferred to Sprint 4. Callers hear spoken `beaconstep.org/steps` guidance instead.
- **Zero Recording Invariant:** Every generated TwiML response MUST contain zero `<Record>` tags, and Twilio Console account-wide recording/transcription/insights remain OFF (`#59`).

## 2. Stateless HMAC Turn State Token (`?st=...`, Ruling S3-7)

- Multi-turn `/webhooks/turn` requests carry a compact, stateless HMAC-SHA256 signed state token in the query string (`?st=<base64url(payload)>.<base64url(sig)>`) signed with a dedicated 32-byte `TURN_STATE_HMAC_KEY` (strictly separate from `DELETE_TOKEN_HMAC_KEY` and `ANON_ID_HMAC_KEY`).
- Allowed payload fields are strictly non-PII state flags only: `{ v, callSid, locale, consented, retryCount, lastAction, lastReplyKey, exp }` (`exp` max 30 minutes). Raw phone numbers, transcripts, caller names, and free-text LLM replies MUST NEVER be placed inside the token.
- Invalid, tampered, missing, or expired `?st=` tokens fail closed to static EN/ES IVR (`/ivr/static`) with zero LLM invocation.
- An instant `STATIC_IVR_ONLY="true"` kill switch short-circuits `/webhooks/inbound` and `/webhooks/turn` directly to zero-AI static EN/ES TwiML. Production `beaconstep.org` defaults to `STATIC_IVR_ONLY="true"` until `#65` (501(c)(3) / fiscal sponsor shield) clears (Ruling S3-4).

## 3. Global Persistent `QuotaGovernor` via Cloudflare D1 (`0002_quota_counters.sql`)

- Expand-only migration `migrations/0002_quota_counters.sql` introduces:
  ```sql
  CREATE TABLE IF NOT EXISTS quota_counters (
    service TEXT NOT NULL,
    bucket_utc_date TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (service, bucket_utc_date)
  );
  ```
- `QuotaStore` port (`src/ports/index.ts`) and atomic SQLite/D1 `INSERT ... ON CONFLICT(service, bucket_utc_date) DO UPDATE SET used = used + excluded.used RETURNING used` (`D1QuotaStore`) ensure globally consistent 50%/80%/95% enforcement across Cloudflare edge POPs and Worker cold starts with automatic UTC midnight rollover and zero PII columns.

## 4. Free-Tier LLM Failover Chain (`redacted_non_zdr`, `$0` Cap)

- **Mandatory Pre-Condition:** Every turn MUST pass `HttpRedactionGate` (Cloud Run Presidio EN+ES NER, `<= 400 ms` fail-closed timeout) BEFORE invoking any external LLM.
- **Failover Order (`src/adapters/llm/failover-llm.ts`, `<= 2500 ms` total turn budget):**
  1. Primary: `gemini_free` (`gemini-3.1-flash-lite`, `reasoning_effort="minimal"`, `15 RPM` / `250 RPD`, `telemetryEnabled: false`).
  2. Secondary: `groq_free` (`openai/gpt-oss-20b`, live Free Plan Org limits verified in `#61`: `10 RPM` / `100 RPD` / `8,000 TPM` / `200,000 TPD`, Global ZDR enabled in Groq Console + mandatory Presidio redaction defense-in-depth, `telemetryEnabled: false`).
  3. Fail-Closed Fallback: Deterministic bilingual `safeFallback` static guidance / Press-0 Legal Aid directory when both providers fail, time out, hit HTTP `429`/`5xx`, or trigger `QuotaExceededError`.
- `config/quota-limits.json` version is aligned to `"2.0.0"` matching `QUOTA_POLICY_VERSION = "2.0.0"` in `wrangler.toml`.

## 5. Signed Capability-Token `/api/notes/summary` & `/notes#token=` UX (Ruling S3-6)

- Companion `/notes` accepts an optional signed capability token in the URL fragment (`/notes#token=<signed>`). `web/scripts/companion.js` parses the token from `window.location.hash` and immediately scrubs it from browser history via `history.replaceState(null, "", window.location.pathname + window.location.search)` so tokens never leak in Referer headers, server logs, or shared URLs.
- `POST /api/notes/summary` (`Cache-Control: no-store`, `<= 16 KB` body cap, `application/json`) verifies the HMAC-SHA256 signature and `exp`, confirms the `jti` delete nonce has not already been consumed (`410` if deleted/expired, `403` if invalid), and returns minimized non-PII milestone checkmarks (`{ status: "ok", milestones: [{ step, dueIso, updatedAt }] }`) WITHOUT burning the single-use `jti` delete nonce and WITHOUT echoing raw `anonId`.
- `POST /api/notes/delete` retains strict single-use `jti` consumption (`200` first use, `410` replay/expired, `403` invalid, `400` malformed/raw `anonId`, `Cache-Control: no-store`).

## 6. Cloud Run Health Route & Production Edge Architecture (Rulings S3-4, S3-8)

- Canonical Cloud Run authenticated health endpoint is `GET /v1/health` (returning `401` unauthenticated, `200 {"status":"ok","ner_loaded":true}` with `X-Redactor-Token`; `GET /healthz` remains a local Docker alias only because Cloud Run GFE reserves `/healthz`).
- Production `beaconstep-redactor-prod` runs on GCP Cloud Run `us-west1` (`1 vCPU`, `1 GiB` RAM, `--min-instances=0`, `--max-instances=2`, `--concurrency=25`, TCP `8080` probe, distinct Secret Manager secret `redactor-auth-token-prod`), pre-warmed on call connect via `ctx.waitUntil` (`30000 ms` timeout).
- Scheduled PII-free health and quota alerts run strictly via GitHub Actions opening/updating sanitized GitHub Issues (zero external private webhooks, zero laptop dependency).

## 7. Rollback & Exit Criteria

- All D1 changes (`0002_quota_counters.sql`) are strictly expand-only so Worker rollbacks to prior immutable Git SHAs never fail.
- Live `beaconstep.org` production deployments require manual reviewer approval on GitHub Environment `production` (`main` branch only) and pre-migration `wrangler d1 export`.
