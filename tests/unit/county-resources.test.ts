import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import { D1CountyResourceStore } from "../../src/adapters/store/d1-resource-store.js";
import {
  COUNTY_RESOURCE_DOMAINS,
  FALLBACK_CORE_RESOURCE_CONTEXT,
  formatVerifiedResourceContext,
  validateCountyResourceRecord,
} from "../../src/core/county-resources.js";

function setupMigratedDb(): D1CountyResourceStore {
  const sqlite = new DatabaseSync(":memory:");
  const sql = readFileSync("migrations/0004_county_resources.sql", "utf8");
  sqlite.exec(sql);
  // Verify migration is idempotent when re-applied
  sqlite.exec(sql);
  return new D1CountyResourceStore(createSqliteD1Adapter(sqlite));
}

describe("S5-DATA-01: D1 county_resources migration, 7-domain seed & zero-dep guards", () => {
  it("applies 0004_county_resources.sql cleanly and covers all 7 pilot domains in EN/ES", async () => {
    const store = setupMigratedDb();
    const all = await store.listAllResources("sonoma_ca");
    expect(all.length).toBeGreaterThanOrEqual(13);

    const domains = new Set(all.map((r) => r.domain));
    for (const domain of COUNTY_RESOURCE_DOMAINS) {
      expect(domains.has(domain)).toBe(true);
    }

    for (const rec of all) {
      expect(validateCountyResourceRecord(rec).ok).toBe(true);
      expect(rec.hours_en.length).toBeLessThanOrEqual(80);
      expect(rec.hours_es.length).toBeLessThanOrEqual(80);
    }
  });

  it("returns strictly verified rows from listVerifiedResources and gates verify_before_live / conflicting_sources", async () => {
    const store = setupMigratedDb();
    const verified = await store.listVerifiedResources("sonoma_ca");
    expect(verified.length).toBe(5);
    expect(verified.every((r) => r.verification_status === "verified")).toBe(true);
    expect(verified.some((r) => r.phone === "TBD_VERIFY")).toBe(false);
    // Crisis lines appear first
    expect(verified[0]?.crisis_priority).toBe(1);
    expect(verified[1]?.crisis_priority).toBe(1);
  });

  it("filters verified resources by domain cleanly", async () => {
    const store = setupMigratedDb();
    const legal = await store.listVerifiedResources("sonoma_ca", "legal_aid");
    expect(legal.length).toBe(3);
    expect(legal.map((r) => r.phone)).toContain("(707) 542-1290");
    const housing = await store.listVerifiedResources("sonoma_ca", "housing");
    expect(housing.length).toBe(0);
  });

  it("rejects malformed phones, TBD_VERIFY on verified records, and unknown statuses", () => {
    const badPhone = validateCountyResourceRecord({
      id: "bad-phone",
      county_code: "sonoma_ca",
      domain: "legal_aid",
      name_en: "Test",
      name_es: "Prueba",
      phone: "not-a-phone",
      address: "",
      hours_en: "Mon-Fri",
      hours_es: "Lun-Vie",
      verification_status: "verified",
      last_verified_date: "2026-12-25",
      notes_en: "",
      notes_es: "",
      crisis_priority: 0,
    });
    expect(badPhone.ok).toBe(false);

    const unverifiedMarkedVerified = validateCountyResourceRecord({
      id: "tbd-verified",
      county_code: "sonoma_ca",
      domain: "housing",
      name_en: "Test",
      name_es: "Prueba",
      phone: "TBD_VERIFY",
      address: "",
      hours_en: "Mon-Fri",
      hours_es: "Lun-Vie",
      verification_status: "verified",
      last_verified_date: null,
      notes_en: "",
      notes_es: "",
      crisis_priority: 0,
    });
    expect(unverifiedMarkedVerified.ok).toBe(false);

    const badStatus = validateCountyResourceRecord({
      id: "bad-status",
      county_code: "sonoma_ca",
      domain: "court",
      name_en: "Test",
      name_es: "Prueba",
      phone: "988",
      address: "",
      hours_en: "24/7",
      hours_es: "24/7",
      verification_status: "draft",
      last_verified_date: null,
      notes_en: "",
      notes_es: "",
      crisis_priority: 0,
    });
    expect(badStatus.ok).toBe(false);
  });

  it("formats compact EN/ES verified resource context and falls back cleanly when empty", async () => {
    const store = setupMigratedDb();
    const verified = await store.listVerifiedResources("sonoma_ca");

    const enBlock = formatVerifiedResourceContext(verified, "en-US");
    expect(enBlock).toContain("988");
    expect(enBlock).toContain("(707) 542-1290");
    expect(enBlock).not.toContain("TBD_VERIFY");

    const esBlock = formatVerifiedResourceContext(verified, "es-US");
    expect(esBlock).toContain("Contactos locales verificados");
    expect(esBlock).toContain("(707) 542-1290");

    expect(formatVerifiedResourceContext([], "en-US")).toBe(
      FALLBACK_CORE_RESOURCE_CONTEXT["en-US"],
    );
    expect(formatVerifiedResourceContext([], "es-US")).toBe(
      FALLBACK_CORE_RESOURCE_CONTEXT["es-US"],
    );
  });

  it("applies 0005_verify_sonoma_schedules.sql idempotently, promotes 10 rows to verified across all 7 domains, and keeps coordinated entry gated", async () => {
    const sqlite = new DatabaseSync(":memory:");
    const sql4 = readFileSync("migrations/0004_county_resources.sql", "utf8");
    const sql5 = readFileSync("migrations/0005_verify_sonoma_schedules.sql", "utf8");
    sqlite.exec(sql4);
    sqlite.exec(sql5);
    // Verify 0005 is strictly idempotent when re-applied
    sqlite.exec(sql5);
    const store = new D1CountyResourceStore(createSqliteD1Adapter(sqlite));

    const all = await store.listAllResources("sonoma_ca");
    expect(all.length).toBe(16);
    for (const rec of all) {
      expect(validateCountyResourceRecord(rec).ok).toBe(true);
      expect(rec.hours_en.length).toBeLessThanOrEqual(80);
      expect(rec.hours_es.length).toBeLessThanOrEqual(80);
    }

    const verified = await store.listVerifiedResources("sonoma_ca");
    expect(verified.length).toBe(15);
    expect(verified.every((r) => r.verification_status === "verified")).toBe(true);
    expect(verified.some((r) => r.phone === "TBD_VERIFY")).toBe(false);

    // Every single one of the 7 pilot domains now has at least one verified resource
    const verifiedDomains = new Set(verified.map((r) => r.domain));
    for (const domain of COUNTY_RESOURCE_DOMAINS) {
      expect(verifiedDomains.has(domain)).toBe(true);
    }

    // Coordinated entry stays verify_before_live until independently confirmed
    expect(await store.getVerifiedResourceById("sonoma-housing-coordinated-entry")).toBeNull();
    // Newly verified housing, food, medical, human_services, court, and legal_aid rows are live
    const housing = await store.listVerifiedResources("sonoma_ca", "housing");
    expect(housing.map((r) => r.phone)).toEqual(
      expect.arrayContaining(["(707) 765-6530", "(707) 308-4684", "(707) 565-7500"]),
    );
    const medical = await store.getVerifiedResourceById("sonoma-medical-human-services");
    expect(medical?.phone).toBe("(707) 565-2715");
    expect(medical?.hours_en).toContain("Thu closed");
  });
});
