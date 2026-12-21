# BeaconStep Production Bootstrap & Rollback Guide (`beaconstep.org`)

All ongoing production deployments to `https://beaconstep.org` and `beaconstep-redactor-prod` run strictly from merged `main` commits through `.github/workflows/deploy-production.yml` with manual Required Reviewer approval on GitHub Environment `production`.

## 1. Cost & Safety Guardrails (`$0` Pre-Pilot Cap)

- **Cloudflare Workers Free + D1 Free:** `[observability] enabled = false`, zero Logpush jobs, isolated production D1 `beaconstep-milestones` (`a475e640-2e4c-4443-95d1-05cf21312688`, WNAM).
- **GCP Cloud Run Always Free (`us-west1`):** `beaconstep-redactor-prod` runs at `--min-instances=0 --max-instances=2 --cpu=1 --memory=1Gi --concurrency=25` with TCP `8080` startup/liveness probes, authenticated `/v1/health` pre-warming, and a `$1`/`$5` GCP Billing Budget Alert covering both staging and production.
- **Public Voice Gate (Ruling S3-4):** Production defaults to `STATIC_IVR_ONLY = "true"` in `wrangler.toml` so `https://beaconstep.org` serves the full bilingual companion website immediately while holding live public AI voice callers until `#65` (501(c)(3) / fiscal sponsor shield) clears.
- **Monitoring (Ruling S3-8):** `.github/workflows/monitor-health.yml` runs every 6 hours and opens or resolves a sanitized GitHub Issue on symptom breach with zero private webhooks and zero laptop dependency.

## 2. Production Secrets & Environment Parity

Verify these distinct production secrets (zero reuse from staging):

- **GCP Secret Manager (`beaconstep` project):** `redactor-auth-token-prod` granted `roles/secretmanager.secretAccessor` to `beaconstep-redactor-rt`.
- **GitHub Environment `production` (Required Reviewer = human owner, `main` only):**
  - Variables: `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_ARTIFACT_REPO`, `GCP_DEPLOYER_SERVICE_ACCOUNT`, `GCP_RUNTIME_SERVICE_ACCOUNT`, `PRODUCTION_WORKER_URL=https://beaconstep.org`.
  - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `REDACTOR_AUTH_TOKEN`, `DELETE_TOKEN_HMAC_KEY`, `TURN_STATE_HMAC_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`.
- **Cloudflare Worker (`beaconstep-pilot` default production environment):** Load runtime secrets via `npx wrangler secret put <NAME>` (distinct values from `--env staging`): `REDACTOR_BASE_URL`, `REDACTOR_AUTH_TOKEN`, `DELETE_TOKEN_HMAC_KEY`, `ANON_ID_HMAC_KEY`, `TURN_STATE_HMAC_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, and (when `#65` clears) `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`.

## 3. Five-Minute Production Rollback Procedure

```bash
# 1. Roll back Cloudflare Worker on beaconstep.org to previous verified deployment
npx wrangler rollback --yes --message "Production rollback to <prev-git-sha>"

# 2. Roll back beaconstep-redactor-prod to previous immutable Artifact Registry SHA
gcloud run deploy beaconstep-redactor-prod \
  --project="${GCP_PROJECT_ID}" \
  --region=us-west1 \
  --image="us-west1-docker.pkg.dev/${GCP_PROJECT_ID}/${GCP_ARTIFACT_REPO}/beaconstep-redactor:<prev-git-sha>" \
  --platform=managed --port=8080 --cpu=1 --memory=1Gi \
  --min-instances=0 --max-instances=2 --concurrency=25 \
  --allow-unauthenticated \
  --set-secrets="REDACTOR_AUTH_TOKEN=redactor-auth-token-prod:latest"
```

Because all D1 migrations in `migrations/` are strictly expand-only (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN`), Worker rollbacks never require destructive schema reverts.
