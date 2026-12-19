# ADR-001 Addendum v2: Sprint 2 Staging Architecture, Probe Auth, and Quota Persistence

- **Date:** December 19, 2026
- **Status:** ACCEPTED (Sprint 2 v1.0 Locked)
- **Owners:** `beaconstep-architect`, `lead-swe`, `beaconstep-devops-deploy`, `beaconstep-privacy-security`
- **Extends:** `docs/adr/adr-001-sprint1-quota-policy.md`

---

## 1. Isolated `[env.staging]` & Workers Static Assets (Ruling S2-1)

- `wrangler.toml` enables `compatibility_flags = ["nodejs_compat"]` so `node:crypto` and `Buffer` calls inside `src/routes/notes-delete.ts`, `src/security/webhook-auth.ts`, and `src/adapters/telephony/twilio-adapter.ts` execute cleanly on Cloudflare Workers.
- Static companion pages and assets live under `./web` and are bound via `[assets] directory = "./web"` (`binding = "ASSETS"`), keeping Worker isolate memory well below the 128 MB / 10 ms Free-tier ceiling.
- Staging deploys exclusively to `[env.staging]` (`beaconstep-pilot-staging` + dedicated D1 database `beaconstep-milestones-staging`) via SHA-pinned GitHub Actions, isolating staging traffic and synthetic tests from production `beaconstep.org`.

## 2. Cloud Run Probe Contract & Dual-Language NER (Rulings S2-5, S2-7)

- Cloud Run (`us-west1`, `1 vCPU`, `1 GiB` RAM, `--min-instances=0`, `--max-instances=2`, `--concurrency=25`) pulls immutable `<git-sha>` images from **GCP Artifact Registry** (`us-west1-docker.pkg.dev/...`), because Cloud Run cannot pull directly from `ghcr.io`.
- Startup and liveness probes use **TCP port `8080`**. Because `services/redactor/app.py` instantiates `PresidioSpacyEngine()` synchronously before uvicorn binds port `8080`, TCP `8080` verifies both `en_core_web_sm` and `es_core_news_sm` initialized without exposing any unauthenticated HTTP surface or placing `REDACTOR_AUTH_TOKEN` in GCP probe YAML.
- `GET /healthz` remains strictly authenticated via `X-Redactor-Token` for Worker call-connect pre-warming (`ctx.waitUntil` with `30000 ms` timeout) and post-deploy smoke verification. FastAPI sets `docs_url=None, redoc_url=None, openapi_url=None`.

## 3. Ephemeral vs. Persistent `QuotaGovernor` State

- In Sprint 2 staging, `src/core/quota-governor.ts` tracks request counts in isolate memory. This is sufficient for bounded manual staging smoke runs (`LIVE_SMOKE=true npm run smoke:live`, hard-capped at `<= 5` prompts) and offline chaos tests.
- **Pre-Pilot Requirement (Sprint 3):** Before admitting live public or 20-participant pilot callers across multiple Cloudflare edge POPs, add an expand-only D1 migration (`migrations/0002_quota_counters.sql`) backing daily quota counters in D1 so 50%/80%/95% thresholds remain globally consistent across Worker cold starts.
