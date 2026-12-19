# LegalAI - Hybrid Civic Compute Mesh

A zero-trust, dual-sided civic-tech architecture combining **grant-funded frontier cloud AI** (Google Vertex AI, AWS Bedrock, Hugging Face, Twilio.org) with **federated idle compute from air-gapped on-premises law firm appliances** to deliver free, persistent-memory voice reentry and legal navigation support for indigent and justice-involved individuals.

> **Status:** Pre-Fiscal-Sponsorship `$0`-Cost Scaffold (runs 100% locally in mock/offline mode with zero paid API keys or cloud spend).

## Core Architecture

1. **Indigent User Edge & Telephony (`Twilio.org` / Local Audio Harness):** Voice-first access from standard phones and Lifeline devices.
2. **Nonprofit Sovereign Hub:**
   - **PII-Stripping & Tokenization Gateway (`legalai_mesh.pii_gateway`):** Replaces names, phone numbers, SSNs, DOBs, case IDs, and booking IDs with ephemeral session tokens before any prompt leaves the hub.
   - **Encrypted Persistent Memory Vault (`legalai_mesh.memory_vault`):** Stores episodic check-in history and structured semantic facts (court dates, probation terms, ID-recovery checklists).
   - **Hybrid Mesh Router (`legalai_mesh.router`):** Policy-based workload dispatcher routing live voice/OCR to cloud tiers and latency-tolerant background work (or quota-overflow fallback) to on-premises Partition B nodes.
   - **UPL Guardrails (`legalai_mesh.upl_guard`):** Enforces strict educational/translation-only boundaries (no legal representation or strategy advice) and flags crisis/missed-court signals.
3. **Dual-Enclave On-Premises Law Firm Node (`legalai_mesh.partition_b_daemon`):**
   - **Partition A (Firm Vault):** 100% air-gapped enclave for privileged client discovery and RAG; preempts 100% of GPU/memory on demand.
   - **Partition B (Civic Worker):** Outbound-only WireGuard mTLS worker executing stateless, RAM-only inference when local GPU load is `<10%`.

## Quickstart ($0 Local Mode)

Requirements: Python 3.9+ (zero third-party dependencies required to run the core pipeline and unit tests).

```bash
cp .env.example .env
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

Optional extras for FastAPI/LiteLLM/Presidio/eyecite integrations:

```bash
pip install -e ".[gateway,legal,dev]"
pytest
```

## Documentation

- [Project Synthesis & Strategic Blueprint](docs/project-synthesis.md)
- [Architecture Overview](docs/architecture.md)
- [Pre-Fiscal-Sponsorship Engineering Punchlist](docs/punchlist.md)

## License

[MIT](LICENSE)
