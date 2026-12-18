# ADR-001 Addendum: Sprint 1 Quota Policy & Hosting Boundaries

- **Status:** Accepted (Sprint 1 Locked v1.3)
- **Date:** December 18, 2026
- **Owner:** `beaconstep-architect`
- **Parent Decision:** ADR-001 (Free-Tier-First Adapter Architecture with Dedicated Fail-Closed PII Gate)

## Context

Sprint 1 delivers the 20-participant pilot foundation at `$0` upfront cash outlay, `$0` overages, and `$0` unapproved paid API spend. Automated CI and development runs must remain 100% offline with deterministic mock adapters so free-tier developer quotas are preserved for controlled verification and pilot calls.

## Decision

1. **Tiered LLM/API Quota Thresholds vs. Infrastructure Alerts (Ruling 1):**
   - Enforce `50%` warning, `80%` warning (compact static mode), and `95%` automatic hard stop for all free-tier LLM and API quotas in `config/quota-limits.json`.
   - Retain `70%` capacity alerts for infrastructure and telephony dashboards (Twilio 52/75 min, LiveKit 35/50 local min, Presidio >0.5% fail-closed rate).
2. **Enterprise ZDR Endpoints Disabled by Default:**
   - AWS Bedrock (`mode: "none"`) and Vertex AI (abuse-log exception) remain explicitly `"enabled": false` during Phase 1 `$0` pilot until paid or sponsored nonprofit credits are confirmed in writing.
   - Free-tier LLM endpoints (Gemini free, Groq free) are classified `"retention": "redacted_non_zdr"` and accept only redacted or synthetic non-PII traffic behind `RedactionGate`.
3. **Manual Carrier Failover in Sprint 1 (Ruling 6):**
   - Telephony adapters (`TwilioAdapter`, `LocalDidMockAdapter`) use manual config binding swaps for carrier failover in Sprint 1 rather than auto-reading `config/quota-limits.json` on live calls.
4. **Dedicated Presidio Container & Call-Connect Pre-Warming (Rulings 3, 7, 11):**
   - Microsoft Presidio + spaCy NER runs exclusively in a dedicated 512 MiB to 1 GiB RAM Python container (`1 vCPU`), never inside Cloudflare Workers Free (128 MB RAM / 10 ms CPU).
   - Automated/staging tests run against local Docker. Live pilot uses Cloud Run scale-to-zero (`min-instances = 0`, `$0/mo` always-free tier; billing account on file required) with non-blocking authenticated `GET /healthz` pre-warming fired on inbound call connect during the 30 to 45 s Script A/B greeting window. Local Docker + free Cloudflare Tunnel remains the zero-card fallback.
   - The strict `400 ms` fail-closed timeout on `POST /v1/redact` never relaxes; if cold start overruns, Belen falls back cleanly to static guidance or warm handoff.

## Verification Criteria

- `config/quota-limits.json` parses cleanly and covers every service ceiling with `50%`, `80%`, and `95%` thresholds.
- `bedrock` and `vertex` ZDR entries default to `"enabled": false`.
- `QuotaGovernor` blocks outbound LLM calls programmatically at `>= 95%`.
