import { createHmac } from "node:crypto";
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
  assertDistinctHmacKeys,
  deriveAnonId,
  normalizeE164,
} from "../../src/security/caller-identity.js";

function createTestEnv(): { sqlite: DatabaseSync; env: WorkerEnv } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  return {
    sqlite,
    env: {
      DB: createSqliteD1Adapter(sqlite),
      PUBLIC_ORIGIN: "https://beaconstep.org",
      TWILIO_AUTH_TOKEN: "twilio-secret-test-001",
      ANON_ID_HMAC_KEY: "anon-hmac-key-0123456789abcdef",
      DELETE_TOKEN_HMAC_KEY: "delete-hmac-key-0123456789abcdef",
      TURN_STATE_HMAC_KEY: "turn-hmac-key-0123456789abcdef",
    },
  };
}

function signTwilio(url: string, body: string, authToken: string): string {
  const params = new URLSearchParams(body);
  const sorted = [...params.keys()].sort();
  let payload = url;
  for (const k of sorted) {
    payload += k + (params.get(k) ?? "");
  }
  return createHmac("sha1", authToken).update(payload, "utf8").digest("base64");
}

describe("Privacy Hardening: E.164 deriveAnonId, Webhook Proxy/Caps/Replay & D1 GC (S3-PRIV-01)", () => {
  it("normalizes E.164 strictly, derives stable HMAC anonId without leaking phone, and enforces distinct keys", () => {
    expect(normalizeE164("(707) 555-0199")).toBe("+17075550199");
    expect(normalizeE164("1-707-555-0199")).toBe("+17075550199");
    expect(normalizeE164("+17075550199")).toBe("+17075550199");
    expect(() => normalizeE164("not-a-phone")).toThrow("Phone number must be valid E.164");
    expect(() => normalizeE164("12345")).toThrow();

    const id1 = deriveAnonId("(707) 555-0199", "anon-key-0123456789abcdef");
    const id2 = deriveAnonId("+17075550199", "anon-key-0123456789abcdef");
    const id3 = deriveAnonId("+17075550199", "other-key-0123456789abcdef");
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toMatch(/^[0-9a-f]{64}$/);
    expect(id1).not.toContain("707");
    expect(id1).not.toContain("0199");

    expect(() => deriveAnonId("+17075550199", "")).toThrow();

    expect(() =>
      assertDistinctHmacKeys({
        anonIdKey: "shared-secret-value-1234",
        deleteTokenKey: "shared-secret-value-1234",
      }),
    ).toThrow(/must be distinct/);

    expect(() =>
      assertDistinctHmacKeys({
        anonIdKey: "anon-secret-value-1234",
        deleteTokenKey: "delete-secret-value-1234",
        turnStateKey: "turn-secret-value-1234",
      }),
    ).not.toThrow();
  });

  it("enforces MAX_API_BODY_BYTES (413), webhookBaseUrl proxy verification, and D1 replay protection (409) on /webhooks/*", async () => {
    const { env } = createTestEnv();

    // Oversized webhook body fails closed with 413 before signature check
    const oversized = await handleWorkerRequest(
      new Request("https://internal.worker.local/webhooks/inbound", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `CallSid=CA1&Padding=${"x".repeat(17000)}`,
      }),
      env,
    );
    expect(oversized.status).toBe(413);

    // Twilio signs against PUBLIC_ORIGIN (https://beaconstep.org/webhooks/inbound) even when internal Worker request URL differs
    const body = "CallSid=CA999&From=%2B17075550199";
    const sig = signTwilio(
      "https://beaconstep.org/webhooks/inbound",
      body,
      "twilio-secret-test-001",
    );

    const first = await handleWorkerRequest(
      new Request("https://internal.worker.local/webhooks/inbound", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body,
      }),
      env,
    );
    expect(first.status).toBe(200);

    // Replaying exact signed webhook request fails closed with 409 Cache-Control: no-store
    const replay = await handleWorkerRequest(
      new Request("https://internal.worker.local/webhooks/inbound", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body,
      }),
      env,
    );
    expect(replay.status).toBe(409);
    expect(replay.headers.get("Cache-Control")).toBe("no-store");
  });

  it("deterministically prunes expired delete_tokens and idempotency_keys without removing active rows", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
    let nowSec = 1_700_000_000;
    const store = new D1MilestoneStore(createSqliteD1Adapter(sqlite), () => nowSec);

    await store.saveIdemResult("idem-short", 200, 60);
    await store.saveIdemResult("idem-long", 200, 600);
    await store.consumeDeleteToken("jti-short", new Date((nowSec + 60) * 1000).toISOString());
    await store.consumeDeleteToken("jti-long", new Date((nowSec + 600) * 1000).toISOString());

    // Advance 120 seconds: short entries expired, long entries still active
    nowSec += 120;
    const gc = await store.pruneExpiredRecords();
    expect(gc.deletedIdemKeys).toBe(1);
    expect(gc.deletedDeleteTokens).toBe(1);

    expect(await store.getIdemResult("idem-short")).toBeNull();
    expect(await store.getIdemResult("idem-long")).toEqual({ status: 200 });
    // Active jti-long is still protected against replay
    expect(
      await store.consumeDeleteToken("jti-long", new Date((nowSec + 600) * 1000).toISOString()),
    ).toBe(false);
  });
});
