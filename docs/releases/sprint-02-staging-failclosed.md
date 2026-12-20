# BeaconStep Sprint 2 Live Staging Fail-Closed & Rollback Verification Record

- **Date (UTC):** `2026-12-20`
- **Verified Release SHA:** `217f3048c579ae0195776ceac6ac9a3180e22da3`
- **Previous Verified SHA:** `2e5acaf9699f4b028e019a84f6b2f377e98e8851`
- **Budget Actuals:** `$0` (Cloudflare Workers/D1 Free + GCP Cloud Run Always Free `us-west1`, `$1`/`$5` GCP budget alert active, `0` live LLM calls)
- **Privacy Guarantee:** 100% synthetic EN/ES fixtures only; zero real caller PII, zero raw transcripts, zero secrets in logs or repository.

---

## 1. Live Staging Endpoints Verified via CI/CD

| Component | Staging Endpoint | Deployment Run | Result |
| --- | --- | --- | --- |
| GCP Cloud Run Redactor (`us-west1`, `1 vCPU`, `1 GiB`, `min=0`, `max=2`, TCP `8080` probe) | `https://beaconstep-redactor-staging-f2jlwjblra-uw.a.run.app` | `50592394475` (`2e5acaf`), `50594765623` (`217f304`) | `PASS` |
| Cloudflare Workers + D1 (`beaconstep-pilot-staging`, `beaconstep-milestones-staging`) | `https://beaconstep-pilot-staging.beaconstep-staging.workers.dev` | `50594290827` (`2e5acaf`), `50594763416` (`217f304`) | `PASS` |

---

## 2. Live Fail-Closed Chaos, Dual Log Schema & Quota-95 Results (`S2-QA-02`, Run `50595092703`)

Executed `node scripts/verify-staging-failclosed.mjs --mode=live` via `.github/workflows/verify-staging-chaos.yml` against both live staging services:

```json
{
  "status": "PASS",
  "mode": "live",
  "unauth401Verified": true,
  "openapi404Verified": true,
  "enRedactMs": 156,
  "esRedactMs": 91.5,
  "failClosedTimeoutMs": 401,
  "failClosedLlmCalls": 0,
  "dualLogSchemasVerified": true,
  "quota95HardStopVerified": true,
  "workerStagingVerified": true
}
```

### Summary of Proven Invariants
- **Auth & Surface Hardening:** Unauthenticated `GET /v1/health` returned `401`, unauthenticated `POST /v1/redact` returned `401` with zero synthetic PII echo, and `GET /openapi.json` returned `404` (`openapi_url=None`).
- **Dual-Language EN+ES Performance:** Live Cloud Run warm EN redaction completed in `156 ms` and ES redaction completed in `91.5 ms` (both well inside the `400 ms` fail-closed SLA). Offline `--network=none` container dual-model init (`en_core_web_sm` + `es_core_news_sm`) measured `1879.8 ms` (`1.88 s`), well inside the 30 to 45 s Script A/B greeting window.
- **Fail-Closed Timeout:** Simulated `> 400 ms` hang aborted at `401 ms` with `0` LLM calls and fail-closed fallback.
- **Dual Allowlisted Log Schemas:** Verified `{cid, stage, status, ms}` (Worker/TurnHandler) and `{cid, status, entity_count, ms}` (Python redactor) with zero raw PII or secrets.
- **Quota Hard-Stop (95%):** Low-threshold `QuotaGovernor` (`dailyLimit=20`, stopping before 19th request at 95%) and `node scripts/check-quota-health.mjs --fixture tests/fixtures/quota-95.json` (exit `1`, `HARD_STOP_95`) both passed with `$0` real API burn.
- **Live Worker Edge & Delete Headers:** Verified `302` `/` -> `/steps`, `200` + strict `script-src 'self'` CSP on `/steps`, `/notes`, `/privacy`, `/styles/base.css`, `/scripts/companion.js`, immutable `Cache-Control: public, max-age=31536000, immutable` on `/assets/brand/beaconstep-mark-180.png`, bilingual zero-recording TwiML on `/ivr/static` + `/ivr/static/dtmf`, and `400`/`403` with `Cache-Control: no-store` on `POST /api/notes/delete`.

---

## 3. Five-Minute Immutable SHA Rollback & Roll-Forward Rehearsal (`S2-DEVOPS-06`, Run `50595092703`)

| Field | Recorded Value |
| --- | --- |
| Previous Verified Git SHA (`<prev-git-sha>`) | `2e5acaf9699f4b028e019a84f6b2f377e98e8851` |
| Target Release Git SHA (`<curr-git-sha>`) | `217f3048c579ae0195776ceac6ac9a3180e22da3` |
| Rollback Start (UTC) | `2026-12-20T07:12:29Z` |
| Rollback Verified (UTC) | `2026-12-20T07:12:54Z` |
| Total Rollback Elapsed Time | **`25 seconds`** (SLA `<= 300 seconds` / 5 minutes) |
| Roll-Forward Verified (UTC) | `2026-12-20T07:13:16Z` (`22 seconds`) |
| Post-Rollback Live Checks | `/ivr/static` (`200`, zero `<Record>`), `/steps`, `/notes`, `/privacy` (`200`), unauth `/v1/health` (`401`), auth `/v1/health` (`200`, `ner_loaded:true`) |
| Log Hygiene Audit | `PASS` (zero phone numbers, caller names, transcripts, or secrets) |
