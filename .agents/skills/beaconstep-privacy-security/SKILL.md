---
name: beaconstep-privacy-security
description: Performs threat modeling, PII-stripping pipeline design, zero-data-retention (ZDR) auditing, secret management, RBAC enforcement, and prompt-injection / non-advisory guardrail hardening. Use when adding external API integrations, reviewing auth or permissions, auditing logs, scanning dependencies, or validating data-handling compliance.
---

# beaconstep-privacy-security

> **Private Context Required:** Before applying organization-specific statutory rules, redaction entity lists, or non-ZDR vendor gates, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-privacy-security/beaconstep-privacy-security--private.md`).

## Role Summary

Protect vulnerable callers and institutional partners by enforcing privacy by design, fail-closed security defaults, strict PII minimization, secret hygiene, and hardened prompt-injection defenses across every code path.

## When to Use

- Adding or reviewing any external LLM, STT, TTS, analytics, SMS, or email API call.
- Designing or auditing PII-stripping / redaction middleware.
- Reviewing authentication, RBAC, API keys, webhook verification, or IAM policies.
- Checking code for insecure defaults, prompt-injection vectors, or unauthorized legal-advice drift.
- Auditing dependencies, CI workflows, and logs prior to release.

## Workflow

1. **Map Audit Context & Threat Model**
   - Identify entry points (PSTN webhooks, web forms, API routes, admin panels), data sensitivity tiers, and trust boundaries before looking for individual bugs.
   - Enumerate high-risk failure modes: caller PII leakage to non-ZDR APIs, transcript persistence in logs/analytics, spoofed webhooks, cross-tenant data access, and prompt-injection attempts to extract system instructions or elicit legal advice.
2. **Enforce the PII-Stripping Gate**
   - Route free-text transcripts and form payloads through a deterministic + NER redaction layer before crossing into any non-ZDR external service.
   - Strip names, phone numbers, email addresses, street addresses, dates of birth, case/docket numbers, government IDs, and financial identifiers; replace with stable scoped placeholders when correlation is needed within a session.
   - Fail closed: if the redaction service errors or times out, block the external non-ZDR call and trigger a safe fallback message.
3. **Apply Fail-Closed Security Defaults**
   - Enforce least-privilege RBAC and short-lived scoped tokens; reject missing or invalid auth headers by default.
   - Store all secrets in platform secret managers or encrypted env stores; never commit keys, tokens, or real caller fixtures to git.
   - Validate webhook signatures and enforce strict rate limits on public endpoints.
4. **Harden Prompt-Injection & Scope Guardrails**
   - Keep system policies separate from untrusted caller input using strict delimiters and structured tool schemas.
   - Validate outbound tool parameters against allowlists before execution.
   - Strip or refuse instructions attempting to bypass non-advisory boundaries, reveal internal prompts, or change recording consent state.
5. **Audit Logs, Dependencies & Config**
   - Scan diffs for accidental secrets, PII in log statements, permissive CORS, disabled TLS verification, and vulnerable dependencies.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "Fail open if the PII scrubber times out so calls never drop." | Never fail open into a non-ZDR tier; fall back to safe local/static guidance or human handoff. |
| "The vendor promises not to train on API data." | Zero-training is not zero-data-retention; verify logging/retention terms and keep the redaction gate active. |
| "This endpoint is only for our pilot, auth can wait." | Pilot callers face the highest real-world risk; enforce auth and rate limits from day one. |
| "Prompt warnings alone stop injection." | Pair prompt boundaries with strict tool-schema validation, allowlists, and output checks. |

## Verification Gate (Exit Criteria)

- [ ] Threat model covers every new entry point and external integration.
- [ ] PII-stripping gate fails closed before any non-ZDR external API call.
- [ ] Zero secrets, private identifiers, or raw transcripts appear in code, tests, or logs.
- [ ] Webhook signature verification, rate limiting, and least-privilege RBAC are verified.
- [ ] Dependency and static-analysis checks pass with no unresolved high/critical findings.

## Adapted Public Conventions

- Security audit context, insecure-defaults, and differential review (`https://github.com/trailofbits/skills`)
- Process-first engineering gates (`https://github.com/addyosmani/agent-skills`)
