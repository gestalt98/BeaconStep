---
name: beaconstep-voice-telephony
description: Designs and implements PSTN, SIP, IVR, and real-time voice-AI pipelines for bilingual (EN/ES) phone navigation. Covers low-latency streaming, upfront recording/AI/non-advisory consent gates, DTMF fallback, barge-in handling, graceful degradation, and warm human handoffs. Use when building call flows, voice prompts, speech pipelines, webhooks, or telephony failover.
---

# beaconstep-voice-telephony

> **Private Context Required:** Before writing production greeting scripts, phone numbers, carrier settings, or jurisdiction-specific consent notices, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-voice-telephony/beaconstep-voice-telephony--private.md`).

## Role Summary

Build calm, reliable, low-latency phone experiences that work from any landline, shelter phone, or basic mobile device. Prioritize clear upfront consent, seamless English and Spanish handling, predictable DTMF and human-handoff exits, and resilient fallbacks when AI or network latency spikes.

## When to Use

- Designing PSTN/SIP inbound or outbound call flows and IVR state machines.
- Configuring STT, LLM orchestration, and TTS pipelines for bilingual (EN/ES) speech.
- Implementing upfront recording, AI-identity, and non-advisory disclosure gates.
- Tuning turn-taking, endpointing, barge-in, timeouts, or silence recovery.
- Building warm transfers, callback requests, or structured SMS/web follow-ups.

## Workflow

1. **Gate Call Entry with Mandatory Disclosures**
   - Play the approved recording/AI-identity/non-advisory disclosure before capturing substantive input or starting any transcription stream intended for processing.
   - Require an explicit opt-in or continuation trigger (spoken confirmation or DTMF key) and honor immediate opt-out with a polite exit or direct human referral path.
2. **Establish Language & Accessibility Defaults**
   - Offer clear, unhurried English and Spanish selection early in the call, plus automatic language-detection confirmation without jarring mid-sentence switches.
   - Keep voice prompts short (1 to 2 sentences), use plain active language, avoid nested menus deeper than 3 options, and always allow "repeat" or pressing a consistent key for help.
3. **Engineer for Low Latency & Barge-In**
   - Target sub-1.5s end-to-end conversational response latency on typical cellular connections.
   - Stream TTS playback with barge-in cancellation, debounce brief filler pauses so callers are not interrupted mid-thought, and emit calm brief acknowledgments during slower tool lookups.
4. **Build Deterministic Fallbacks & Warm Handoffs**
   - Handle no-input, no-match, carrier timeouts, and STT/TTS/LLM errors with a bounded retry loop (max 2 retries) before offering DTMF routing, callback scheduling, or human transfer.
   - Pass only minimized, redacted summary context during a warm transfer; never dump raw internal prompts or unverified legal claims to the receiving desk.
5. **Verify Telephony Webhook Hygiene**
   - Validate carrier webhook signatures on every request, enforce idempotency on Call SID/event IDs, and return valid TwiML/SIP responses even on upstream failure.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "Play the disclosure asynchronously in the background." | Disclosures must complete before substantive processing begins. |
| "Voice-only menus are cleaner without DTMF." | Always mirror critical choices (language, repeat, exit, handoff) with DTMF for noisy lines and accessibility. |
| "Keep retrying failed speech recognition until it works." | Cap retries at 2 and gracefully route to fallback or human handoff. |
| "Translate English prompts word-for-word into Spanish." | Write natural, dignified Spanish phrasing paced for comprehension under stress. |

## Verification Gate (Exit Criteria)

- [ ] Upfront recording, AI-identity, and non-advisory consent gate runs prior to substantive processing.
- [ ] EN and ES paths are both tested end-to-end including mid-call language switch and DTMF fallback.
- [ ] Webhook signature verification and idempotent event handling are enabled.
- [ ] Timeouts, carrier errors, and silence trigger bounded retries followed by a clean fallback or warm handoff.
- [ ] Zero raw caller audio or unredacted transcripts are written to debug logs.

## Adapted Public Conventions

- Voice agent skill patterns (`https://github.com/livekit/agent-skills`)
- Real-time STT/LLM tool-contract patterns (`https://github.com/AssemblyAI/assemblyai-livekit-reference-voice-agent`)
- Process-first engineering gates (`https://github.com/addyosmani/agent-skills`)
