import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import { D1CountyResourceStore } from "../../src/adapters/store/d1-resource-store.js";
import {
  FALLBACK_CORE_RESOURCE_CONTEXT,
  formatVerifiedResourceContext,
} from "../../src/core/county-resources.js";
import {
  resolveBelenSystemPrompt,
  resolveFrozenBelenPrefix,
} from "../../src/voice/promptLoader.js";

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function setupDb(): { sqlite: DatabaseSync; store: D1CountyResourceStore } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0004_county_resources.sql", "utf8"));
  return { sqlite, store: new D1CountyResourceStore(createSqliteD1Adapter(sqlite)) };
}

describe("S5-VOICE-01: Post-prefix D1 resource injection & prefix-cache stability", () => {
  it("preserves byte-identical static prompt prefix across counties and D1 hour updates", async () => {
    const { sqlite, store } = setupDb();
    const compiled = "You are Belen, a calm legal navigation guide. Provide general steps only.";

    const sonomaRows = await store.listVerifiedResources("sonoma_ca");
    const sonomaCtx = formatVerifiedResourceContext(sonomaRows, "en-US");
    const promptBefore = resolveBelenSystemPrompt("en-US", compiled, sonomaCtx);

    // Mutate D1 hours for Sonoma and add a second verified county (marin_ca)
    sqlite
      .prepare("UPDATE county_resources SET hours_en = 'Mon-Thu 9am-4pm' WHERE id = ?")
      .run("sonoma-legal-aid-main");
    sqlite
      .prepare(
        "INSERT INTO county_resources (id, county_code, domain, name_en, name_es, phone, address, hours_en, hours_es, verification_status, last_verified_date, notes_en, notes_es, crisis_priority) " +
          "VALUES ('marin-legal-aid', 'marin_ca', 'legal_aid', 'Legal Aid of Marin', 'Legal Aid de Marin', '(415) 492-0230', '', 'Mon-Fri 9am-5pm', 'Lun-Vie 9am-5pm', 'verified', '2026-12-25', '', '', 0)",
      )
      .run();

    const sonomaUpdatedCtx = formatVerifiedResourceContext(
      await store.listVerifiedResources("sonoma_ca"),
      "en-US",
    );
    const marinCtx = formatVerifiedResourceContext(
      await store.listVerifiedResources("marin_ca"),
      "en-US",
    );

    const promptAfterUpdate = resolveBelenSystemPrompt("en-US", compiled, sonomaUpdatedCtx);
    const promptMarin = resolveBelenSystemPrompt("en-US", compiled, marinCtx);

    const frozenPrefix = resolveFrozenBelenPrefix("en-US", compiled);
    expect(promptBefore.startsWith(frozenPrefix)).toBe(true);
    expect(promptAfterUpdate.startsWith(frozenPrefix)).toBe(true);
    expect(promptMarin.startsWith(frozenPrefix)).toBe(true);

    // Prefix hash stays byte-identical across all three prompts
    expect(sha256(promptBefore.slice(0, frozenPrefix.length))).toBe(sha256(frozenPrefix));
    expect(sha256(promptAfterUpdate.slice(0, frozenPrefix.length))).toBe(sha256(frozenPrefix));
    expect(sha256(promptMarin.slice(0, frozenPrefix.length))).toBe(sha256(frozenPrefix));

    // Appended dynamic suffix reflects updated D1 data cleanly
    expect(promptAfterUpdate).toContain("Mon-Thu 9am-4pm");
    expect(promptMarin).toContain("(415) 492-0230");
    expect(promptBefore).not.toContain("TBD_VERIFY");
  });

  it("fails closed to static Legal Aid + 988/911 core context when D1 returns 0 verified rows", async () => {
    const { store } = setupDb();
    const emptyCountyRows = await store.listVerifiedResources("unknown_county");
    const ctxEn = formatVerifiedResourceContext(emptyCountyRows, "en-US");
    const ctxEs = formatVerifiedResourceContext(emptyCountyRows, "es-US");

    expect(ctxEn).toBe(FALLBACK_CORE_RESOURCE_CONTEXT["en-US"]);
    expect(ctxEs).toBe(FALLBACK_CORE_RESOURCE_CONTEXT["es-US"]);
  });
});
