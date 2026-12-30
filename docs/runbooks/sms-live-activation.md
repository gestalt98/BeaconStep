# Runbook: Live SMS Activation & Rollback (`S8-SMS-02`, `#246`, `Ruling S8-1`)

**Goal:** Safely activate `SMS_ENABLED="true"` on staging (`pilot`) and production (`beaconstep.org`) once Twilio A2P 10DLC / Toll-Free vetting (`#60`) is approved, without committing phone numbers to public git and with a 1-minute `SMS_ENABLED="false"` kill switch.

---

## 1. Prerequisites (Fail-Closed Gates)
1. **Carrier Approval (`#60`):** Twilio Console shows Brand + Campaign status **Approved** (no `Twilio 30034` carrier blocks).
2. **TCR Public Pages Live (`S8-SMS-01`, `#245`):** `https://beaconstep.org/sms`, `/terms`, and `/privacy` (EN/ES) are live with program name, frequency, rates, `STOP`/`HELP`, `help@beaconstep.org`, exact `<= 160` GSM-7 sample texts, and non-sharing clause.
3. **Runtime Secret Hygiene (`Ruling S8-1`):** `PILOT_INBOUND_DID` is NOT present in `wrangler.toml` `[vars]`. Both `PILOT_INBOUND_DID` and `TWILIO_FROM_NUMBER` are provisioned as Cloudflare Worker runtime secrets.
4. **Closed-Pilot Voice Posture:** Keep `STATIC_IVR_ONLY="true"` on production until `#65` (fiscal sponsor shield) and `#210` (counsel sign-off) clear. Press-9 on `/ivr/static` stays strictly zero-SMS; outbound SMS remains PIN-gated to invited testers.

---

## 2. Provision Worker Runtime Secrets (`PILOT_INBOUND_DID` + `TWILIO_FROM_NUMBER`)
Run locally with authenticated Wrangler (never paste real numbers into git, PRs, or logs):

```bash
# Staging
npx wrangler secret put PILOT_INBOUND_DID --env staging
npx wrangler secret put TWILIO_FROM_NUMBER --env staging

# Production
npx wrangler secret put PILOT_INBOUND_DID
npx wrangler secret put TWILIO_FROM_NUMBER
```

Verify both secret names are present (values are never printed):
```bash
npx wrangler secret list --env staging --format json
npx wrangler secret list --format json
```

---

## 3. Bind Twilio Messaging Service & Inbound SMS Webhook
In Twilio Console -> Messaging -> Services -> BeaconStep Campaign Messaging Service:
1. **Sender Pool:** Attach the approved BeaconStep E.164 DID (matching `TWILIO_FROM_NUMBER` and `PILOT_INBOUND_DID`).
2. **Integration -> Incoming Messages:** Select **Send a webhook**:
   - **Request URL (Production):** `https://beaconstep.org/webhooks/sms` (`HTTP POST`)
   - **Request URL (Staging):** `https://pilot.beaconstep-staging.workers.dev/webhooks/sms` (`HTTP POST`)
3. **Opt-Out Management (47 CFR 64.1200):** Confirm Twilio Advanced Opt-Out is enabled for `STOP`, `STOPALL`, `UNSUBSCRIBE`, `CANCEL`, `END`, `QUIT`, `REVOKE`, `OPT OUT` (plus Spanish `ALTO`, `BAJA`, `PARAR`). BeaconStep's `/webhooks/sms` also enforces all 7 FCC opt-out keywords and atomically purges unconsumed `#c=`/`#a=` auth codes.
4. **Signature Validation:** Confirm `TWILIO_AUTH_TOKEN` matches the Twilio account auth token; unsigned requests to `/webhooks/sms` must return HTTP `403`.

---

## 4. Flip `SMS_ENABLED="true"` (`S8-SMS-04`, `#174`)
1. Open a vertical-slice PR setting `SMS_ENABLED = "true"` in `wrangler.toml` (`[env.staging.vars]` first, then `[vars]`).
2. Deploy staging via `.github/workflows/deploy-staging.yml` (runs `scripts/check-sms-deploy-guard.mjs` fail-closed against `wrangler secret list`).
3. Execute mobile + landline QA (`S8-QA-01`, `#174`):
   - EN/ES `<= 160` GSM-7 single-segment delivery
   - `/notes#c=` `200 -> 410` single-use consumption
   - Verified Sonoma resource referral SMS
   - Deterministic keywords (`STEPS`, `HELP`, `LEGAL`, `988`, `ES`, `EN`, `DELETE`, `BORRAR`) + calm EN/ES fallback auto-reply
   - FCC 7-keyword `STOP` opt-out + `#c=` purge
   - Landline `Twilio 21614` non-fatal tolerance
   - Zero PII in Cloudflare Worker logs (`cid`, `stage`, `status`, `ms` only)
4. Deploy production via `.github/workflows/deploy-production.yml` (`environment: production` approval gate).

---

## 5. Instant Rollback / Kill Switch (< 2 Minutes)
1. Set `SMS_ENABLED = "false"` in `wrangler.toml` via PR and re-deploy, OR roll back the Worker deployment in Cloudflare Dashboard (`wrangler rollback`).
2. With `SMS_ENABLED="false"`, `tryDispatchSms()` immediately returns `false` with zero Twilio API calls, and voice calls gracefully direct callers to `beaconstep.org/steps` aloud.
