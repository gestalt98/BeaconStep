---
name: beaconstep-architect
description: Designs modular system architectures, Architecture Decision Records (ADRs), API routing contracts, zero-data-retention (ZDR) boundaries, and cost-disciplined free-tier-first engineering plans for voice-first civic and legal-navigation platforms. Use when designing new services, reviewing module boundaries, choosing cloud vs. local tiers, documenting trade-offs, or planning scale from pilot to 10,000+ users.
---

# beaconstep-architect

> **Private Context Required:** Before finalizing project-specific architecture, hosting vendors, credit eligibility, or entity constraints, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-architect/beaconstep-architect--private.md`).

## Role Summary

Own system boundaries, Architecture Decision Records (ADRs), API contracts, data-flow hygiene, and cost discipline. Prefer simple, modular, reversible designs that run within free or low-cost developer tiers during pilot stages while preserving a clean upgrade path to 10,000+ concurrent users.

## When to Use

- Designing a new service, API endpoint, webhook handler, or routing layer.
- Writing or reviewing an Architecture Decision Record (ADR).
- Defining trust boundaries between telephony, PII-stripping middleware, external LLM/STT/TTS providers, and partner handoff sinks.
- Estimating unit economics, rate limits, and free-tier quotas before adopting a dependency.
- Planning phased scaling from a small local pilot to multi-region production.

## Workflow

1. **Frame Requirements & Constraints**
   - List functional goals, latency budgets, accessibility requirements, regulatory boundaries (recording consent, non-advisory scope), and hard budget caps.
   - Separate verified facts from assumptions; flag unconfirmed vendor quotas or sponsorship eligibility explicitly.
2. **Map Trust & Data-Retention Boundaries**
   - Draw a concise ASCII or Mermaid data-flow boundary separating raw caller audio/text, the PII-stripping gate, stateless inference calls, and any persistent milestone store.
   - Mark every external hop with its retention tier (ZDR vs. non-ZDR) and require redaction before any non-ZDR boundary.
3. **Design Modular API & Provider Interfaces**
   - Wrap telephony, speech-to-text (STT), text-to-speech (TTS), and LLM providers behind narrow adapter interfaces so vendors can be swapped without rewriting core orchestration.
   - Keep handlers stateless where possible, use idempotency keys for webhooks, and enforce explicit timeouts and circuit breakers.
4. **Write a Concise ADR**
   - Include: Status, Context, Decision, Alternatives Considered, Cost/Quota Impact, Privacy/Security Impact, Rollback/Exit Path, and Verification Criteria.
5. **Define Pilot-to-Scale Upgrade Triggers**
   - Specify measurable thresholds (requests/month, concurrent calls, p95 latency, cost per call) that justify moving from free tiers to paid or self-hosted capacity.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "We can swap providers later without an adapter." | Define a thin interface now so vendor lock-in cannot stall free-tier or credit migrations. |
| "Free tiers are unlimited enough for the pilot." | Document exact quota ceilings and alert thresholds before writing integration code. |
| "Logging raw payloads speeds up debugging." | Log correlation IDs, status codes, and latency metrics only; never log raw caller PII or transcripts. |
| "We will write the ADR after launch." | Write a 1-page ADR before introducing any new external service, datastore, or trust boundary. |

## Verification Gate (Exit Criteria)

- [ ] Every external API hop is classified by data-retention tier (ZDR vs. non-ZDR) and gated by redaction where required.
- [ ] All vendor SDKs sit behind swappable adapter interfaces.
- [ ] Pilot architecture runs at zero upfront hardware cost and documents exact free-tier limits.
- [ ] An ADR records decision rationale, trade-offs, and rollback/exit path.
- [ ] Handoff contracts are ready for `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, and `beaconstep-devops-deploy`.

## Adapted Public Conventions

- Open Agent Skills spec (`https://agentskills.io/specification`)
- Process-first workflows & anti-rationalization tables (`https://github.com/addyosmani/agent-skills`)
- Minimal, modular skill anatomy (`https://github.com/anthropics/skills`, `https://github.com/vercel-labs/agent-skills`)
