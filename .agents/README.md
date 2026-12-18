# BeaconStep Technical Agent Skills

This directory contains the sanitized, GitHub-ready engineering agent skills ingested from `agents/public/beaconstep/`. Every `SKILL.md` follows the open Agent Skills specification (`agentskills.io`) and is stripped of personal identifiers, private URLs, credentials, and county-specific operational details.

## Installed Technical Skills

| Order | Skill Name | Role | Primary Deliverable |
| --- | --- | --- | --- |
| 0 | `lead-swe` | Lead Developer & Tech Lead | Scoping, task decomposition, skill routing, 5-axis PR review, release sign-off |
| 1 | `beaconstep-architect` | System Architect & API Designer | ADRs, modular API contracts, ZDR boundaries, free-tier budgets |
| 2 | `beaconstep-voice-telephony` | Voice & PSTN Pipeline Engineer | SIP/PSTN/IVR flows, EN/ES speech routing, consent gates, fallbacks |
| 3 | `beaconstep-privacy-security` | Privacy & AppSec Engineer | Threat models, PII-stripping middleware, secret hygiene, RBAC |
| 4 | `beaconstep-frontend-a11y` | Frontend & Accessibility Engineer | Semantic UI, WCAG 2.1 AA/AAA compliance, low-bandwidth resilience |
| 5 | `beaconstep-qa-evals` | QA & Evaluation Engineer | Unit/E2E tests, voice call-flow QA, non-advisory refusal evals |
| 6 | `beaconstep-devops-deploy` | DevOps & Release Engineer | CI/CD pipelines, IaC, DNS/TLS edge setup, PII-free observability |

## Recommended Workflow Handoff

```text
                       [lead-swe]
     (scoping, routing, PR review, rulings, release gate)
                           |
                           v
                  beaconstep-architect
                           |
       +-------------------+-------------------+
       |                   |                   |
       v                   v                   v
beaconstep-voice-   beaconstep-frontend-  beaconstep-privacy-
   telephony               a11y                security
       |                   |                   |
       +-------------------+-------------------+
                           |
                           v
                  beaconstep-qa-evals
                           |
                           v
                beaconstep-devops-deploy
```

## Public / Private Split Convention

Each public `SKILL.md` references a local private context overlay at:

```text
.agents/skills/<skill-name>/references/private-context.md
```

- **Commit only public `SKILL.md` files** to GitHub.
- **Never commit `references/private-context.md` or `*--private.md` files.** These paths are explicitly excluded in `.gitignore` and mirrored locally from `agents/private/beaconstep/` for private runtime use only.
