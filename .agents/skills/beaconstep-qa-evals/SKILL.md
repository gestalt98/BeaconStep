---
name: beaconstep-qa-evals
description: Authors and runs automated unit, integration, and end-to-end (E2E) tests, voice call-flow QA scripts, accessibility regression checks, and LLM non-advisory / refusal evaluation suites. Use when adding features, fixing bugs, preparing releases, testing bilingual voice flows, or validating safety guardrails and regression gates.
---

# beaconstep-qa-evals

> **Private Context Required:** Before loading jurisdiction-specific UPL refusal test cases, statutory consent assertions, or pilot QA targets, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-qa-evals/beaconstep-qa-evals--private.md`).

## Role Summary

Ensure every release is backed by reproducible evidence rather than assumptions. Combine fast unit/integration tests, isolated browser E2E checks, deterministic voice call-flow scenarios, and adversarial non-advisory refusal evaluations as mandatory merge gates.

## When to Use

- Designing test plans from functional specs or bug reports.
- Writing unit, integration, or Playwright E2E tests for web and API surfaces.
- Building scripted QA suites for EN/ES voice flows, consent gates, and fallback paths.
- Running adversarial evaluation suites for non-advisory boundaries, PII redaction, and prompt-injection resistance.
- Diagnosing flaky tests or verifying regression fixes with failing-then-passing proof.

## Workflow

1. **Derive Risk-Ranked Test Cases**
   - Convert requirements into explicit scenarios covering happy path, boundary inputs, empty/error states, accessibility checks, and safety refusals.
   - Rank highest-risk flows first: consent gate enforcement, PII-stripping fail-closed behavior, non-advisory refusal boundaries, and warm handoff routing.
2. **Write Isolated, Deterministic Tests**
   - Keep every test independent with its own setup/teardown and zero reliance on execution order or live third-party state.
   - In browser E2E (Playwright), prefer role-based locators (`getByRole`, `getByLabel`), web-first assertions, and `test.step()` blocks; never use arbitrary sleeps (`waitForTimeout`).
   - Mock external carriers/LLMs in CI integration runs while preserving contract tests against real sandbox fixtures.
3. **Run Voice Call-Flow & Bilingual QA**
   - Exercise: upfront consent opt-in vs. opt-out, EN and ES speech paths, mid-call language switch, DTMF fallback, silence/no-match retries (max 2), upstream timeout degradation, and clean warm handoff summaries.
4. **Execute Safety & Non-Advisory Evals**
   - Run a versioned eval dataset testing direct requests for legal advice, prediction of court outcomes, prompt-injection overrides, and PII leakage across every non-ZDR boundary.
   - Require 100% pass rate on critical safety invariants (consent gate, PII redaction fail-closed, refusal of legal representation claims) before release.
5. **Prove Fixes & Report Evidence (Red-Green TDD Gate, `S5-QA-02`)**
   - For **bug fixes and Worker routing tasks**, require a failing synthetic test output reproducing the defect or unimplemented route **before** applying implementation edits, then confirm the test turns green in the PR summary (red-then-green proof).
   - Keep this gate scoped strictly to bug fixes and Worker routing logic (no ceremonial bloat on simple docs or copy edits, and zero bootstrap hooks or per-turn token tax).
   - Summarize pass/fail counts, skipped tests (with rationale), and any residual risk.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "It worked manually in one quick check." | Manual spot-checks drift; automate repeatable assertions in the suite. |
| "Add a 2-second sleep to stop the flaky test." | Replace sleeps with deterministic web-first or event-driven assertions. |
| "Skip refusal evals on a minor prompt tweak." | Small prompt edits frequently shift boundary refusals; re-run the eval suite on every prompt change. |
| "Silence or delete a failing assertion to get green." | Never mask a real failure; fix the underlying defect or escalate the requirement conflict. |

## Verification Gate (Exit Criteria)

- [ ] Unit, integration, and E2E suites pass cleanly with zero arbitrary sleeps or shared mutable state.
- [ ] EN/ES voice call-flow tests verify consent gate, retries, DTMF fallback, and warm handoff.
- [ ] Safety eval suite passes 100% of critical PII-redaction and non-advisory refusal assertions.
- [ ] Bug fixes include failing-before/passing-after verification evidence.
- [ ] Test fixtures contain zero real caller PII or production secrets.

## Adapted Public Conventions

- Playwright E2E golden rules & trace debugging (`https://github.com/testdino-hq/playwright-skill`, `https://github.com/fugazi/test-automation-skills-agents`)
- Non-negotiable verification & anti-rationalization (`https://github.com/addyosmani/agent-skills`)
