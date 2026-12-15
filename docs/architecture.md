# Architecture Overview: Hybrid Civic Compute Mesh

```text
+-----------------------------------------------------------------------------------+
|                        INDIGENT USER EDGE & TELEPHONY LAYER                       |
|   [Standard Phone / Lifeline Device] ---> [Twilio.org Voice] ---> [STT / TTS]     |
+-----------------------------------------+-----------------------------------------+
                                          | (Encrypted Audio / Text)
                                          v
+-----------------------------------------------------------------------------------+
|               NONPROFIT SOVEREIGN HUB (AWS / GCP Nonprofit Cloud)                 |
|  1. PII Stripping & Tokenization Gateway (Presidio / Custom NER)                  |
|  2. Encrypted Persistent Memory Vault (Episodic & Semantic Graph/Vector DB)       |
|  3. Intelligent Hybrid Mesh Router (LiteLLM / Policy-Based Workload Dispatcher)   |
+-------+-------------------------+-------------------------+-----------------------+
        |                         |                         |
        | (Frontier / Multimodal) | (Open-Weight / Audio)   | (Batch / Fallback / RAG)
        v                         v                         v
+---------------+         +---------------+         +-------------------------------+
| GOOGLE CLOUD  |         |  AWS BEDROCK  |         |  ON-PREMISES LAW FIRM NODE    |
|  (Vertex AI)  |         | & HUGGINGFACE |         |   (Mac Studio M3/M5 Ultra)    |
| - Gemini Pro  |         | - Claude/Llama|         | +---------------------------+ |
| - Vision OCR  |         | - HF Endpoints|         | | PARTITION B (Civic Worker)| |
| - Low-Latency |         | - Whisper/TTS |         | | - WireGuard Egress Tunnel | |
+---------------+         +---------------+         | | - Stateless RAM-Only      | |
                                                    | | - Idle GPU Cycles (<10%)  | |
                                                    | +---------------------------+ |
                                                    |   === HARDWARE / OS WALL ===  |
                                                    | +---------------------------+ |
                                                    | | PARTITION A (Firm Vault)  | |
                                                    | | - 100% AIR-GAPPED VLAN    | |
                                                    | | - Privileged Discovery/RAG| |
                                                    | +---------------------------+ |
                                                    +-------------------------------+
```

## Workload Dispatch Policy

| Workload Type | Primary Target | Rationale |
| --- | --- | --- |
| Live Conversational Voice Turns | Google Vertex AI / AWS Bedrock | Sub-500ms TTFT for natural phone turns and crisis de-escalation |
| Court Minute Order OCR & Translation | Google Vertex AI / Hugging Face | Multimodal parsing of photographed/scanned court forms |
| Speech-to-Text & Empathic TTS | Hugging Face / Cloud Speech | Accuracy across diverse accents and noisy phone environments |
| Nightly Memory Consolidation & RAG | Partition B (On-Premises) | Asynchronous summarization at $0 cloud token cost |
| Credit Conservation Fallback | Partition B (On-Premises) | Absorbs traffic when monthly cloud quota approaches thresholds |

## UPL & Privacy Guardrails

- **Legal Information Only:** The voice companion translates court terminology, explains procedural steps (e.g., California Penal Code § 1203.4 expungement), and tracks client-provided dates/obligations without providing legal advice or representation.
- **Zero-Retention & PII Stripping:** Raw names, phone numbers, case numbers, DOBs, and booking IDs are tokenized at the Sovereign Hub before any external API or Partition B call.
- **Dual-Enclave Isolation (ABA Rule 1.6):** Partition A remains air-gapped with zero outbound internet; Partition B executes stateless RAM-only inference with immediate preemption and KV-cache wipe.
