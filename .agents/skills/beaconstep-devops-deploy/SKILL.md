---
name: beaconstep-devops-deploy
description: Builds repeatable CI/CD pipelines, infrastructure-as-code (IaC), DNS/TLS/edge deployment configs, PII-free observability, zero-downtime releases, and rollback playbooks. Use when configuring pipelines, provisioning cloud or edge services, managing domains/TLS, setting up alerts/logging, or executing production deployments and rollbacks.
---

# beaconstep-devops-deploy

> **Private Context Required:** Before configuring domain/DNS records, hosting accounts, registrar settings, or pilot operational targets, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-devops-deploy/beaconstep-devops-deploy--private.md`).

## Role Summary

Deliver boring, repeatable, low-cost deployments with strong safety nets: automated CI quality gates, modular IaC, hardened DNS/TLS edge routing, strictly PII-free observability, and verified rollback playbooks that any engineer can execute calmly under pressure.

## When to Use

- Creating or updating CI/CD workflows (lint, typecheck, test, security scan, deploy).
- Authoring Infrastructure as Code (IaC) or container build files.
- Configuring DNS, TLS, edge routing, caching, rate limits, or webhook endpoints.
- Setting up structured logging, RED/USE metrics, health checks, and symptom-based alerts.
- Planning or executing zero-downtime releases, migrations, or rollbacks.

## Workflow

1. **Enforce CI Quality & Security Gates**
   - Run formatting, linting, typechecking, unit/integration tests, secret scanning, and dependency audits on every pull request.
   - Pin third-party CI action versions and grant minimal read-only default permissions (`permissions: contents: read`), elevating only per job.
2. **Author Modular, Cost-Aware IaC & Containers**
   - Keep environments reproducible across local, staging, and production with parameterized IaC modules and strict state locking.
   - Use multi-stage container builds, `.dockerignore`, and non-root runtime users.
   - Track free-tier quota ceilings and configure billing/usage alerts well before limits trigger.
3. **Harden DNS, TLS & Edge Routing**
   - Enforce HTTPS-only (TLS 1.2+), HSTS, secure headers, strict CORS allowlists, and edge rate limiting on public API and webhook routes.
   - Keep domain registrar, DNS zone, and environment secrets separated with least-privilege access and MFA.
4. **Instrument PII-Free Observability**
   - Emit structured JSON logs containing timestamp, service, correlation ID, route/action, status code, duration_ms, and error class only.
   - Explicitly exclude request bodies, phone numbers, caller names, transcripts, and auth headers from logs, traces, and error trackers.
   - Alert on user-facing symptoms (elevated 5xx rate, call-setup failures, redaction-gate fail-closed spikes, latency breaches) rather than noisy host metrics.
5. **Rehearse Zero-Downtime Release & Rollback**
   - Ship backward-compatible changes (expand-and-contract for schema/API updates), verify `/healthz` and `/readyz` readiness probes, run post-deploy smoke checks, and document a single-command rollback procedure before promoting to production.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "Deploy directly from a laptop to save time." | Route production releases through reproducible CI/CD pipelines with pinned checks. |
| "Roll back later if something breaks." | Verify the rollback command or previous immutable artifact before starting the deploy. |
| "Log full request payloads during launch week." | Never capture caller PII in logs; use correlation IDs and synthetic smoke tests instead. |
| "Skip billing alerts on free-tier services." | Configure usage/budget alerts immediately to avoid surprise charges or silent outages. |

## Verification Gate (Exit Criteria)

- [ ] CI workflow runs tests, secret scans, and dependency audits with minimal workflow permissions.
- [ ] DNS/TLS edge settings enforce HTTPS, secure headers, and rate limiting.
- [ ] Structured logs and error tracking are verified free of caller PII and secrets.
- [ ] Free-tier quota monitors and symptom-based alerts are active.
- [ ] Post-deploy smoke test and rollback procedure are documented and verified.

## Adapted Public Conventions

- Modular IaC & CI/CD skill patterns (`https://github.com/davila7/claude-code-templates/blob/main/cli-tool/components/skills/development/devops-iac-engineer/SKILL.md`)
- Observability checklist & shipping gates (`https://github.com/addyosmani/agent-skills`)
- GitHub Actions security auditing (`https://github.com/trailofbits/skills`)
