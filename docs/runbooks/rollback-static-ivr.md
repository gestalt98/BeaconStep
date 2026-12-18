# BeaconStep 5-Minute Rollback Runbook: Static IVR + Immutable Releases

Goal: Recover caller service within 5 minutes during an AI, redactor, quota, or deployment incident **without dropping the pilot phone number (`[insert verified intake number]`)** and **without logging caller PII**.

## 1. Alert Thresholds (Trigger Criteria)

| Signal | Warning Threshold | Critical / Rollback Trigger | Action |
| --- | --- | --- | --- |
| LLM Free-Tier Quota (Gemini / Groq) | `50%` (`WARN_50`), `80%` (`WARN_80_COMPACT`) | `>= 95%` (`HARD_STOP_95`) | Switch to compact prompts at 80%; cut over to static IVR at 95% |
| Infra & Telephony Quota (Twilio, LiveKit, Workers, D1) | `70%` (`INFRA_ALERT_70`) | `>= 95%` (`HARD_STOP_95`) | Notify operator at 70%; switch to static IVR + SMS guide at 95% |
| Presidio Fail-Closed Rate | `> 0.5%` of `/v1/redact` calls | `>= 2.0%` of `/v1/redact` calls | Inspect `/healthz`; roll back redactor image or cut over to static IVR |
| Voice Turn Latency (p95) | `> 1.8 s` sustained 5 min | `> 2.2 s` sustained 5 min | Check pre-warm `/healthz` and upstream LLM; cut over if sustained |
| HTTP 5xx / Call-Setup Failure Rate | `> 1.0%` over 5 min | `> 3.0%` or 3 consecutive synthetic call failures | Immediate single-step rollback to static IVR |

## 2. Five-Minute Single-Step Rollback to Static IVR (Keep Phone Number Active)

Execute these steps in order. The inbound phone number stays active throughout; callers hear bilingual EN/ES static guidance and receive the written guide link (`https://beaconstep.org/steps`).

1. **Minute 0-1 (Flip Call Routing to Static IVR):**
   - In Twilio Console -> Phone Numbers -> `[insert verified intake number]` -> Voice Configuration, switch the primary webhook URL from the live voice-AI endpoint to the pre-deployed static TwiML IVR endpoint (`https://beaconstep.org/ivr/static`), or swap to the standby telephony config per manual config-swap policy.
   - Keep the Fallback URL pointing to the static TwiML bin so active calls never disconnect.
2. **Minute 1-2 (Confirm Static IVR + SMS Written Guide):**
   - Place one test call to `[insert verified intake number]` and verify:
     - Bilingual EN/ES menu plays cleanly with DTMF (`1` English, `2` Espanol, `0` warm handoff / verified intake callback info).
     - SMS follow-up delivers `https://beaconstep.org/steps` (zero AI/LLM dependency).
3. **Minute 2-3 (Verify Companion Web Route):**
   - Run `curl -fsSI https://beaconstep.org/steps` and confirm HTTP `200` and `beaconstep.org/notes` remains accessible.
4. **Minute 3-4 (Record Incident Correlation Window):**
   - Capture UTC start time, failing service name, and status counts from PII-free logs (`cid`, `status`, `ms`, `entity_count` only; never copy transcripts or caller numbers).
5. **Minute 4-5 (Notify Pilot Coordinator):**
   - Post status update confirming phone number `[insert verified intake number]` is live on static IVR + written guide (`beaconstep.org/steps`) while root cause is fixed.

## 3. Immutable Image and Worker Rollback by Git SHA

Never roll back using mutable `:latest` tags. Always target the last verified immutable `<prev-git-sha>`.

```bash
# 1. Cloudflare Worker rollback to previous deployment version
npx wrangler deployments list
npx wrangler rollback --message "Rollback to verified release <prev-git-sha>"

# 2. Cloud Run Presidio redactor rollback by immutable Git SHA image
gcloud run deploy beaconstep-redactor \
  --image "ghcr.io/gestalt98/beaconstep-redactor:<prev-git-sha>" \
  --region us-west1 --min-instances=0 --cpu=1 --memory=1Gi

# 3. Fly.io alternate rollback by immutable Git SHA image
fly deploy --config services/redactor/fly.toml \
  --image "ghcr.io/gestalt98/beaconstep-redactor:<prev-git-sha>"
```

Verify recovery before restoring live AI call routing:
- Authenticated `GET /healthz` on redactor returns HTTP `200` with `{"status":"ok","ner_loaded":true}`.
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

Pilot onboarding is blocked until all checks pass on staging and are logged with date and Git SHA:

- [ ] Rehearsed static IVR cutover in under 5 minutes without dropping the staging phone number.
- [ ] Confirmed caller receives EN/ES DTMF menu and SMS link to `beaconstep.org/steps`.
- [ ] Rehearsed Worker `wrangler rollback` and redactor rollback to a prior immutable `<git-sha>` image.
- [ ] Verified staging cold-start `GET /healthz` completes inside the 30 to 45 s greeting window while `/v1/redact` maintains its strict 400 ms fail-closed timeout.
- [ ] Verified `node scripts/check-quota-health.mjs` exits `0` on `quota-ok.json`, warns and exits `0` on `quota-80.json`, and exits `1` on `quota-95.json`.
- [ ] Audited rollback logs to confirm zero phone numbers, names, transcripts, or secrets appeared.
