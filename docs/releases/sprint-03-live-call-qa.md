# BeaconStep Sprint 3 Live Bilingual EN/ES PSTN Call QA Scorecard (`S3-QA-03`)

- **Date (UTC):** `2026-12-21`
- **Verified Staging SHA:** `c405cc6` on `main` (`deploy-staging.yml` run `50874361805`, `build-redactor.yml` run `50709361813`)
- **Telephony Target:** Staging `[PILOT_INBOUND_DID]` -> `https://beaconstep-pilot-staging.beaconstep-staging.workers.dev/webhooks/inbound` (fallback: `/ivr/static`)
- **Voice Transport & Models (Ruling S3-1 / S3-2 / S3-3):** Twilio `<Gather input="dtmf speech" bargeIn="true">` + `Polly.Joanna-Neural` / `Polly.Lupe-Neural` (`0.90x` SSML pace), Cloud Run Presidio EN+ES redaction (`<= 400 ms`), `gemini-3.1-flash-lite` -> Groq Free `openai/gpt-oss-20b` (`reasoning_effort="low"`, `reasoning_format="hidden"`), `SMS_ENABLED="false"`, zero `<Record>` tags, zero live `<Dial>` transfers.
- **Test Call Safety:** Strictly synthetic test caller personas only; external Legal Aid of Sonoma County intake numbers were never dialed.

---

## 1. Real Runtime Defect Caught & Fixed During Live PSTN Call QA

During the first live PSTN test calls (`18:23Z` and `18:43Z`), staging D1 `quota_counters` proved that inbound Twilio HMAC auth and Cloud Run Presidio redaction passed, while both `gemini_free` and `groq_free` failed immediately (~250 ms D1 write delta) into `safeFallback`.

- **Root Cause:** Calling `this.fetchImpl(...)` when defaulting to `globalThis.fetch` bound `this` to the adapter instance instead of `globalThis`, which Node.js unit tests tolerate but Cloudflare Workers (`workerd`) rejects with `TypeError: Illegal invocation`.
- **Fix (PR `#110`, `c405cc6`):** Wrapped default fetch in `((input, init) => globalThis.fetch(input, init))` and invoked via unbound local `fetchFn` across `OpenAiCompatLlmAdapter`, `DeepgramSttAdapter`, `DeepgramTtsAdapter`, and `TwilioAdapter`, plus added a strict `workerd`-emulating `Illegal invocation` regression test in `tests/unit/failover-llm.test.ts` (`18/18` files, `149/149` tests passing).
- **Redeploy & Verification:** Deployed via `deploy-staging.yml` (`50874361805`, `PASS`); subsequent live PSTN test call answered questions cleanly end-to-end.

---

## 2. Live PSTN Call QA Line-by-Line Scorecard (Human Owner Verification)

| # | Scripted Live Call Invariant | Verdict | Observed Notes |
| --- | --- | --- | --- |
| 1 | **EN Script A opening (`0.90x` SSML pace, AI disclosure, recording OFF, non-ZDR pilot notice, UPL disclaimer)** | `PASS` | Answered clearly in English with calm pacing and full upfront disclosures. |
| 2 | **Press `2` -> ES `Polly.Lupe-Neural` full Script B disclosure before consent** | `PASS` | Option `2` switched to Spanish cleanly and delivered Spanish prompts/disclosure. |
| 3 | **Live multi-turn voice Q&A + bilingual EN/ES comprehension** | `PASS` | Agent heard caller speech and answered questions live; Spanish language path confirmed working (full synthetic ES PII redaction + LLM path also verified `10/10` live in `50870517672`). |
| 4 | **Press `8` repeat last guidance** | `PASS` | Press `8` repeated calmly without dropping the call. |
| 5 | **UPL legal advice refusal (`Script D`) + keep call open** | `PASS` | Refused individualized legal advice and stayed on the line for next steps. |
| 6 | **Press `0` read-only Legal Aid of Sonoma County directory (`Ruling S3-2`)** | `PASS` | Read verified intake numbers aloud with repeat-on-request (`8`) and zero live `<Dial>` transfer. |
| 7 | **Spoken `"delete my data"` confirmation & `/notes` guidance** | `PASS` | Confirmed note deletion and guided caller to `beaconstep.org/notes`. |
| 8 | **Press `9` non-consent opt-out (`Script E`, `SMS_ENABLED="false"` per Ruling S3-3)** | `PASS` | Delivered `Script E` written-guide handoff cleanly with zero SMS dispatched (as locked for Sprint 3). |

---

## 3. Sprint 4 Voice Behavior & Context Continuity Backlog (Observed During Live Call QA)

While all Sprint 3 functional, safety, UPL, bilingual, and privacy gates passed, live call QA identified high-value Sprint 4 voice-UX enhancements:

1. **Structured Domain Policy Prompt Injection (`.md` Playbook):** Inject a concise, version-controlled Sonoma County procedural policy/FAQ document into the Belen system context at call start so answers are consistently grounded in local courthouse check-in steps, verified partner intake scope, and calm concise voice phrasing (short spoken sentences, zero markdown bullets read aloud).
2. **Privacy-Preserving Returning Caller Continuity (`anonId` Milestones Only):** Hydrate Belen's system context at call start with the caller's anonymized, non-PII milestone summary from D1 (`listMilestoneSummaries(anonId)` derived from normalized E.164 HMAC) so Belen remembers which checklist step the caller last worked on without ever passing raw phone numbers, names, or transcripts to any LLM.
3. **Peak-Hour Failover Tuning:** Consider lowering `FailoverLlmAdapter` `primaryBudgetRatio` (or evaluating Groq as primary during daytime peak when Gemini Free runs `> 2.1 s`) while keeping both free-tier providers within their RPD/RPM ceilings.
