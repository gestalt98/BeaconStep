# BeaconStep 5-Minute Rollback Runbook: Static IVR + Immutable Releases

Goal: Recover caller service within 5 minutes during an AI, redactor, quota, or deployment incident **without dropping the BeaconStep pilot inbound number (`[PILOT_INBOUND_DID]`)** and **without logging caller PII**.

> **Operational Safety Rule (Ruling S2-2):** `[PILOT_INBOUND_DID]` is the BeaconStep-controlled voice line. NEVER place rollback or synthetic test calls to Legal Aid of Sonoma County human intake numbers (`(707) 542-1290`, `(707) 843-4432`, or `(707) 340-5610`).

## 1. Alert Thresholds (Trigger Criteria)

| Signal | Warning Threshold | Critical / Rollback Trigger | Action |
| --- | --- | --- | --- |
| LLM Free-Tier Quota (Gemini / Groq) | `50%` (`WARN_50`), `80%` (`WARN_80_COMPACT`) | `>= 95%` (`HARD_STOP_95`) | Switch to compact prompts at 80%; cut over to static IVR at 95% |
| Infra & Telephony Quota (Twilio, LiveKit, Workers, D1) | `70%` (`INFRA_ALERT_70`) | `>= 95%` (`HARD_STOP_95`) | Notify operator at 70%; switch to static IVR + SMS guide at 95% |
| Presidio Fail-Closed Rate | `> 0.5%` of `/v1/redact` calls | `>= 2.0%` of `/v1/redact` calls | Inspect `/v1/health`; roll back redactor image or cut over to static IVR |
| Voice Turn Latency (p95) | `> 1.8 s` sustained 5 min | `> 2.2 s` sustained 5 min | Check pre-warm `/v1/health` and upstream LLM; cut over if sustained |
| HTTP 5xx / Call-Setup Failure Rate | `> 1.0%` over 5 min | `> 3.0%` or 3 consecutive synthetic call failures | Immediate single-step rollback to static IVR |

## 2. Five-Minute Single-Step Rollback to Static IVR (Keep Phone Number Active)

Execute these steps in order. The BeaconStep inbound line stays active throughout; callers hear bilingual EN/ES static guidance and receive the written guide link (`https://beaconstep.org/steps`).

> **Sprint 2 Scope Boundary (Issue `#7` Held):** In Sprint 2 staging, steps 1 to 3 are rehearsed via immutable Cloudflare Worker and GCP Cloud Run SHA rollback plus live HTTP/TwiML verification of staging `/ivr/static`, `/ivr/static/dtmf`, `/steps`, `/notes`, and `/privacy`. Live PSTN carrier webhook cutover and US A2P 10DLC / Toll-Free SMS verification (5 to 15 business day carrier lead time) execute under Issue `#7` once carrier credits are unlocked.

1. **Minute 0-1 (Flip Call Routing to Static IVR):**
   - In Twilio Console -> Phone Numbers -> `[PILOT_INBOUND_DID]` -> Voice Configuration, switch the primary webhook URL from the live voice-AI endpoint (`/webhooks/inbound`) to the pre-deployed zero-AI static TwiML IVR endpoint (`https://beaconstep.org/ivr/static`), or swap to the standby telephony config per manual config-swap policy.
   - Keep the Fallback URL pointing to the static TwiML bin so active calls never disconnect.
2. **Minute 1-2 (Confirm Static IVR TwiML + Written Guide Route):**
   - On staging (Sprint 2), verify `/ivr/static` and `/ivr/static/dtmf` over HTTPS (confirm HTTP `200`, valid EN/ES `<Gather>` DTMF branches `1` English, `2` Espanol, `0` Legal Aid intake info, and zero `<Record>` tags):
     ```bash
     curl -fsS "${STAGING_WORKER_URL}/ivr/static"
     curl -fsS -X POST -d "Digits=1" "${STAGING_WORKER_URL}/ivr/static/dtmf"
     curl -fsS -X POST -d "Digits=2" "${STAGING_WORKER_URL}/ivr/static/dtmf"
     ```
   - Once Issue `#7` provisions `[PILOT_INBOUND_DID]`, place one test call to `[PILOT_INBOUND_DID]` (never to Legal Aid of Sonoma County) and verify bilingual DTMF + SMS delivery of `https://beaconstep.org/steps`.
3. **Minute 2-3 (Verify Companion Web Routes & Security Headers):**
   - Confirm HTTP `200` and strict `script-src 'self'` CSP on `/steps`, `/notes`, `/privacy`, and immutable caching on `/assets/brand/beaconstep-mark-180.png`:
     ```bash
     curl -fsSI "${STAGING_WORKER_URL}/steps"
     curl -fsSI "${STAGING_WORKER_URL}/notes"
     curl -fsSI "${STAGING_WORKER_URL}/privacy"
     ```
4. **Minute 3-4 (Record Incident Correlation Window):**
   - Capture UTC start time, failing service name, and status counts from PII-free logs (`{cid, stage, status, ms}` on Worker and `{cid, status, entity_count, ms}` on redactor; never copy transcripts or caller numbers).
5. **Minute 4-5 (Notify Pilot Coordinator):**
   - Post status update confirming `[PILOT_INBOUND_DID]` (or staging `/ivr/static`) is serving bilingual static IVR + written guide (`beaconstep.org/steps`) while root cause is fixed.

## 3. Immutable Image and Worker Rollback by Git SHA

Never roll back using mutable `:latest` tags. Always target the last verified immutable `<prev-git-sha>`.

```bash
# 1. Cloudflare Worker staging rollback to previous deployment version
npx wrangler deployments list --env staging
npx wrangler rollback --env staging --message "Rollback to verified release <prev-git-sha>"

# 2. GCP Cloud Run Presidio redactor rollback by immutable Artifact Registry Git SHA image
gcloud run deploy beaconstep-redactor-staging \
  --project="${GCP_PROJECT_ID}" \
  --region=us-west1 \
  --image="us-west1-docker.pkg.dev/${GCP_PROJECT_ID}/${GCP_ARTIFACT_REPO}/beaconstep-redactor:<prev-git-sha>" \
  --platform=managed \
  --port=8080 \
  --cpu=1 \
  --memory=1Gi \
  --min-instances=0 \
  --max-instances=2 \
  --concurrency=25 \
  --allow-unauthenticated \
  --set-secrets="REDACTOR_AUTH_TOKEN=redactor-auth-token:latest"
```

Verify recovery before restoring live AI call routing:
- Cloud Run TCP `8080` startup/liveness probe passes; unauthenticated `GET /v1/health` and `POST /v1/redact` return `401`; `GET /openapi.json` returns `404` (`/healthz` remains a local Docker alias only).
- Authenticated `GET /v1/health` on redactor returns HTTP `200` with `{"status":"ok","ner_loaded":true}`.
- `node scripts/check-quota-health.mjs --fixture <current-snapshot.json>` exits `0`.

## 4. Expand-and-Contract D1 Migration Rollback

All D1 schema changes in `migrations/` MUST follow expand-and-contract so a code rollback never breaks the database:

1. **Expand phase:** Only add nullable columns, new tables, or new indexes (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN`). Never drop or rename columns used by the previous Worker release.
2. **Pre-migration export:** Before applying a production migration, export minimized milestone data:
   ```bash
   npx wrangler d1 export beaconstep-milestones --remote --output backup-pre-migration.sql
   ```
3. **Rollback action:** Roll back the Worker code to `<prev-git-sha>` first. Because expand-phase schemas remain backward-compatible, no destructive `DROP` is required during an incident.
4. **Contract phase:** Drop deprecated columns only in a subsequent release after 7 days of stable traffic.

## 5. Pre-Pilot Staging Rollback Rehearsal Gate

Pilot onboarding is blocked until all checks pass on staging and are logged with UTC timestamps and immutable Git SHAs:

- [x] Rehearsed Worker `wrangler rollback --env staging` and Cloud Run Artifact Registry rollback to `<prev-git-sha>` in `<= 5 minutes` (`25 seconds`, Run `50595092703`).
- [x] Verified live staging `/ivr/static` and `/ivr/static/dtmf` return bilingual EN/ES TwiML with zero `<Record>` tags and `/steps`, `/notes`, `/privacy` return HTTP `200`.
- [x] Verified roll-forward to `<curr-git-sha>` restores normal staging routing cleanly (`2026-12-20T07:13:16Z`).
- [x] Verified live Cloud Run staging cold-start and authenticated `GET /v1/health` (with `en_core_web_sm` + `es_core_news_sm`, `1.88 s` container init) complete inside the 30 to 45 s greeting window while `/v1/redact` maintains its strict 400 ms fail-closed timeout (`156 ms` EN, `91.5 ms` ES).
- [x] Verified `node scripts/check-quota-health.mjs` exits `0` on `quota-ok.json`, warns and exits `0` on `quota-80.json`, and exits `1` on `quota-95.json`.
- [x] Audited rehearsal logs to confirm zero phone numbers, names, transcripts, or secrets appeared.
- [ ] (Tracked under held Issue `#7`) Live PSTN carrier cutover on `[PILOT_INBOUND_DID]` and US A2P 10DLC / Toll-Free SMS delivery verified once carrier credits unlock.

## 6. Recorded Staging Rehearsal Log

| Field | Value |
| --- | --- |
| Status | `PASSED (Run 50595092703, 2026-12-20)` |
| Previous Verified Git SHA (`<prev-git-sha>`) | `2e5acaf9699f4b028e019a84f6b2f377e98e8851` |
| Target Release Git SHA (`<curr-git-sha>`) | `217f3048c579ae0195776ceac6ac9a3180e22da3` |
| Rollback Start (UTC) | `2026-12-20T07:12:29Z` |
| Rollback Verified (UTC) | `2026-12-20T07:12:54Z` |
| Total Elapsed Time | `25 seconds (SLA <= 5 minutes)` |
| Roll-Forward Verified (UTC) | `2026-12-20T07:13:16Z` |
| Offline Container Cold-Init Baseline (Run `50592394475`) | `1879.8 ms` (`en_redact_ms=26.4`, `es_redact_ms=101.7`, `--network=none`, ASGI verified) |
| Live Cloud Run Staging Verification (Run `50595092703`) | `unauth=401`, `openapi=404`, `auth /v1/health=200 ner_loaded:true`, `EN=156 ms`, `ES=91.5 ms` |
| Log Hygiene Audit | `PASS (zero PII or secrets)` |

## 7. Sprint 4 Instant Kill Switches & Explicit Version Rollback

When rolling back a Worker release on Cloudflare Workers, always inspect `wrangler deployments list` and target an explicit `<version-id>` so secret updates do not create an ambiguous rollback target:

```bash
# List recent Worker versions and roll back to an explicit version ID
npx wrangler deployments list
npx wrangler rollback <version-id> --message "Rollback to verified Sprint 4 release"
```

Sprint 4 also provides instant, zero-code kill switches via `wrangler.toml` `[vars]` or Worker secrets:

| Control | Safe Default / Kill-Switch Value | Effect |
| --- | --- | --- |
| `STATIC_IVR_ONLY` | `"true"` | Holds all public inbound callers on zero-AI bilingual static IVR while still permitting invite-only `*` DTMF PIN testers if `INVITE_PINS_ENC` is set. |
| `INVITE_PINS_ENC` | `wrangler secret delete INVITE_PINS_ENC` | Immediately disables quiet `*` PIN access across all isolates without redeploying code. |
| `WARM_HANDOFF_ENABLED` | `"false"` | Immediately routes Press 0 to the read-only Legal Aid of Sonoma County intake directory instead of `<Dial timeout="18">`. |
| `SMS_ENABLED` | `"false"` | Immediately suppresses outbound Welcome and `/notes#c=` Summary SMS while preserving spoken `beaconstep.org/steps` guidance. |
| `LLM_PRIMARY_PROVIDER` | `"gemini_free"` | Instant failover toggle if Groq Free experiences sustained outage; reverts primary inference to `gemini-3.1-flash-lite`. |
