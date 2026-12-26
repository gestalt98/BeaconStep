import { describe, expect, it } from "vitest";
import {
  runThreeLayerCheck,
  scanSkillMarkdown,
  validateCountyResourcesMigration,
} from "../../scripts/check-three-layer-hygiene.mjs";

describe("S5-QA-01: 3-layer prompt hygiene & D1 county_resources CI gate", () => {
  it("passes cleanly on the real repository .agents/skills/ and migrations/0004_county_resources.sql", () => {
    const result = runThreeLayerCheck();
    expect(result.filesScanned).toBeGreaterThanOrEqual(9);
    expect(result.violations).toEqual([]);
  });

  it("fails cleanly on intentionally injected [LOCAL_TEST_VAR] and runtime flag strings", () => {
    const badSkill = [
      "# Test Skill",
      "Call [LOCAL_TEST_VAR] for help.",
      "Set STATIC_IVR_ONLY=\"true\" or SMS_ENABLED=\"false\" and ivr_only=false.",
    ].join("\n");

    const violations = scanSkillMarkdown(badSkill, ".agents/skills/test/SKILL.md");
    expect(violations.some((v) => v.includes("[LOCAL_TEST_VAR]"))).toBe(true);
    expect(violations.some((v) => v.includes("STATIC_IVR_ONLY"))).toBe(true);
    expect(violations.some((v) => v.includes("SMS_ENABLED"))).toBe(true);
    expect(violations.some((v) => v.includes("ivr_only="))).toBe(true);
  });

  it("fails cleanly on invalid D1 resource records (verified TBD_VERIFY, NULL last_verified_date, or missing domains)", () => {
    const badSql = `
      CREATE TABLE county_resources (
        id TEXT PRIMARY KEY, county_code TEXT, domain TEXT, name_en TEXT, name_es TEXT,
        phone TEXT, hours_en TEXT, hours_es TEXT, verification_status TEXT,
        last_verified_date TEXT, crisis_priority INTEGER
      );
      INSERT INTO county_resources VALUES (
        'bad-1', 'sonoma_ca', 'housing', 'Test', 'Prueba', 'TBD_VERIFY', '24/7', '24/7', 'verified', NULL, 0
      );
    `;
    const violations = validateCountyResourcesMigration(badSql);
    expect(violations.some((v) => v.includes("invalid phone"))).toBe(true);
    expect(violations.some((v) => v.includes("last_verified_date"))).toBe(true);
    expect(violations.some((v) => v.includes("missing required domain"))).toBe(true);
  });
});
