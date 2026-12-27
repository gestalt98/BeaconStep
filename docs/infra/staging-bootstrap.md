# BeaconStep One-Time Staging Bootstrap Guide

All ongoing staging deployments run strictly from merged `main` commits through GitHub Actions (`.github/workflows/deploy-staging.yml` and `.github/workflows/build-redactor.yml`). Manual laptop deploys are prohibited after this one-time infrastructure bootstrap.

## 1. Cost Guardrails ($0 Pre-Pilot Cap)

- Cloudflare Workers Free and D1 Free (`[env.staging.observability] enabled = false`, zero paid add-ons).
- GCP Cloud Run Always Free tier in `us-west1` (`--min-instances=0 --max-instances=2 --cpu=1 --memory=1Gi --concurrency=25`).
- Set a GCP Billing Budget Alert at `$1` (50% warning) and `$5` (100% hard alert) BEFORE deploying Cloud Run.

## 2. Cloudflare Staging Bootstrap (One-Time)

1. **Create the isolated staging D1 database:**
   ```bash
   npx wrangler d1 create beaconstep-milestones-staging
   ```
   Copy the returned `database_id` into `[[env.staging.d1_databases]]` in `wrangler.toml` and merge via a normal pull request to `main`. Never reuse the production `database_id`.

2. **Provision canonical Worker staging secrets:**
   Run `npx wrangler secret put <NAME> --env staging` for each required runtime secret (never commit plaintext values and always use `REDACTOR_AUTH_TOKEN`, never `REDACTOR_TOKEN`):
   - `REDACTOR_BASE_URL` (Cloud Run staging URL from Section 3)
   - `REDACTOR_AUTH_TOKEN` (32+ byte random hex token matching Cloud Run Secret Manager)
   - `DELETE_TOKEN_HMAC_KEY` (32+ byte random hex key)
   - `ANON_ID_HMAC_KEY` (32+ byte random hex key)
   - `TURN_STATE_HMAC_KEY` (32+ byte random hex key)
   - `WEB_SESSION_HMAC_KEY` (32+ byte random hex key; MUST be distinct from all other HMAC keys and provisioned BEFORE deploying Unified Auth `#157`)
   - `TWILIO_ACCOUNT_SID` (staging sandbox or test credentials)
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_FROM_NUMBER`
   - `DEEPGRAM_API_KEY` (optional until voice streaming test)
   - `GEMINI_API_KEY` (free-tier key for controlled `LIVE_SMOKE=true` only)
   - `GROQ_API_KEY` (free-tier fallback key for controlled `LIVE_SMOKE=true` only)

3. **Configure GitHub Environment `staging`:**
   In GitHub Settings -> Environments -> `staging`, configure:
   - Secret `CLOUDFLARE_API_TOKEN` (least-privilege token scoped strictly to Workers Scripts Edit + D1 Edit)
   - Secret `CLOUDFLARE_ACCOUNT_ID`
   - Variable `STAGING_WORKER_URL` (e.g., `https://pilot.<subdomain>.workers.dev`)

   > **Worker Rename Cutover Note (`#87`):** Cloudflare Worker secrets do not auto-copy when a Worker is renamed (for example, from `beaconstep-pilot-staging` to `pilot`). Before retiring the old Worker, run `npx wrangler secret put <NAME> --env staging` for each secret in Step 2, update `STAGING_WORKER_URL` in GitHub Environment `staging` (and repo variable if used by `monitor-health.yml`), and point any staging Twilio webhook to `https://pilot.<subdomain>.workers.dev/webhooks/inbound` so `PUBLIC_ORIGIN` HMAC verification matches.

4. **Trigger CI staging deploy:**
   Open GitHub Actions -> **Deploy Staging (Cloudflare Workers + D1)** -> Run workflow from `main`.

## 3. GCP Cloud Run Redactor Bootstrap (One-Time)

Complete these steps in GCP (`us-west1`) before running `.github/workflows/build-redactor.yml`:

1. Create a `$1` / `$5` GCP Billing Budget Alert on the project.
2. Enable `run.googleapis.com`, `artifactregistry.googleapis.com`, and `secretmanager.googleapis.com`.
3. Create an Artifact Registry Docker repository in `us-west1`:
   ```bash
   gcloud artifacts repositories create beaconstep \
     --repository-format=docker \
     --location=us-west1 \
     --description="BeaconStep immutable container images"
   ```
4. Store `REDACTOR_AUTH_TOKEN` in GCP Secret Manager (`redactor-auth-token`) and grant the Cloud Run runtime service account `roles/secretmanager.secretAccessor`.
5. Configure Workload Identity Federation (recommended) or a least-privilege deployer service account in GitHub Environment `staging`:
   - Variable `GCP_PROJECT_ID`
   - Variable `GCP_REGION` (`us-west1`)
   - Variable `GCP_ARTIFACT_REPO` (`beaconstep`)
   - Secret `GCP_WORKLOAD_IDENTITY_PROVIDER` and Secret `GCP_DEPLOYER_SERVICE_ACCOUNT` (or `GCP_SA_KEY_JSON` fallback if WIF is not yet enabled)
   - Secret `REDACTOR_AUTH_TOKEN` (used strictly for authenticated post-deploy `/v1/health` smoke check; never echoed; `/healthz` remains a local Docker alias only)

## 4. Post-Bootstrap Verification Checklist

- [ ] Cloudflare staging `/`, `/steps`, `/notes`, `/privacy`, `/terms`, `/help`, `/how-it-works`, `/about`, `/styles/base.css`, `/scripts/companion.js`, `/assets/brand/beaconstep-mark-180.png`, `/ivr/static` pass automated workflow verification.
- [ ] Synthetic `POST /api/notes/delete` passes once (`200`), rejects invalid token (`403`), and rejects replay (`410`) with `Cache-Control: no-store`.
- [ ] Cloud Run TCP `8080` startup/liveness probe passes; unauthenticated `/v1/health` and `/v1/redact` return `401`; `/openapi.json` returns `404`; authenticated `GET /v1/health` returns `200 {"status":"ok","ner_loaded":true}` (note: `/healthz` is reserved by Cloud Run GFE and remains a local Docker alias only).
- [ ] Measured Cloud Run EN+ES cold-start fits inside the 30 to 45 s Script A/B greeting window.
