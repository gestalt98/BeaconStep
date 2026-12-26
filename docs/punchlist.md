# Pre-Fiscal-Sponsorship Engineering Punchlist ($0 Budget)

> **Status Note (ADR-002 / Sprint 6 Sync):** Live pilot services run on Cloudflare Workers + D1 (`migrations/0004_county_resources.sql`) per [ADR-001](adr/adr-001-sprint1-quota-policy.md) and [ADR-002](adr/adr-002-three-layer-prompt-separation.md). The Python `src/legalai_mesh/` and Partition B appliance items below are **Phase 2+ deferred reference work** and are not active pilot sprint targets unless explicitly pulled into a locked sprint plan.

All items below require **$0 out-of-pocket spend** and **no active EIN/cloud grant accounts**.

## Priority 1 - Repo & Core Hub Skeleton
- [x] Initialize `LegalAI` public repo layout, MIT `LICENSE`, `.gitignore`, `.env.example`, `pyproject.toml`, `docker-compose.yml`, and GitHub Actions CI
- [x] Scaffold PII-Stripping & Ephemeral Tokenization Gateway (`src/legalai_mesh/pii_gateway.py`)
- [x] Scaffold Hybrid Mesh Router with policy dispatch & credit-conservation fallback (`src/legalai_mesh/router.py`)
- [ ] Add optional Microsoft Presidio `AnalyzerEngine` and `LiteLLM` adapter wiring behind `gateway` extra flags

## Priority 2 - Memory Vault, UPL Guardrails & Knowledge Base
- [x] Scaffold local SQLite Episodic & Semantic Memory Vault (`src/legalai_mesh/memory_vault.py`)
- [x] Scaffold UPL & crisis-escalation guardrail module (`src/legalai_mesh/upl_guard.py`)
- [ ] Upgrade Memory Vault to SQLCipher / Postgres + `pgvector` schema migration
- [ ] Wire `eyecite` citation extraction & closed-book verification pipeline
- [ ] Verify and populate Sonoma County reentry resources (`data/sonoma_county/resources.json`)
- [ ] Build golden-set evaluation suite (15-20 synthetic court minute orders & reentry dialogues)

## Priority 3 - Telephony & Dual-Enclave Appliance Tooling
- [ ] Build Twilio.org Media Streams WebSocket handler + local `.wav` test harness
- [x] Prototype Partition B preemptive idle-cycle daemon policy (`src/legalai_mesh/partition_b_daemon.py`)
- [ ] Add live macOS GPU/unified-memory telemetry probe & KV-cache memory zeroing harness
- [ ] Author WireGuard mTLS Partition B egress template, macOS `pf` / VLAN rules, and initial `SKILL.md` legal packs
