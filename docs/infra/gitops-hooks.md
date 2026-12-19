# BeaconStep Local GitOps Hooks (S2-DEVOPS-01)

Activate zero-dependency local pre-commit hygiene hooks in one command from the repository root:

```bash
git config core.hooksPath .githooks
```

## What `.githooks/pre-commit` Enforces

1. **Protected `main` guard:** Blocks direct commits on `main`.
2. **Sprint-parameterized branch naming:** Requires `<type>/s<sprint>-<task-id>-<short-slug>` (for example `feat/s2-arch-02-worker-entrypoint`).
3. **Staged public-repo hygiene (`scripts/check-public-hygiene.sh --staged`):** Fails closed on:
   - Unicode em-dashes (`U+2014`) and en-dashes (`U+2013`)
   - Forbidden private directories, private context overlays, `.env` files (except `.env.example`), key/cert/WireGuard files, audio files, and local SQLite DB artifacts
   - Internal Google Drive or Google Docs URLs
   - Plaintext secret patterns (OpenAI, GitHub PAT, Google API, AWS access keys, PEM private keys)

Note: Local hooks provide immediate developer feedback; `.github/workflows/ci.yml` enforces the same checks as the authoritative merge gate.
