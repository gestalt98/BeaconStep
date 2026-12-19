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
| **Cloudflare Workers + D1 (`wrangler.toml`)** | `local` | `[observability] enabled = false`; D1 schema (`0001_milestones.sql`) stores minimized milestones and single-use delete token `jti` nonces only (zero transcripts, names, SSNs, or phone numbers); Worker logs emit `{ cid, stage, status, ms }` only. | Enforce `Cache-Control: no-store` on `/api/notes/delete` and strict `Content-Security-Policy: script-src 'self'` across companion pages. |
| **Enterprise ZDR (`aws_bedrock_zdr`, `vertex_ai_zdr`)** | `zdr` | Hard-disabled (`enabled: false`, `active: false`) in `config/quota-limits.json` and `config/zdr-providers.example.json`. | Remains disabled until written nonprofit/Model A credit confirmation is logged under held Issue `#7`. |
