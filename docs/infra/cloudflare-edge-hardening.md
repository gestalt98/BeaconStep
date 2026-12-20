# Cloudflare Registrar, DNS, and Edge Hardening Checklist

Applies to primary domain `beaconstep.org` and isolated `[env.staging]` under the `$0` free-tier pilot architecture (`wrangler.toml`). Complete and verify every item in staging and production before pilot onboarding.

## 1. Registrar, DNS, and Access Separation

- [x] **Registrar Lock and MFA:** Keep `beaconstep.org` locked at Cloudflare Registrar with hardware-key or TOTP MFA on all accounts (`locked: true`, `auto_renew: true`, 2FA enabled; verified `#64`).
- [x] **Least-Privilege Roles:** Separate Registrar/DNS administration from Worker deploy API tokens; scope CI/deploy tokens to the single zone and Worker service.
- [x] **DNSSEC:** Enable DNSSEC on `beaconstep.org` (`algorithm: 13`, Cloudflare Registrar DS auto-publish pending propagation; verified `S3-DEVOPS-04`).
- [x] **Proxy Enforcement:** Ensure all public web and API DNS records (`@`, `www`) are proxied through Cloudflare (orange cloud, originless `AAAA 100::` for `@` and `www`, canonical 301 redirect from `www.beaconstep.org` to `https://beaconstep.org`) with zero exposed origin IPs.

## 2. TLS, HTTPS, and Security Headers

- [x] **SSL/TLS Mode:** Set encryption mode to **Full (Strict)** (`ssl: strict`); reject self-signed or expired origin certificates.
- [x] **Minimum TLS Version:** Set minimum TLS to **TLS 1.2** (`min_tls_version: 1.2`) with **TLS 1.3** enabled (`tls_1_3: on`).
- [x] **HTTPS Redirects:** Enable **Always Use HTTPS** (`always_use_https: on`) and **Automatic HTTPS Rewrites** (`automatic_https_rewrites: on`).
- [x] **HSTS:** Enable HTTP Strict Transport Security with `max_age=31536000`, `include_subdomains: true`, `nosniff: true` (`preload: false` until post-launch soak).
- [x] **Response Security Headers:** Enforced in Worker middleware (`src/index.ts`) and Cloudflare Transform Rules:
  - `Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'` (companion pages load `/scripts/companion.js` with `defer`, zero inline executable `<script>`)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`

## 3. Edge Rate Limiting and Webhook Protection

- [x] **Cloudflare Free WAF Rate Limit (1-Rule Cap):** Consolidated Cloudflare Free's single zone rate-limiting rule onto `starts_with(http.request.uri.path, "/api/")` (`10` requests per `10 s` per IP/colo, `mitigation_timeout: 10 s`, returning HTTP `429` with `Retry-After`; ruleset verified in `S3-DEVOPS-04`).
- [x] **Telephony Webhook Protection:** Enforce constant-time cryptographic signature verification (`X-Twilio-Signature` via `src/security/webhook-auth.ts`) and strict method checks (`POST` only) inside `src/index.ts` on `/webhooks/*`.
- [x] **Bot and Payload Hygiene:** Reject oversized request bodies (`> 16 KB` for JSON API routes) and block non-POST methods on mutation endpoints (`405`).

## 4. Brand Assets Immutable Caching

- [x] **Asset Route:** Serve approved Option 5 brand assets at `/assets/brand/*` via Workers Static Assets (`[assets] directory = "./web"`).
- [x] **Cache Header:** Return `Cache-Control: public, max-age=31536000, immutable` on `/assets/brand/*` responses.
- [x] **Cache Busting:** Use versioned filenames for any future brand asset revision so immutable responses never serve stale artwork.

## 5. PII-Free Edge Telemetry

- [x] **Zero Raw Body Logging:** Keep Worker request-body logging disabled (`[observability] enabled = false` in both production and `[env.staging]` in `wrangler.toml`; `logpushCount = 0` on `beaconstep.org` and `logpush = false` on Workers; verified `S3-DEVOPS-04`). Never forward Twilio webhook payloads, phone numbers, caller names, transcripts, or authorization headers to analytics or error trackers.
- [x] **Correlation IDs Only:** Worker logs emit strictly `{ cid, stage, status, ms }`; Python redactor logs emit strictly `{ cid, status, entity_count, ms }`.

## 6. Production Cloudflare Provisioning Record (`S3-DEVOPS-04`, 2026-12-20)

| Resource / Setting | Verified Production State |
| --- | --- |
| Primary Zone | `beaconstep.org` (`Free Website`, status `active`) |
| Isolated Production D1 (`WNAM`) | `beaconstep-milestones` (`database_id`: `a475e640-2e4c-4443-95d1-05cf21312688`, separate from staging `7ec28c50-317f-4959-ad7e-215517e98e0e`) |
| DNS Records (Proxied) | `@` (`beaconstep.org`) `AAAA 100::` proxied, `www.beaconstep.org` `AAAA 100::` proxied + `301` redirect to `https://beaconstep.org` |
| TLS & Transport | `ssl=strict`, `min_tls_version=1.2`, `tls_1_3=on`, `always_use_https=on`, `automatic_https_rewrites=on` |
| HSTS & DNSSEC | `max_age=31536000`, `include_subdomains=true`, `nosniff=true`; DNSSEC `algorithm=13` enabled |
| Free WAF Rate Limit (`http_ratelimit`) | `starts_with(http.request.uri.path, "/api/")`, `10 req / 10 s`, `block` (`429` + `Retry-After`) |
| Telemetry & Logpush | Zone Logpush jobs: `0`; Worker Logpush: `false`; `[observability] enabled = false` |

## 7. Staging and Launch Route Verification Gate

Confirm every public route and intake detail before opening the 20-participant pilot:

- [ ] `/` returns HTTP `302` redirect to `/steps`.
- [ ] `/steps`, `/notes`, and `/privacy` return HTTP `200` with strict `script-src 'self'` CSP, `/styles/*`, and `/scripts/companion.js`.
- [ ] `/ivr/static` returns zero-AI bilingual EN/ES TwiML (`200`, `application/xml`, zero `<Record>`).
- [ ] `POST /api/notes/delete` rejects malformed/raw-`anonId` bodies (`400`), rejects invalid/unsigned tokens (`403`), rejects expired/replayed tokens (`410`), returns `Cache-Control: no-store`, and deletes minimized D1 rows on a valid single-use token (`200`).
- [ ] External Legal Aid of Sonoma County numbers (`VERIFIED_INTAKE_MAIN`, `VERIFIED_INTAKE_HOUSING`, `VERIFIED_INTAKE_ELDER`) remain strictly separated from `PILOT_INBOUND_DID` (Ruling S2-2).
- [ ] All runtime secrets (`REDACTOR_AUTH_TOKEN`, HMAC keys, staging API keys) are provisioned via `wrangler secret put` (zero plaintext secrets in Git or `wrangler.toml`).
