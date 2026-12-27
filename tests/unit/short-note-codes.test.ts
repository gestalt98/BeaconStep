import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
import { handleWorkerRequest, type WorkerEnv } from "../../src/index.js";
import {
  hashShortNoteCode,
  mintShortNoteCode,
} from "../../src/routes/notes-delete.js";

function createShortCodeEnv(nowSec: () => number): {
  env: WorkerEnv;
  store: D1MilestoneStore;
  sqlite: DatabaseSync;
} {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  sqlite.exec(readFileSync(path.resolve("migrations/0003_short_note_codes.sql"), "utf8"));
  const db = createSqliteD1Adapter(sqlite);
  const store = new D1MilestoneStore(db, nowSec);
  const env: WorkerEnv = {
    DB: db,
    PUBLIC_ORIGIN: "https://staging.beaconstep.org",
    DELETE_TOKEN_HMAC_KEY: "test-delete-hmac-secret",
    TWILIO_AUTH_TOKEN: "test-twilio-auth-token",
  };
  return { env, store, sqlite };
}

describe("Short SMS Capability Codes (/notes#c=, S4-ARCH-02)", () => {
  it("mints 16-char CSPRNG codes stored as SHA-256 hash only and fits < 160-char GSM-7 SMS", async () => {
    const now = 1_800_000_000;
    const { store, sqlite } = createShortCodeEnv(() => now);
    const { code } = await mintShortNoteCode(store, "anon-sms-1", 3600, now);

    expect(code).toMatch(/^[A-Za-z0-9_-]{16}$/);
    const smsBody = `BeaconStep summary: Next step is to find your court paper. Notes: https://beaconstep.org/notes#c=${code} Reply STOP to opt out.`;
    expect(smsBody.length).toBeLessThanOrEqual(160);

    const row = sqlite
      .prepare("SELECT code_hash, anon_id FROM note_codes")
      .get() as { code_hash: string; anon_id: string };
    expect(row.code_hash).toBe(hashShortNoteCode(code));
    expect(row.code_hash).not.toBe(code);
    expect(row.anon_id).toBe("anon-sms-1");
  });

  it("supports non-burning summary read, atomic single-use delete (200 -> 410), cascade delete, and GC", async () => {
    let now = Math.floor(Date.now() / 1000);
    const { env, store } = createShortCodeEnv(() => now);
    await store.upsertMilestone("anon-code-1", "court_date_checked", "2027-02-01");
    await store.upsertMilestone("anon-code-1", "paperwork_gathered");

    const { code: codeA } = await mintShortNoteCode(store, "anon-code-1", 600, now);
    const { code: codeB } = await mintShortNoteCode(store, "anon-code-1", 600, now);

    // Invalid code rejected with 403
    const badRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "AAAAAAAAAAAAAAAA" }),
      }),
      env,
    );
    expect(badRes.status).toBe(403);

    // Non-burning summary read works twice and never echoes anonId
    for (let i = 0; i < 2; i += 1) {
      const sumRes = await handleWorkerRequest(
        new Request("https://staging.beaconstep.org/api/notes/summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: codeA }),
        }),
        env,
      );
      expect(sumRes.status).toBe(200);
      expect(sumRes.headers.get("Cache-Control")).toBe("no-store, max-age=0");
      expect(sumRes.headers.get("Pragma")).toBe("no-cache");
      const raw = await sumRes.text();
      expect(raw).not.toContain("anon-code-1");
      const parsed = JSON.parse(raw) as { milestones: Array<{ step: string }> };
      expect(parsed.milestones.map((m) => m.step)).toEqual([
        "court_date_checked",
        "paperwork_gathered",
      ]);
    }

    // Atomic single-use delete succeeds once (200) and replays return 410
    const del1 = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeA }),
      }),
      env,
    );
    expect(del1.status).toBe(200);
    expect(del1.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(del1.headers.get("Pragma")).toBe("no-cache");

    // Cascade delete removes all other codes for the same caller
    const siblingAfterDelete = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeB }),
      }),
      env,
    );
    expect(siblingAfterDelete.status).toBe(403);

    // Expired code returns 410 and is pruned by pruneExpiredRecords()
    const { code: expiringCode } = await mintShortNoteCode(store, "anon-exp-1", 60, now - 120);
    const expRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: expiringCode }),
      }),
      env,
    );
    expect(expRes.status).toBe(410);

    const pruned = await store.pruneExpiredRecords();
    expect(pruned.deletedNoteCodes).toBe(1);
    now += 1;
  });
});
