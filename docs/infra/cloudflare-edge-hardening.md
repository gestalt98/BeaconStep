# Cloudflare Registrar, DNS, and Edge Hardening Checklist

Applies to primary domain `beaconstep.org` under the `$0` free-tier pilot architecture (`wrangler.toml`). Complete and verify every item in staging and production before pilot onboarding.

## 1. Registrar, DNS, and Access Separation

- [ ] **Registrar Lock and MFA:** Keep `beaconstep.org` locked at Cloudflare Registrar with hardware-key or TOTP MFA on all accounts.
- [ ] **Least-Privilege Roles:** Separate Registrar/DNS administration from Worker deploy API tokens; scope CI/deploy tokens to the single zone and Worker service.
- [ ] **DNSSEC:** Enable DNSSEC on `beaconstep.org` and confirm valid `DS` record propagation.
- [ ] **Proxy Enforcement:** Ensure all public web and API DNS records (`@`, `www`) are proxied through Cloudflare (orange cloud) with zero exposed origin IPs.

## 2. TLS, HTTPS, and Security Headers

- [ ] **SSL/TLS Mode:** Set encryption mode to **Full (Strict)**; reject self-signed or expired origin certificates.
- [ ] **Minimum TLS Version:** Set minimum TLS to **TLS 1.2** with **TLS 1.3** enabled.
- [ ] **HTTPS Redirects:** Enable **Always Use HTTPS** and **Automatic HTTPS Rewrites**.
- [ ] **HSTS:** Enable HTTP Strict Transport Security with `max-age=31536000; includeSubDomains; preload` once all subdomains serve valid HTTPS.
- [ ] **Response Security Headers:** Apply Cloudflare Transform Rules or Worker middleware to return:
  - `Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`

## 3. Edge Rate Limiting and Webhook Protection

- [ ] **Public API Rate Limit (`/api/*`):** Enforce Cloudflare WAF rate limit on `beaconstep.org/api/*` (for example, max 20 requests/minute per IP; stricter burst cap of 5 requests/minute on `beaconstep.org/api/notes/delete`) returning HTTP `429` with `Retry-After`.
- [ ] **Telephony Webhook Rate Limit:** Enforce dedicated rate-limit rules on inbound telephony webhook routes and require cryptographic signature verification (`X-Twilio-Signature` or LiveKit webhook JWT) inside the Worker before processing.
- [ ] **Bot and Payload Hygiene:** Reject oversized request bodies at the edge (`> 16 KB` for JSON API routes) and block non-POST methods on mutation endpoints.

## 4. Brand Assets Immutable Caching

- [ ] **Asset Route:** Serve approved Option 5 brand assets at `https://beaconstep.org/assets/brand/*` using exact filenames referenced by `beaconstep-tokens-v1.1.css`.
- [ ] **Cache Header:** Return `Cache-Control: public, max-age=31536000, immutable` on `/assets/brand/*` responses.
- [ ] **Cache Busting:** Use versioned filenames for any future brand asset revision so immutable responses never serve stale artwork.

## 5. PII-Free Edge Telemetry

- [ ] **Zero Raw Body Logging:** Keep Worker request-body logging disabled (`[observability] enabled = false` in `wrangler.toml`). Never forward Twilio webhook payloads, phone numbers, caller names, transcripts, or authorization headers to analytics or error trackers.
- [ ] **Correlation IDs Only:** Log only `cid`, route pattern, HTTP status code, latency (`ms`), and error class.

## 6. Launch Route and Intake Confirmation Gate

Confirm every public route and intake detail before opening the 20-participant pilot:

- [ ] `https://beaconstep.org/steps` returns HTTP `200` (EN/ES low-bandwidth written guide, WCAG AA/AAA checked).
- [ ] `https://beaconstep.org/notes` returns HTTP `200` (session notes view with one-tap delete flow).
- [ ] `https://beaconstep.org/api/notes/delete` rejects unsigned/replayed tokens (`401`/`409`) and deletes minimized D1 rows on valid token (`200`).
- [ ] `https://beaconstep.org/privacy` route uncommented in `wrangler.toml`, deployed, and returning HTTP `200`.
- [ ] `VERIFIED_INTAKE_NUMBER` updated from `[insert verified intake number]` to the verified pilot phone number in `wrangler.toml` and verified on companion pages and SMS templates.
- [ ] All runtime secrets provisioned via `wrangler secret put` (zero plaintext secrets in Git or `wrangler.toml`).
