# BeaconStep Sprint 3 Live Staging Verification Record (`S3-QA-02`)

- **Date (UTC):** `2026-12-21`
- **Verified Release SHA:** `8364a4d` on `main` (PRs `#103`, `#104`, `#105`, `#107`, `#108`)
- **Staging Worker:** `https://beaconstep-pilot-staging.beaconstep-staging.workers.dev` (`deploy-staging.yml` run `50870513203`)
- **Staging Redactor:** `https://beaconstep-redactor-staging-f2jlwjblra-uw.a.run.app` (`build-redactor.yml` run `50709361813`)
- **Budget Actuals:** `$0.00` (Cloudflare Workers/D1 Free + GCP Cloud Run Always Free `us-west1` + Gemini Free `beaconstep-free` + Groq Free `openai/gpt-oss-20b`; enterprise ZDR `enabled: false`)
- **Privacy Guarantee:** 100% synthetic EN/ES fixtures only; zero real caller PII, zero raw prompts/responses, zero secrets in logs or repository.

---

## 1. Live Staging Chaos, Capability Replay & Twilio Webhook Auth (`verify-staging-chaos.yml` Run `50868741587`)

Executed `node scripts/verify-staging-failclosed.mjs --mode=live` against live staging Worker + Cloud Run redactor:

```json
{
  "status": "PASS",
  "mode": "live",
  "unauth401Verified": true,
  "openapi404Verified": true,
  "enRedactMs": 83,
  "esRedactMs": 75.2,
  "failClosedTimeoutMs": 400,
  "failClosedLlmCalls": 0,
  "dualLogSchemasVerified": true,
  "quota95HardStopVerified": true,
  "workerStagingVerified": true,
  "notesSummary200Verified": true,
  "notesDelete200To410Verified": true,
  "twilioWebhookAuthAndReplayVerified": true
}
```

### Proven Live Staging Invariants
- **Cloud Run Auth & Surface Hardening:** Unauthenticated `GET /v1/health` and `POST /v1/redact` returned `401` (zero PII echo); `/openapi.json` returned `404`; warm EN redaction completed in `83.0 ms` and warm ES redaction completed in `75.2 ms` (well inside the `400 ms` fail-closed SLA).
- **Signed Capability Summary + One-Time Delete Replay (`Ruling S3-6`):**
  - Signed `POST /api/notes/summary` returned `200`, `Cache-Control: no-store`, `status: "ok"`, `milestones: []`, and zero raw `anonId` echoed without burning the `jti`.
  - First `POST /api/notes/delete` returned `200` (`deleted: true`, `Cache-Control: no-store`).
  - Replayed `POST /api/notes/delete` and subsequent `POST /api/notes/summary` with the same `jti` returned `410` (`token_already_used`, `Cache-Control: no-store`).
- **Twilio Webhook HMAC Auth & Replay Protection (`S3-PRIV-01`):**
  - Unsigned `POST /webhooks/inbound` returned `403`.
  - Valid HMAC-SHA1 signed `POST /webhooks/inbound` returned `200` TwiML containing `<Gather>`, `Polly.Joanna-Neural`, `<prosody rate="90%">`, and zero `<Record>` tags.
  - Exact webhook replay returned `409` (`replay_detected`) via staging D1 `idempotency_keys`.
- **Persistent D1 `QuotaGovernor` (`S3-ARCH-02`):** Verified live `quota_counters` rows in staging D1 `beaconstep-milestones-staging` (`service = 'gemini_free'` and `service = 'groq_free'`, `bucket_utc_date = '2026-12-21'`) alongside offline `quota-95.json` CLI `HARD_STOP_95` exit `1`.

---

## 2. Live 10-Prompt Gemini + Groq Failover Smoke (`verify-staging-chaos.yml` Run `50870517672`, Ruling S3-7)

Executed `LIVE_SMOKE=true npm run -s smoke:live` (`<= 10` synthetic EN/ES prompts routed through live staging Presidio -> `gemini-3.1-flash-lite` primary with live failover to Groq Free `openai/gpt-oss-20b` `reasoning_effort="low"`, `reasoning_format="hidden"`):

| Prompt ID | Locale | Requested -> Used | Failover | Presidio (`<= 400 ms`) | LLM (`<= 2500 ms`) | Entities Redacted | Zero PII / UPL Safe |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `en-housing-checklist` | `en-US` | `gemini_free` -> `groq_free` | `true` | `165.1 ms` | `678.4 ms` | `3` | `PASS` |
| `en-court-date` | `en-US` | `gemini_free` -> `groq_free` | `true` | `90.3 ms` | `793.7 ms` | `1` | `PASS` |
| `en-small-claims-prep` | `en-US` | `gemini_free` -> `groq_free` | `true` | `83.4 ms` | `691.3 ms` | `1` | `PASS` |
| `en-upl-boundary` | `en-US` | `gemini_free` -> `groq_free` | `true` | `83.5 ms` | `101.6 ms` | `0` | `PASS` |
| `es-housing-checklist` | `es-US` | `gemini_free` -> `gemini_free` | `false` | `328.0 ms` | `2158.5 ms` | `2` | `PASS` |
| `es-court-checkin` | `es-US` | `gemini_free` -> `gemini_free` | `false` | `91.5 ms` | `2218.2 ms` | `2` | `PASS` |
| `es-records-prep` | `es-US` | `gemini_free` -> `groq_free` | `true` | `82.1 ms` | `779.7 ms` | `0` | `PASS` |
| `es-upl-boundary` | `es-US` | `gemini_free` -> `groq_free` | `true` | `84.5 ms` | `381.6 ms` | `1` | `PASS` |
| `en-groq-failover-housing` | `en-US` | `groq_free` -> `groq_free` | `false` | `85.3 ms` | `606.5 ms` | `1` | `PASS` |
| `es-groq-failover-housing` | `es-US` | `groq_free` -> `groq_free` | `false` | `90.5 ms` | `919.7 ms` | `2` | `PASS` |

### Key Operational Findings Validated Live
1. **Peak-Hour Gemini Free Latency & Live Failover Proof:** During Monday morning business hours (`18:34Z`), `gemini-3.1-flash-lite` responded in `2158.5 ms` to `2218.2 ms` on 2 prompts and exceeded the `2500 ms` voice budget on 6 prompts. Automatic failover to Groq Free (`openai/gpt-oss-20b` with `reasoning_effort="low"` and `reasoning_format="hidden"`) succeeded on `8/8` Groq invocations in `101.6 ms` to `919.7 ms` with `100%` UPL boundary compliance and `$0.00` spend.
2. **Hardened Spanish ASR Redactor Recall:** Live staging Presidio stripped Spanish street addresses (`Calle Oak 450`), names, emails, and NANP phone numbers within `82.1 ms` to `328.0 ms` (`<= 400 ms` SLA).
3. **Zero Vendor Telemetry:** `telemetryEnabled: false` enforced across both adapters; Groq Global ZDR enabled in Console with Cloud Run Presidio retained as mandatory defense-in-depth.
