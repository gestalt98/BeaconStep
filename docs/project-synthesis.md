# LegalAI — Project Synthesis & Strategic Blueprint

> Synthesized from the active planning, architecture, partnership, and commercial documents in `projects/Legal AI` (Google Drive).

## Source Documents

| Document | Focus | Google Doc |
| --- | --- | --- |
| **Fiscal Sponsorship & Grant Concept Note** | Problem statement, hybrid mesh overview, founder background, Phase 1 pilot, donor asks | [Open Doc](https://docs.google.com/document/d/1Mw07v8Ggc8olkux7DNXMNme0yfUUh6plyLhNdbmK0vc/edit) |
| **Unified Nonprofit Architecture & Hybrid Civic Compute Mesh** | Technical architecture, workload routing policy, dual-partition hardware isolation, sustainability flywheel | [Open Doc](https://docs.google.com/document/d/1cMHPq3_XUNy6U_lddLMxX88g7M3stcH5Kn_grYE9c6U/edit) |
| **Project Blueprint & Roadmap** | Vision, 4 architectural pillars, Sonoma County ecosystem strategy, 30-day action plan | [Open Doc](https://docs.google.com/document/d/1TYbDG425AUdtxXFYWYlQfNRR-ihHrSfXhodmV8zACBQ/edit) |
| **Operational Parameters & Partnership Framework** | Zero-capital rules, multi-cloud grant strategy, 3-tier partner matrix, 12-week phased roadmap | [Open Doc](https://docs.google.com/document/d/1QGqdXNaFSHUpecHEI0BB0A6EfEnR7bbAVfJ_s_u3Wn8/edit) |
| **Customer One-Page (Hybrid Civic Mesh Edition)** | 10-attorney firm TCO vs. Co:Counsel/Harvey AI, billable ROI, ABA Rule 1.6 compliance | [Open Doc](https://docs.google.com/document/d/1TxWMuaXyF07cSZmAPxben6f7Q3uO-hMvQnglWaQXsmI/edit) |
| **Step 1 - Fiscal Sponsorship & Cloud Credit Launch** | Immediate sponsor shortlist, outreach template, post-EIN grant queue, zero-cost repo quick win | [Open Doc](https://docs.google.com/document/d/1MRDmjVaYLwnz9RxyAdcvX_O7GP---498MOSIQXITVdQ/edit) |

*(Sibling artifacts in Drive—the `obs/` archive of superseded drafts and the `Sonoma County Civil and Criminal Attorneys - Prospect List` spreadsheet—were excluded from this synthesis.)*

---

## 1. Mission, Problem & Founder Context

### The Justice & Reentry Information Chasm
Every year, millions of low-income individuals navigate the criminal justice system and transition out of incarceration with minimal legal or administrative support:
- Overwhelmed public defenders leave defendants struggling to interpret court minute orders, bail conditions, and probation terms.
- Newly released individuals—often facing mental health crises, housing instability, low literacy, or limited digital access—must coordinate fragmented social services and strict compliance schedules alone.
- A single missed court date or misunderstood probation condition frequently triggers re-incarceration.
- Cash-strapped legal aid clinics and public defender offices cannot afford commercial cloud legal AI tools, which carry steep per-seat subscriptions and raise client-confidentiality concerns.

### Target Population & Geography
- **Primary Users:** Indigent defendants, incarcerated individuals preparing for release, and justice-involved adults in reentry.
- **Launch Anchor:** Santa Rosa / Sonoma County, California, expanding from local reentry and indigent defense partnerships.

### Founder & Leadership
**Lee Clark** (Founder & Principal Architect) is a systems engineer and technology leader based in Santa Rosa, California, who experienced incarceration in Sonoma County during a mental health crisis in 2025. The initiative pairs distributed systems engineering with firsthand knowledge of county jail and reentry friction.

---

## 2. Zero-Capital Operational Guardrails & Compliance

Every architectural and organizational choice is governed by four strict pre-capital constraints:

1. **Zero Out-of-Pocket Compute (`$0` Personal Capital):** No personal credit card spend for LLM APIs, telephony, or hosting. Cloud inference is funded exclusively through non-dilutive nonprofit credit grants, while baseline background compute is offloaded to federated idle cycles on partner on-premises appliances.
2. **Multi-Provider Abstraction (No Vendor Lock-In):** An OpenAI-compatible routing gateway (e.g., LiteLLM or custom FastAPI broker) dynamically shifts workloads across **Google Vertex AI**, **AWS Bedrock**, **Hugging Face Inference Endpoints**, and **on-premises Mac Studio nodes** based on real-time credit balances, latency targets, and model strengths.
3. **Strict UPL & Legal Entity Shield:** Because the founder is on formal probation, operational hygiene is critical. The platform operates strictly as an **educational, translation, and organizational tool**—never providing legal advice or representation—and must be housed under an established **501(c)(3) Fiscal Sponsor** to shield individuals from personal liability.
4. **PII Stripping & Zero-Data-Retention:** All cloud providers must operate under enterprise zero-retention terms (training and prompt logging disabled), and user prompts are stripped of PII at the Sovereign Hub before any external API or Partition B worker call.

---

## 3. Unified Hybrid Civic Compute Mesh Architecture

The ecosystem pairs **grant-funded frontier cloud AI** with **federated idle compute from air-gapped on-premises law firm appliances** under a single 501(c)(3) nonprofit umbrella.

### Core Architectural Layers

1. **Indigent User Edge & Telephony Layer:**
   - Standard telephone and Lifeline ("Obama") phone access via **Twilio.org** voice streams, removing literacy, smartphone, and UI barriers.
   - Cloud/open-weight Speech-to-Text and empathic Text-to-Speech (Google Cloud Speech, AWS Transcribe/Polly, or Hugging Face Whisper-large-v3 / Parler-TTS) tuned for noisy environments and diverse accents.
2. **Nonprofit Sovereign Hub (AWS / GCP Nonprofit Cloud):**
   - **PII-Stripping & Tokenization Gateway** ([pii_gateway.py](../src/legalai_mesh/pii_gateway.py)): Strips names, phone numbers, case numbers, dates of birth, and booking IDs, substituting ephemeral session tokens before dispatch.
   - **Encrypted Persistent Memory Vault** ([memory_vault.py](../src/legalai_mesh/memory_vault.py)): Maintains both **episodic memory** (past conversations, emotional state, check-in milestones) and **structured semantic/fact memory** (probation terms such as search clauses and stay-away orders, community service hours, court dates, public defender contacts, medication/mental-health appointments, and vital-document checklists for Birth Certificate, SSN card, and State ID).
   - **Intelligent Hybrid Mesh Router** ([router.py](../src/legalai_mesh/router.py)): Policy-based workload dispatcher balancing sub-500ms voice responsiveness against cloud credit preservation.
   - **UPL & Crisis Guardrails** ([upl_guard.py](../src/legalai_mesh/upl_guard.py)): Translates court legalese and explains procedural steps (e.g., California Penal Code § 1203.4 expungement) via closed/grounded RAG while blocking legal representation and flagging crisis or missed-court risks.
3. **Dual-Enclave On-Premises Law Firm Node (Apple Mac Studio M3/M5 Ultra):**
   - **Partition A — Law Firm Private Vault:** 100% air-gapped (VLAN isolated, all outbound internet blocked at host firewall) on encrypted APFS volumes holding police reports, discovery, briefs, and local RAG indexes. Claims **Priority 1 preemptive access** to 100% of GPU and unified memory the millisecond an attorney submits a query.
   - **Partition B — Civic Compute Worker Node** ([partition_b_daemon.py](../src/legalai_mesh/partition_b_daemon.py)): Connects via an **outbound-only WireGuard mTLS tunnel** (zero inbound ports) when local GPU utilization is `<10%`. Executes **stateless, RAM-only inference** (e.g., DeepSeek-V4-Flash) using shared read-only weights, with zero filesystem access to Partition A and immediate KV-cache wipe after each response.

### Workload Dispatch Policy

| Workload Type | Primary Target | Rationale & Model Selection |
| --- | --- | --- |
| **Live Conversational Voice Turns** | **Google Vertex AI** (Gemini Flash/Pro) or **AWS Bedrock** (Claude Haiku/Sonnet) | Sub-500ms Time-to-First-Token (TTFT) for natural phone turns and crisis de-escalation |
| **Court Minute Order OCR & Translation** | **Google Vertex AI** (Multimodal Gemini) or **Hugging Face** (LayoutLM / Legal-LLM) | Multimodal parsing of photographed/scanned court forms into plain-English explanations |
| **Speech-to-Text & Empathic TTS** | **Hugging Face Endpoints** (Whisper-v3 / Parler-TTS) or **AWS/GCP Speech** | High accuracy across diverse accents, noisy shelters/streets, and institutional phone lines |
| **Nightly Memory Consolidation & RAG** | **On-Premises Nodes** (Partition B — DeepSeek-V4-Flash) | Asynchronous summarization of histories and local resource indexing at **$0 cloud token cost** |
| **Cloud Credit Conservation Fallback** | **On-Premises Nodes** (Partition B — DeepSeek-V4-Flash) | Absorbs overflow traffic when monthly cloud API quotas approach thresholds (stretching credits 3x–5x) |

---

## 4. Nonprofit Sustainability & Law Firm Economics

### Earned Revenue + Cloud Grant Flywheel
1. **In-Kind Cloud & Telephony Grants:** Google for Nonprofits, AWS Imagine Grant, Hugging Face Compute Grants, and Twilio.org fund Sovereign Hub hosting, frontier inference, and voice minutes.
2. **Turnkey Appliance Deployment (Unrestricted Earned Revenue):** Private criminal and civil practices purchase their own Mac Studio hardware directly and pay the nonprofit a **$8,500–$15,000 one-time setup & integration fee** (air-gap hardening, local RAG indexing, and legal skill packs).
3. **Tiered Support & Civic Mesh Partner Discount (`$300–$1,500/mo`):** Covers offline model updates and legal `SKILL.md` refreshes. Firms keeping Partition B active during idle off-hours receive a **40% monthly retainer discount** (`$300/mo` vs. `$500/mo` standard tier), expanding the Civic Mesh.
4. **Philanthropic Hardware Grants for Public Interest:** Foundation grants place free Mac Studio appliances inside **Legal Aid of Sonoma County** and the **Sonoma County Public Defender's Office**, reducing indigent defense workloads while adding high-capacity Civic Mesh nodes.

### 3-Year Total Cost of Ownership (10-Attorney Firm Benchmark)

| Cost Category | Thomson Reuters Co:Counsel (`~$300/seat/mo`) | Harvey AI (`~$400/seat/mo`) | On-Premises Appliance (Standard) | On-Premises Appliance (Civic Mesh Partner Tier) |
| --- | --- | --- | --- | --- |
| **Dedicated Hardware (One-Time)** | `$0` (Cloud-hosted) | `$0` (Cloud-hosted) | `$10,799` (Mac Studio M5 Ultra, 256GB RAM — Firm Owned) | `$10,799` (Mac Studio M5 Ultra, 256GB RAM — Firm Owned) |
| **Turnkey Setup & Integration** | Included / Custom | Included / Custom | `$8,500` | `$8,500` |
| **Year 1–3 Support / Seat Fees** | `$36,000/yr` | `$48,000/yr` | `$6,000/yr` (`$500/mo`) | `$3,600/yr` (`$300/mo`) |
| **3-Year Total Outlay** | **`$108,000`** | **`$144,000`** | **`$37,299`** | **`$30,099`** |
| **3-Year Net Savings** | — | — | **`$70,701–$106,701` (65%–74% less)** | **`$77,901–$113,901` (72%–79% less)** |

- **Zero Marginal Seat Cost:** Adding 5 new attorneys or paralegals adds `$18,000–$24,000/year` on cloud SaaS versus `$0` on a firm-owned appliance.
- **Billable Capacity ROI:** Saving a conservative **3 hours/week per attorney** (30 hrs/week; 1,500 hrs/year across 10 attorneys) on motion drafting, deposition summaries, and contract redlining—and converting just 25% of reclaimed hours at `$300/hr`—yields **`$112,500/year`** in added billable capacity (**4.4x first-year return**, under 6-week payback).
- **ABA Rule 1.6 & Audit Protection:** Eliminates third-party cloud custody questions and DPA renewals for privileged firm data.

---

## 5. Strategic Partnership Matrix

| Tier | Partners | Role in Ecosystem |
| --- | --- | --- |
| **Tier 1: Regional (Sonoma County & North Bay)** | **Sonoma County Public Defender's Office**, **Legal Aid of Sonoma County**, **Catholic Charities of Santa Rosa** (*Sam Jones Hall*), **InterFaith Shelter Network**, **Buckelew Programs**, Sonoma County Probation | Grant-funded air-gapped appliances; civil/reentry UPL guardrail auditing (eviction, benefits, expungement); local resource verification; 15–20 participant voice pilot |
| **Tier 2: Cloud & AI Ecosystem** | **Google.org / Google for Nonprofits**, **AWS Imagine Grant & Activate**, **Hugging Face Civic Tech**, **Twilio.org Impact Access** | Frontier model & speech credits, VPC hosting, `$500+` Twilio kickstarter voice credits, solution-architect review for zero-data-retention and routing |
| **Tier 3: National Justice-Tech & Lived-Experience Allies** | **Stanford Legal Design Lab**, **Suffolk University LIT Lab**, **Unlocked Labs**, **The Last Mile**, **Defy Ventures** | Validated access-to-justice prompt frameworks, joint grant proposals, peer mentorship, and founder philanthropic credibility |

---

## 6. Fiscal Sponsorship & 12-Week Execution Roadmap

### Immediate Step 1: Fiscal Sponsorship (10–14 Day Target)
Apply simultaneously to 2–3 zero-upfront-fee California / civic-tech fiscal sponsors to obtain an active 501(c)(3) umbrella EIN and tax-exempt determination letter:
- **Social Good Fund** *(Richmond, CA)* — Specializes in California social justice, reentry, and earned-revenue models (~7–9% administrative fee, `$0` to apply).
- **Open Collective Foundation (OCF) / Open Source Collective (OSC)** — Fast onboarding and transparent ledger for open-source civic tech (hybrid router & dual-enclave daemon).
- **Community Partners** *(Los Angeles / California Statewide)* — Established sponsor for civic innovation, legal access, and human-services pilots.

### Immediate Post-EIN Grant Queue (Same-Day Submission)
1. **TechSoup Validation** *(~3–5 business days; gateway for Google & Microsoft nonprofit validation)*
2. **Google for Nonprofits & Google Cloud Credits** *(Vertex AI / Gemini + Cloud Speech)*
3. **AWS Imagine Grant / AWS Nonprofit Credit Program** *(Amazon Bedrock + Sovereign Hub VPC)*
4. **Twilio.org Impact Access Program** *(Voice credits + discounted SIP/PSTN minutes)*
5. **Hugging Face Civic Tech / Compute Grant** *(Inference Endpoints & ZeroGPU)*

### Phased Rollout Plan

| Phase | Timeline | Key Deliverables |
| --- | --- | --- |
| **Phase 1: Legal Shield & Credit Activation** | Weeks 1–3 | Submit Concept Note to 2–3 fiscal sponsors; secure 501(c)(3) EIN; submit Google, AWS, Hugging Face, and Twilio.org applications; maintain public GitHub MVP repo as a zero-cost credibility asset |
| **Phase 2: Hybrid Orchestrator & Anchor Partner** | Weeks 3–6 | Wire live LiteLLM/Presidio/SQLite-or-Postgres Sovereign Hub router and macOS Partition A/B daemon; formalize one Sonoma County reentry or legal-aid design partner |
| **Phase 3: Pilot Launch & Firm Appliances** | Weeks 6–12 | Onboard 15–20 Sonoma County reentry participants on donated cloud/telephony credits (measuring missed-court reduction and continuity); deploy initial 2–3 air-gapped appliances to local defense firms |
