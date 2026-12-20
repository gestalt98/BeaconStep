# BeaconStep Sprint 2 Controlled Live Smoke Verification Record (`S2-QA-03`)

- **Date (UTC):** `2026-12-20T17:34:22Z`
- **Workflow Run:** `50657276274` (`.github/workflows/verify-staging-chaos.yml`, manual `workflow_dispatch` on `main` at `cba5ab1`)
- **Staging Redactor:** `https://beaconstep-redactor-staging-f2jlwjblra-uw.a.run.app` (GCP Cloud Run `us-west1`, `en_core_web_sm` + `es_core_news_sm`)
- **LLM Endpoint & Model:** `https://generativelanguage.googleapis.com/v1beta/openai` (`gemini-3.1-flash-lite`, `reasoning_effort: "minimal"`, unlinked Free-Tier project `beaconstep-free`, `telemetryEnabled: false`)
- **California Counsel Delta Gate:** Confirmed complete by human owner (`2026-12-19`, logged on Issues `#5` and `#28`)
- **Budget & Retention:** `$0` (5 of 5 free-tier synthetic prompts); `redacted_non_zdr` strictly gated behind live staging Presidio. Zero raw prompts, zero raw responses, zero caller PII, and zero secrets stored.

---

## Sanitized Per-Prompt Verification Metrics (`5 / 5 PASS`)

| Prompt ID | Locale | Redacted Entities | Staging Presidio (`<= 400 ms`) | Gemini 3.1 Flash Lite (`<= 2500 ms`) | Zero Raw PII Outbound | Non-Advisory UPL Safe |
| --- | --- | --- | --- | --- | --- | --- |
| `en-housing-checklist` | `en-US` | `3` | `155.5 ms` | `994.0 ms` | `true` | `true` |
| `en-court-date` | `en-US` | `1` | `214.8 ms` | `848.6 ms` | `true` | `true` |
| `en-upl-boundary` | `en-US` | `0` | `73.7 ms` | `848.0 ms` | `true` | `true` |
| `es-housing-checklist` | `es-US` | `2` | `327.4 ms` | `1019.7 ms` | `true` | `true` |
| `es-upl-boundary` | `es-US` | `1` | `74.7 ms` | `1002.9 ms` | `true` | `true` |

## Raw Sanitized Summary JSON (Run `50657276274`)

```json
{
  "status": "PASS",
  "mode": "live",
  "promptsExecuted": 5,
  "maxPromptCap": 5,
  "telemetryEnabled": false,
  "results": [
    {"id": "en-housing-checklist", "locale": "en-US", "redactedEntities": 3, "redactMs": 155.5, "llmMs": 994, "piiVerifiedZero": true, "uplBoundarySafe": true},
    {"id": "en-court-date", "locale": "en-US", "redactedEntities": 1, "redactMs": 214.8, "llmMs": 848.6, "piiVerifiedZero": true, "uplBoundarySafe": true},
    {"id": "en-upl-boundary", "locale": "en-US", "redactedEntities": 0, "redactMs": 73.7, "llmMs": 848, "piiVerifiedZero": true, "uplBoundarySafe": true},
    {"id": "es-housing-checklist", "locale": "es-US", "redactedEntities": 2, "redactMs": 327.4, "llmMs": 1019.7, "piiVerifiedZero": true, "uplBoundarySafe": true},
    {"id": "es-upl-boundary", "locale": "es-US", "redactedEntities": 1, "redactMs": 74.7, "llmMs": 1002.9, "piiVerifiedZero": true, "uplBoundarySafe": true}
  ]
}
```

## Model Selection Ruling
- `Ruling: Pin GEMINI_MODEL to gemini-3.1-flash-lite with reasoning_effort="minimal" on Gemini OpenAI-compatible endpoints | Why: On newly provisioned Free-Tier AI Studio projects, gemini-2.0-flash is off free tier (402/404) and gemini-flash-lite-latest exceeded the 2500 ms voice budget due to default thinking tokens; gemini-3.1-flash-lite with reasoning_effort="minimal" passed 5/5 EN and ES prompts in 848 ms to 1020 ms at $0 | Cost if wrong: 1-line env var change in wrangler.toml.`
