# BeaconStep Third-Party SDK & Vendor Telemetry Audit (S2-PRIV-01)

- **Effective Date:** December 19, 2026
- **Owner:** `beaconstep-privacy-security`
- **Scope:** Pre-staging verification before enabling live Deepgram, Twilio, free-tier Gemini/Groq, or Cloud Run Presidio integrations.
- **Runtime Vendor SDK Count:** `0` (`package.json` `dependencies` is empty; all external hops use thin Fetch adapters behind `src/ports/index.ts`).

---

## 1. Per-Integration Telemetry & Retention Controls

| Integration | Retention Tier | Code-Enforced Guardrails | Required Console / Runtime Controls |
| --- | --- | --- | --- |
| **Microsoft Presidio + spaCy (`services/redactor`)** | `local` | FastAPI `docs_url=None`, `redoc_url=None`, `openapi_url=None`; uvicorn `--no-access-log`; allowlisted logs `{ cid, status, entity_count, ms }` only; fails closed HTTP `500` if `en_core_web_sm` or `es_core_news_sm` is unloaded. | Verify zero outbound egress via `docker run --network=none` smoke test in `S2-DEVOPS-05`; Cloud Run uses TCP port `8080` startup/liveness probe while `GET /healthz` stays authenticated via `X-Redactor-Token` (`REDACTOR_AUTH_TOKEN` from Secret Manager). |
| **Deepgram STT & TTS (`deepgram-stt.ts`, `deepgram-tts.ts`)** | `redacted_non_zdr` | Startup constructor guards reject `mipOptOut === false` and `telemetryEnabled === true`; every request appends `mip_opt_out=true`; zero Deepgram SDK installed. | Confirm Deepgram project Model Improvement Program opt-out is enabled in console before live staging calls. |
| **OpenAI-Compatible Free-Tier LLM (`openai-compat-llm.ts`)** | `redacted_non_zdr` | Startup constructor rejects `telemetryEnabled === true`, rejects `retention: "zdr"` (hard-disabled in `$0` pilot), requires `invokedPostRedactionGate: true`, enforces `https://` for non-local hosts, and enforces `QuotaGovernor` 95% hard stop. | Free-tier Gemini (AI Studio) and Groq are NOT enterprise ZDR endpoints; zero unredacted caller text or real PII may ever bypass `HttpRedactionGate`. |
| **Twilio Voice & SMS (`twilio-adapter.ts`)** | `redacted_non_zdr` | Recording strictly omitted/OFF in TwiML; constant-time double-HMAC webhook verification via `src/security/webhook-auth.ts`; zero Twilio SDK installed. | Before live staging calls, confirm in Twilio Console: account-wide call recording disabled, Voice Insights advanced logging disabled, and HTTP request/body redaction enabled. |
| **Cloudflare Workers + D1 (`wrangler.toml`)** | `local` | `[observability] enabled = false`; D1 schema (`0001_milestones.sql` + `0002_quota_counters.sql`) stores minimized milestones, single-use delete token `jti` nonces, SHA-256 webhook replay keys, and daily aggregate quota counters only (zero transcripts, names, SSNs, or raw phone numbers); Worker logs emit `{ cid, stage, status, ms }` only. | Enforce `Cache-Control: no-store` on `/api/notes/summary` and `/api/notes/delete`, strict `Content-Security-Policy: script-src 'self'` across companion pages, and Cloudflare Free 1-rule WAF (`10 req / 10 s` on `/api/*`). |
| **Enterprise ZDR (`aws_bedrock_zdr`, `vertex_ai_zdr`)** | `zdr` | Hard-disabled (`enabled: false`, `active: false`) in `config/quota-limits.json` and `config/zdr-providers.example.json`. | Remains disabled until written nonprofit/Model A credit confirmation is logged under held Issue `#7`. |

---

## 2. Sprint 3 Four-Surface Zero-PII & Zero-Recording Audit (`S3-QA-03`, 2026-12-21)

Verified live across all four runtime surfaces following staging live bilingual PSTN calls and production `beaconstep.org` launch:

| Surface | Audited Live State | Result |
| --- | --- | --- |
| **1. Cloudflare D1 (Staging + Production)** | Staging (`7ec28c50-317f-4959-ad7e-215517e98e0e`): `milestones` = `0` rows, `delete_tokens` = `1` synthetic `jti`, `idempotency_keys` = SHA-256 hashes (`twilio_replay:*`) only, `quota_counters` = `2` aggregate daily counters (`gemini_free`, `groq_free`). Production (`a475e640-2e4c-4443-95d1-05cf21312688`): all 4 tables migrated and at `0` rows, strictly isolated from staging. | `PASS` |
| **2. Cloudflare Edge & Workers (`beaconstep.org` + Staging)** | Zone `beaconstep.org` Logpush jobs = `0`; `beaconstep-pilot` `logpush = false`; `beaconstep-pilot-staging` `logpush = false`; `[observability] enabled = false` in both environments; `15` prod routes active with Full (Strict) TLS, HSTS, strict CSP, and Free WAF `429` verified live on `/api/*`. | `PASS` |
| **3. GCP Cloud Run Redactor (Staging + Production)** | Both `beaconstep-redactor-staging` and `beaconstep-redactor-prod` verified live: unauthenticated `/v1/health` = `401`, `/openapi.json` = `404`, `--no-access-log`, allowlisted JSON logs `{ cid, status, entity_count, ms }` only, zero raw utterance logging. | `PASS` |
| **4. Twilio Telephony & LLM Providers** | Zero `<Record>` tags enforced across all TwiML builders (`buildTurnTwiml`, `buildStaticIvrTwiml`, `buildPressZeroDirectoryTwiml`); Twilio Console account-wide recording OFF, transcription OFF, Voice Insights OFF, HTTP body redaction ON verified in `#59`; Groq Global ZDR enabled (`#61`) with Cloud Run Presidio retained as mandatory defense-in-depth (`telemetryEnabled = false` on Gemini and Groq adapters). | `PASS` |
