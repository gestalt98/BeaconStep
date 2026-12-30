# ADR-002: Strict 3-Layer Prompt Separation, D1 County Resource Ownership & Zero-Dependency Runtime Guards (Sprint 5)

- **Status:** Accepted (Sprint 5 `v1.0 LOCKED`, December 25, 2026)
- **Authors:** `beaconstep-architect`, `lead-swe`
- **Extends:** `docs/architecture.md` (ADR-001) and Addenda v2, v3, v4
- **Rulings Codified:** `S5-1`, `S5-2`, `S5-3`

---

## 1. Context

During Sprints 1 to 4, embedding county-specific resource directories, bracket placeholders (`[LOCAL_*]`, `[INITIATIVE_NAME]`), and runtime environment flag names (`STATIC_IVR_ONLY`, `ivr_only=false`) inside Markdown skill and prompt files created three structural problems:

1. **Byte-budget pressure on `BELEN_COMPILED_PROMPT`:** Mixing county phone lists into the system prompt crowded the `4,800`-byte Worker secret cap.
2. **Prefix-cache invalidation across counties and hour updates:** Changing a single local office's Thursday hours mutated the static system prompt bytes, invalidating provider prompt-prefix caching.
3. **Unresolved placeholder leak risk:** Any missed token substitution risked leaking `[BRACKET_VARS]` into live caller speech.

---

## 2. Decision (Rulings `S5-1`, `S5-2`, `S5-3`)

### Layer 1: TypeScript Code & Runtime Environment Own Flags and Routing
- Cloudflare Worker TypeScript (`src/index.ts`, `wrangler.toml`, Worker secrets) owns all runtime switches, feature gates, and routing logic (static IVR vs. post-PIN live inference, SMS activation, warm-handoff toggle).
- No `.md` skill or prompt file may name, branch on, or explain runtime environment flags.

### Layer 2: Cloudflare D1 Owns County & Local Resource Data
- County-specific phone numbers, intake hours, street addresses, eligibility notes, crisis priority, and verification status live strictly in Cloudflare D1 (`migrations/0004_county_resources.sql`), migrating off static `data/sonoma_county/resources.json`.
- **Zero KV namespaces (Ruling `S5-2`):** Query D1 directly via indexed reads (`WHERE county_code = ? AND verification_status = 'verified'`, ~2 to 5 ms I/O).
- **Single Post-Prefix Injection Path (Ruling `S5-2`):** Append the compact verified D1 resource block *after* the frozen static system prompt prefix (`resolveBelenSystemPrompt`) so static prefix bytes remain 100% identical across counties and hour updates. Defer LLM tool-calling (`get_local_resource`) to Sprint 6+ to protect the `1200 ms` Groq primary voice latency budget.
- **Zero Runtime Dependencies (Ruling `S5-2`):** Keep `package.json` `dependencies` strictly empty (`0` runtime packages); validate D1 resource payloads with pure TypeScript runtime type guards and offline JSON Schema checks in dev/CI.
- **Fail-Closed Fallback:** If D1 lookup fails or returns 0 verified rows, fall back deterministically to the static Legal Aid of Sonoma County + `988`/`911` core referral string without hallucinating numbers.

### Layer 3: Markdown Owns Only Timeless Instructions
- Public `.agents/skills/*/SKILL.md` files contain only timeless plain-English persona guidance, crisis escalation rules, language/accessibility tone, and California UPL/consent boundaries with zero `[BRACKET_VARS]` and zero runtime flag strings.
- Adding or swapping a county swaps Cloudflare D1 rows, never prompt Markdown.

---

## 3. Skill Audit Inventory (`.agents/skills/*/SKILL.md`)

All 9 tracked public skills were audited on December 26, 2026:
- **Already Clean (0 placeholders, 0 runtime flags):** `lead-swe`, `beaconstep-architect`, `beaconstep-voice-telephony`, `beaconstep-privacy-security`, `beaconstep-frontend-a11y`, `beaconstep-qa-evals`, `beaconstep-devops-deploy`.
- **Stripped & Reassigned in `S5-ARCH-01`:**

| File | Removed Token / Flag | Destination Layer |
| :--- | :--- | :--- |
| `.agents/skills/belen/SKILL.md` | `[INITIATIVE_NAME]`, `[DOMAIN]`, `[VOICE_AGENT_NAME]` | Timeless plain-English wording (Layer 3) + private overlay outside Git |
| `.agents/skills/belen/SKILL.md` | `[LOCAL_LEGAL_AID_NUMBERS]` | Cloudflare D1 `county_resources` (`0004_county_resources.sql`, Layer 2) |
| `.agents/skills/belen/SKILL.md` | `[WARM_HANDOFF_TARGET_E164]` | Runtime Worker secret (`WARM_HANDOFF_TARGET_E164`, Layer 1) |
| `.agents/skills/belen/SKILL.md` | `STATIC_IVR_ONLY="true"`, `ivr_only=false` | Worker TypeScript & `wrangler.toml` routing (Layer 1) |
| `.agents/skills/belen/SKILL.md` | `Cloudflare KV` compiler reference | Worker secret `BELEN_COMPILED_PROMPT` (Ruling `S4-7`, Layer 1) |
| `.agents/skills/beaconstep-jackie/SKILL.md` | `[FOUNDER_NAME]`, `[INITIATIVE_NAME]`, `[PILOT_REGION]` | Timeless plain-English wording (Layer 3) + private overlay in `BeaconStep-private` |

---

## 4. Cost, Privacy & Rollback Impact

- **Cost:** `$0.00` (existing Cloudflare D1 Free tier; zero KV namespaces; zero runtime npm dependencies).
- **Privacy / Retention:** `local` for D1 county resource catalog (public agency data only; zero caller PII, zero personal phone numbers).
- **Rollback:** `migrations/0004_county_resources.sql` is strictly expand-only; rolling back the Worker via `<version-id>` restores prior behavior in under 5 minutes without dropping D1 tables.
