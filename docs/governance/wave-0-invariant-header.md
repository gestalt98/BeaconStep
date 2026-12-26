# Wave 0 Invariant Header (BeaconStep)

Pass into downstream waves. Do NOT re-read full `covenants.md`, `gitops-policy.md`, or `sprint-XX-atomized-plan.md`.

- **Budget:** `$0` cash/overages; CI offline (`CI=true`, `OFFLINE_ONLY=true`).
- **Compliance:** AI identity + CA 632/632.7 consent + CA 6125-6126 UPL before capture/PIN; disclose non-ZDR pilot.
- **Safety:** Fail-closed Presidio `RedactionGate` (>400 ms / error -> static/handoff); 0 skipped critical tests.
- **Privacy/Logs:** Allowlist only (`cid`, `stage`, `status`, `ms` / `entity_count`). No PII, secrets, private paths, or Drive IDs publicly.
- **Hygiene:** Zero em/en-dashes (`\u2014`, `\u2013`).
- **UI/A11y:** WCAG AA `4.5:1` (AAA `7:1`), `320px` EN/ES, `48px` taps, `script-src 'self'`, zero storage.
- **GitOps:** ~100-250L slices, SHA-pinned Actions, `contents: read`; batch coupled UI slices; update `docs/sprint-status.md` once at wave closeout.
- **Quota Guardrail (S5-GOV-01):** Max 25 tool calls per vertical slice; stop and escalate if 2 consecutive test runs fail.
- **3-Layer & Dual Scoring:** Ruling S5-1 (TS/env flags, D1 resources, timeless .md); Modified Fibonacci Story Points pre-lock + offline closeout token calibration.
- **Wave Resets & Model Pinning (`#154`):** `/compact` or fresh session at wave boundaries (`CP-0..CP-3`); Planning=`Neon High`, Execution=`Neon Medium` (no high-context mid-thread switches).
