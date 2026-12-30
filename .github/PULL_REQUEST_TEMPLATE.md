## Summary

- **Task ID:** `S2-...`
- **Owner Skill:** `lead-swe` / `beaconstep-...`
- **Retention Tier:** `local` | `redacted_non_zdr` | `zdr`
- **Budget Impact:** `$0` upfront cash, `$0` overages
- **Linked Issue(s):** Closes # (or Refs #)

## Verification Evidence (Fresh Command Output)

Paste reproducible verification results tied to the latest commit SHA (never bare "tested locally"):

- [ ] `npm run check:static` (typecheck + lint + zero-dash): PASS
- [ ] `npm test` (Vitest offline suite, 0 skipped): PASS
- [ ] `PYTHONPATH=.:src python3 -m unittest discover -s tests -v`: PASS
- [ ] Additional verification proof (if applicable):

## Card-Completeness DoD (Covenants v1.2) & GitOps Checklist

- [ ] Branch follows `<type>/s<sprint>-<task-id>-<short-slug>` and stays vertically sliced (~100 to 250 lines where practical)
- [ ] GitHub Projects board card moved in real time (`Ready` -> `In progress` -> `In review`) and will move to `Done` on squash-merge
- [ ] Zero unresolved `Critical` or `Required` findings from 5-axis review
- [ ] Zero em-dashes, zero en-dashes, zero real PII, zero secrets, zero private context overlays, and zero internal document URLs
- [ ] Offline-first `$0` lock preserved (zero automated live external API calls in CI; zero skipped critical safety checks)
- [ ] Cloud QA (`qa:cloud` / `ai-studio-sprint-gate.yml`, if triggered): artifact summary reviewed as an **advisory signal only**; final merge/compliance sign-off completed via local `agy` private-context review
- [ ] Advisory: updated `docs/sprint-status.md` (if a task or stop/go checkpoint transitioned)
