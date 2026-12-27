import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
import { assertDistinctHmacKeys } from "../../src/security/caller-identity.js";
import {
  PIN_LOCKOUT_DURATION_SEC,
  WEB_SESSION_COOKIE_NAME,
  WEB_SESSION_TTL_SEC,
  buildWebSessionClearCookieHeader,
  buildWebSessionSetCookieHeader,
  evaluateLockoutPreCheck,
  extractWebSessionCookie,
  generateWebAuthCode,
  hashPin,
  hashWebAuthCode,
  isValidSixDigitPin,
  signWebSessionCookieValue,
  validateNotesCsrfHeaders,
  verifyPinHash,
  verifyWebSessionCookieValue,
} from "../../src/security/web-session.js";

function setupFullMigratedStore(nowSecRef: { value: number }): {
  store: D1MilestoneStore;
  sqlite: DatabaseSync;
} {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of [
    "migrations/0001_milestones.sql",
    "migrations/0002_quota_counters.sql",
    "migrations/0003_short_note_codes.sql",
    "migrations/0004_county_resources.sql",
    "migrations/0005_verify_sonoma_schedules.sql",
    "migrations/0006_unified_auth.sql",
  ]) {
    const sql = readFileSync(path.resolve(file), "utf8");
    sqlite.exec(sql);
  }
  // Verify 0006 is strictly idempotent when re-applied
  sqlite.exec(readFileSync(path.resolve("migrations/0006_unified_auth.sql"), "utf8"));
  const store = new D1MilestoneStore(createSqliteD1Adapter(sqlite), () => nowSecRef.value);
  return { store, sqlite };
}

describe("S7-AUTH-01: Unified Auth Schema, Web Session Cookie, CSRF, Lockout & Atomic Erasure (#157)", () => {
  it("enforces distinct WEB_SESSION_HMAC_KEY in assertDistinctHmacKeys", () => {
    expect(() =>
      assertDistinctHmacKeys({
        anonIdKey: "anon-key-0123456789abcdef",
        deleteTokenKey: "delete-key-0123456789abcdef",
        turnStateKey: "turn-key-0123456789abcdef",
        invitePinsKey: "invite-key-0123456789abcdef",
        webSessionKey: "websession-key-0123456789abcdef",
      }),
    ).not.toThrow();

    expect(() =>
      assertDistinctHmacKeys({
        anonIdKey: "anon-key-0123456789abcdef",
        webSessionKey: "anon-key-0123456789abcdef",
      }),
    ).toThrow(/WEB_SESSION_HMAC_KEY/);
  });

  it("signs, verifies, expires, and formats strict 15-minute __Secure-bs_notes_session cookies", () => {
    const secret = "web-session-secret-0123456789abcdef";
    const now = 1_800_000_000;
    const value = signWebSessionCookieValue({ anonId: "anon-session-1" }, secret, now);
    const setCookie = buildWebSessionSetCookieHeader(value);

    expect(setCookie).toContain(`${WEB_SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/api/notes");
    expect(setCookie).toContain(`Max-Age=${WEB_SESSION_TTL_SEC}`);

    const extracted = extractWebSessionCookie(`other=1; ${WEB_SESSION_COOKIE_NAME}=${value}`);
    expect(extracted).toBe(value);

    const valid = verifyWebSessionCookieValue(value, secret, now + 60);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload.anonId).toBe("anon-session-1");
    }

    // Tampered signature fails closed
    expect(verifyWebSessionCookieValue(`${value}x`, secret, now + 60).ok).toBe(false);
    // Expired after 15 minutes fails closed
    expect(verifyWebSessionCookieValue(value, secret, now + WEB_SESSION_TTL_SEC + 1).ok).toBe(false);

    // Clear cookie header expires immediately
    const clearCookie = buildWebSessionClearCookieHeader();
    expect(clearCookie).toContain(`${WEB_SESSION_COOKIE_NAME}=;`);
    expect(clearCookie).toContain("Max-Age=0");
    expect(clearCookie).toContain("Path=/api/notes");
  });

  it("enforces strict Origin + Sec-Fetch-Site: same-origin CSRF validation on /api/notes/*", () => {
    const publicOrigin = "https://beaconstep.org";
    const goodReq = new Request("https://beaconstep.org/api/notes/auth", {
      method: "POST",
      headers: {
        Origin: "https://beaconstep.org",
        "Sec-Fetch-Site": "same-origin",
      },
    });
    expect(validateNotesCsrfHeaders(goodReq, publicOrigin).ok).toBe(true);

    const crossSiteReq = new Request("https://beaconstep.org/api/notes/auth", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Sec-Fetch-Site": "cross-site",
      },
    });
    expect(validateNotesCsrfHeaders(crossSiteReq, publicOrigin).ok).toBe(false);

    const missingFetchSite = new Request("https://beaconstep.org/api/notes/auth", {
      method: "POST",
      headers: {
        Origin: "https://beaconstep.org",
      },
    });
    expect(validateNotesCsrfHeaders(missingFetchSite, publicOrigin).ok).toBe(false);

    const missingOrigin = new Request("https://beaconstep.org/api/notes/auth", {
      method: "POST",
      headers: {
        "Sec-Fetch-Site": "same-origin",
      },
    });
    expect(validateNotesCsrfHeaders(missingOrigin, publicOrigin).ok).toBe(false);
  });

  it("hashes 6-digit PINs with per-record salt and verifies in constant time", () => {
    const pepper = "pin-pepper-secret-0123456789abcdef";
    expect(isValidSixDigitPin("123456")).toBe(true);
    expect(isValidSixDigitPin("12345")).toBe(false);
    expect(isValidSixDigitPin("abcdef")).toBe(false);

    const hashA = hashPin("482910", pepper);
    const hashB = hashPin("482910", pepper);
    expect(hashA).not.toBe(hashB); // unique salt per hash
    expect(hashA).not.toContain("482910");
    expect(verifyPinHash("482910", hashA, pepper)).toBe(true);
    expect(verifyPinHash("482911", hashA, pepper)).toBe(false);
    expect(verifyPinHash("482910", hashA, "wrong-pepper-0123456789abcdef")).toBe(false);
  });

  it("enforces progressive 5-fail 15m lock and 10-fail admin review in D1 with pre-hash evaluation", async () => {
    const nowRef = { value: 1_800_000_000 };
    const { store } = setupFullMigratedStore(nowRef);
    const pepper = "pin-pepper-secret-0123456789abcdef";
    const anonId = "anon-lockout-1";

    await store.upsertCallerAuthCredential(anonId, hashPin("654321", pepper));

    // Fails 1..4 stay allowed
    for (let i = 1; i <= 4; i += 1) {
      const state = await store.recordCallerAuthFailure(anonId);
      expect(state.failedAttempts).toBe(i);
      expect(state.lockedUntil).toBeNull();
      expect(state.adminReviewRequired).toBe(false);
    }

    // Fail 5 triggers 15-minute lock (429)
    const fifth = await store.recordCallerAuthFailure(anonId);
    expect(fifth.failedAttempts).toBe(5);
    expect(fifth.lockedUntil).toBe(nowRef.value + PIN_LOCKOUT_DURATION_SEC);
    expect(fifth.adminReviewRequired).toBe(false);

    const credAt5 = await store.getCallerAuthCredential(anonId);
    const preCheckLocked = evaluateLockoutPreCheck(credAt5, nowRef.value + 10);
    expect(preCheckLocked.allowed).toBe(false);
    if (!preCheckLocked.allowed) {
      expect(preCheckLocked.status).toBe(429);
      expect(preCheckLocked.reason).toBe("locked");
    }

    // After 15 minutes lock expires, failures 6..9 keep locking and fail 10 requires admin review
    nowRef.value += PIN_LOCKOUT_DURATION_SEC + 1;
    expect(evaluateLockoutPreCheck(credAt5, nowRef.value).allowed).toBe(true);

    for (let i = 6; i <= 10; i += 1) {
      await store.recordCallerAuthFailure(anonId);
    }
    const credAt10 = await store.getCallerAuthCredential(anonId);
    expect(credAt10?.adminReviewRequired).toBe(true);
    const preCheckAdmin = evaluateLockoutPreCheck(credAt10, nowRef.value + 99_999);
    expect(preCheckAdmin.allowed).toBe(false);
    if (!preCheckAdmin.allowed) {
      expect(preCheckAdmin.reason).toBe("admin_review_required");
    }

    // Reset works only when admin_review_required = 0
    await store.resetCallerAuthFailures(anonId);
    const stillAdmin = await store.getCallerAuthCredential(anonId);
    expect(stillAdmin?.adminReviewRequired).toBe(true);
  });

  it("consumes web_auth_codes atomically once, purges unconsumed codes on opt-out, and atomically deletes all 4 tables in deleteCallerData", async () => {
    const nowRef = { value: 1_800_000_000 };
    const { store, sqlite } = setupFullMigratedStore(nowRef);
    const anonId = "anon-cascade-1";

    await store.upsertMilestone(anonId, "court_date_checked", "2027-02-01");
    await store.upsertCallerAuthCredential(anonId, hashPin("112233", "pin-pepper-secret-0123456789abcdef"));
    await store.createNoteCode("nc-hash-1", anonId, "jti-1", new Date((nowRef.value + 600) * 1000).toISOString());

    const rawCode1 = generateWebAuthCode();
    const codeHash1 = hashWebAuthCode(rawCode1);
    const rawCode2 = generateWebAuthCode();
    const codeHash2 = hashWebAuthCode(rawCode2);
    const expIso = new Date((nowRef.value + 600) * 1000).toISOString();

    await store.createWebAuthCode(codeHash1, anonId, "notes_auth", expIso);
    await store.createWebAuthCode(codeHash2, anonId, "notes_auth", expIso);

    // First consumption succeeds; second replay fails closed
    const first = await store.consumeWebAuthCode(codeHash1);
    expect(first).toEqual({ consumed: true, anonId, purpose: "notes_auth" });
    const replay = await store.consumeWebAuthCode(codeHash1);
    expect(replay).toEqual({ consumed: false, anonId: null, purpose: null });

    // Opt-out purge removes unconsumed web_auth_codes and note_codes
    const purged = await store.purgeWebAuthCodes(anonId);
    expect(purged).toBe(2);
    const afterPurge = await store.consumeWebAuthCode(codeHash2);
    expect(afterPurge.consumed).toBe(false);

    // Re-seed note_code & web_auth_code then verify atomic 4-table deleteCallerData
    await store.createNoteCode("nc-hash-2", anonId, "jti-2", expIso);
    await store.createWebAuthCode(hashWebAuthCode(generateWebAuthCode()), anonId, "notes_summary", expIso);
    await store.deleteCallerData(anonId);

    for (const table of [
      "milestones",
      "note_codes",
      "caller_auth_credentials",
      "web_auth_codes",
    ] as const) {
      const row = sqlite
        .prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE anon_id = ?`)
        .get(anonId) as { cnt: number };
      expect(row.cnt, `${table} erased`).toBe(0);
    }

    // Expired web_auth_codes are pruned by pruneExpiredRecords()
    await store.createWebAuthCode(
      hashWebAuthCode("expired-code-test"),
      "anon-other",
      "notes_auth",
      new Date((nowRef.value - 10) * 1000).toISOString(),
    );
    const pruned = await store.pruneExpiredRecords();
    expect(pruned.deletedWebAuthCodes).toBe(1);
  });
});
