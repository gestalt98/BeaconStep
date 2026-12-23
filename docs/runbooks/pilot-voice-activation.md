# BeaconStep Pilot Voice Activation Runbook (Sprint 4)

This runbook documents the exact out-of-band operator steps required to provision Sprint 4 secrets (`#114`), deploy Sprint 4 to staging and production (`#131`), verify invite-only PIN voice calls (`#132`), enable unified SMS once A2P 10DLC clears (`#60`), and flip public voice live once fiscal sponsorship clears (`#65`).

> **Security Rule:** Never commit raw PINs, personal phone numbers (`WARM_HANDOFF_TARGET_E164`), private prompt overlays, or API keys to Git. Provision all secrets strictly out-of-band via `wrangler secret put` or GitHub Environment Secrets.

---

## 1. Out-of-Band Secret Provisioning (`#114`)

Run locally on an operator workstation (zero secrets stored in repo):

```bash
# 1. Generate a dedicated 256-bit master key for encrypted invite PINs (must differ from ANON/DELETE/TURN HMAC keys)
INVITE_PINS_KEY=$(node scripts/manage-invite-pins.mjs generate-key)

# 2. Mint an encrypted JSON PIN registry (<= 4800 UTF-8 bytes, AES-256-GCM + HKDF-SHA256)
INVITE_PINS_ENC=$(INVITE_PINS_KEY="$INVITE_PINS_KEY" node scripts/manage-invite-pins.mjs encrypt \
  --pins '[{"pin":"<6-to-8-digits>","label":"pilot-01","exp":"2027-03-01T00:00:00Z"}]' \
  | node -e 'const d = JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.enc);')

# 3. Provision Worker secrets to staging (repeat without --env staging for production)
printf '%s' "$INVITE_PINS_KEY" | npx wrangler secret put INVITE_PINS_KEY --env staging
printf '%s' "$INVITE_PINS_ENC" | npx wrangler secret put INVITE_PINS_ENC --env staging
printf '%s' "+1<coordinator-10-digits>" | npx wrangler secret put WARM_HANDOFF_TARGET_E164 --env staging
```

For the compiled Belen system prompt (`BELEN_COMPILED_PROMPT`):
- Encode the private prompt overlay markdown as base64 (`base64 -i <overlay.md> | tr -d '\n'`) and store it in GitHub Environment Secrets (`staging` and `production`) as `BELEN_PRIVATE_OVERLAY_B64`.
- Both `deploy-staging.yml` and `deploy-production.yml` automatically compile `BELEN_PRIVATE_OVERLAY_B64` (verifying `<= 4800` UTF-8 bytes and zero PII/secrets/dashes) and run `wrangler secret put BELEN_COMPILED_PROMPT` strictly before `wrangler deploy`.

---

## 2. Staging & Production Deployment (`#131`)

1. Trigger **GitHub Actions -> Deploy Staging (Cloudflare Workers + D1)** on `main` (`dry_run: false`).
   - Applies `migrations/0003_short_note_codes.sql` to `beaconstep-milestones-staging`.
   - Syncs `BELEN_COMPILED_PROMPT` if `BELEN_PRIVATE_OVERLAY_B64` is set.
   - Verifies HTTP `200`, `script-src 'self'`, `font-src 'self'`, immutable `/assets/fonts/*` + `/assets/brand/*`, `/ivr/static`, and `403` `no-store` on `/api/notes/delete` across all 7 routes (`/`, `/steps`, `/notes`, `/privacy`, `/help`, `/how-it-works`, `/about`).
2. Once staging verification passes, trigger **GitHub Actions -> Deploy Production (beaconstep.org + Cloud Run Redactor)** on `main` (`deploy_worker: true`, `deploy_redactor: false` unless redactor image changed, `dry_run: false`).
   - Production remains on `STATIC_IVR_ONLY = "true"`, `WARM_HANDOFF_ENABLED = "false"`, and `SMS_ENABLED = "false"` until their respective human gates clear.

---

## 3. Live Staging & Invite-PIN PSTN QA (`#132`)

1. **Controlled Groq-Primary Live Smoke (`<= 10` synthetic prompts: 8 Groq primary + 2 Gemini failover):**
   ```bash
   LIVE_SMOKE=true \
   STAGING_REDACTOR_URL="https://<staging-redactor-url>" \
   REDACTOR_AUTH_TOKEN="<staging-redactor-token>" \
   GROQ_API_KEY="<groq-key>" \
   GEMINI_API_KEY="<gemini-key>" \
   npm run smoke:live
   ```
2. **Invite-Only PSTN Verification on `[PILOT_INBOUND_DID]` (NEVER call Legal Aid of Sonoma County):**
   - Call `[PILOT_INBOUND_DID]` -> confirm zero-AI bilingual static IVR plays with zero mention of `*` or PIN.
   - Press `*` -> confirm DTMF-only prompt `"Please enter your access code followed by pound."`
   - Enter `<valid-PIN>#` -> confirm full Script A disclosure plays (`consented: false`), press `1` or say `"yes"` -> ask a synthetic non-PII court-prep question -> confirm calm Groq-primary reply.
   - Test Press `0` with `WARM_HANDOFF_ENABLED="true"` -> confirm non-lawyer pilot-coordinator disclosure, 18-second ring, and automatic fallback to Legal Aid directory on no-answer.
   - Verify zero PII across Cloudflare Worker logs, Cloud Run redactor logs, D1 tables, and Twilio debugger.

---

## 4. Gated Feature Flips (`#60` and `#65`)

- **Unified `707` SMS Activation (after `#60` Sole Proprietor A2P 10DLC approval):**
  - Confirm `PILOT_INBOUND_DID` and `TWILIO_FROM_NUMBER` match the approved `707` DID, then flip `SMS_ENABLED = "true"` via PR in `wrangler.toml`.
  - Verify Press 9 Welcome SMS and post-turn `/notes#c=<16-char>` Summary SMS arrive as single-segment GSM-7 (`<= 160` chars) and `/notes#c=<code>` deletes notes cleanly (`200 -> 410`).
- **Public Voice Cutover (after `#65` fiscal sponsor shield & CA counsel confirmation):**
  - Flip `STATIC_IVR_ONLY = "false"` in production `wrangler.toml` via PR and deploy via `deploy-production.yml`.
