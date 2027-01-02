import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { D1JourneyStore } from "../../src/adapters/store/d1-journey-store.js";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
import { D1CountyResourceStore } from "../../src/adapters/store/d1-resource-store.js";
import { formatResourceReferralSms } from "../../src/core/county-resources.js";
import { isGsm7Safe } from "../../src/voice/scripts.js";

function setupFullDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const mig of [
    "migrations/0001_milestones.sql",
    "migrations/0003_short_note_codes.sql",
    "migrations/0004_county_resources.sql",
    "migrations/0005_verify_sonoma_schedules.sql",
    "migrations/0006_unified_auth.sql",
    "migrations/0007_sms_nudge_telemetry.sql",
    "migrations/0009_caller_journeys.sql",
    "migrations/0010_recovery_journey_resources.sql",
  ]) {
    sqlite.exec(readFileSync(path.resolve(mig), "utf8"));
  }
  return createSqliteD1Adapter(sqlite);
}

describe("Sprint 9 Wave 1: Recovery Journeys D1 Store (#270) & Verified Sonoma Resources (#269)", () => {
  it("persists multiple concurrent journeys per anon_id with sms_slot, barrier_count, and atomic deleteCallerData erasure", async () => {
    const db = setupFullDb();
    const journeyStore = new D1JourneyStore(db, () => 1_767_350_000);
    const milestoneStore = new D1MilestoneStore(db, () => 1_767_350_000);
    const anonId = "anon_hash_0123456789abcdef";

    const food = await journeyStore.upsertJourneyState({
      anonId,
      journeyKey: "food",
      currentStep: 1,
      status: "referral_sent",
      locale: "en-US",
    });
    const idRec = await journeyStore.upsertJourneyState({
      anonId,
      journeyKey: "id_recovery",
      currentStep: 1,
      status: "referral_sent",
      locale: "en-US",
    });
    const phone = await journeyStore.upsertJourneyState({
      anonId,
      journeyKey: "free_cell_phone",
      currentStep: 1,
      status: "active",
      locale: "es-US",
    });

    expect(food.smsSlot).toBe(1);
    expect(idRec.smsSlot).toBe(2);
    expect(phone.smsSlot).toBe(3);

    // Update single journey barrier_count without disturbing sibling journeys
    const stuck = await journeyStore.upsertJourneyState({
      anonId,
      journeyKey: "id_recovery",
      currentStep: 1,
      status: "barrier_plan_b",
      incrementBarrier: true,
      locale: "en-US",
    });
    expect(stuck.barrierCount).toBe(1);
    expect(stuck.smsSlot).toBe(2);

    // Complete food journey -> excluded from listActiveJourneys
    await journeyStore.upsertJourneyState({
      anonId,
      journeyKey: "food",
      currentStep: 1,
      status: "completed",
      locale: "en-US",
    });
    const active = await journeyStore.listActiveJourneys(anonId);
    expect(active.map((j) => j.journeyKey)).toEqual(["id_recovery", "free_cell_phone"]);

    // Reject unknown journey keys fail-closed
    await expect(
      journeyStore.upsertJourneyState({
        anonId,
        journeyKey: "invalid_key" as never,
      }),
    ).rejects.toThrow(/Invalid journey_key/);

    // Atomic deleteCallerData erases caller_journeys alongside milestones
    await milestoneStore.upsertMilestone(anonId, "check_id_voucher");
    await milestoneStore.deleteCallerData(anonId);
    expect(await journeyStore.listAllJourneys(anonId)).toHaveLength(0);
    expect(await milestoneStore.listMilestoneSummaries(anonId)).toHaveLength(0);
  });

  it("seeds all 6 new Recovery Journey resources as verified and formats <= 160 GSM-7 EN/ES referral SMS for every verified row", async () => {
    const db = setupFullDb();
    const resourceStore = new D1CountyResourceStore(db);
    const verified = await resourceStore.listVerifiedResources("sonoma_ca");

    // 15 existing + 6 newly verified Recovery Journey rows = 21 verified rows
    expect(verified.length).toBe(21);
    const ids = new Set(verified.map((r) => r.id));
    for (const expectedId of [
      "sonoma-id-ca-dmv",
      "sonoma-phone-ca-lifeline",
      "sonoma-county-211",
      "sonoma-mental-health-behavioral-access",
      "sonoma-food-redwood-gospel-meals",
      "sonoma-food-st-vincent-dining",
    ]) {
      expect(ids.has(expectedId)).toBe(true);
    }

    for (const row of verified) {
      for (const locale of ["en-US", "es-US"] as const) {
        const sms = formatResourceReferralSms(row, locale);
        expect(sms, `SMS missing for ${row.id} (${locale})`).not.toBeNull();
        expect(sms!.length).toBeLessThanOrEqual(160);
        expect(isGsm7Safe(sms!)).toBe(true);
        expect(sms!).toContain(row.phone);
      }
    }
  });
});
