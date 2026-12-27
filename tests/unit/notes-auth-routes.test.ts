import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
import { handleWorkerRequest, type AssetsBindingLike, type WorkerEnv } from "../../src/index.js";
import { deriveAnonId } from "../../src/security/caller-identity.js";
import {
  clearInvitePinCache,
  encryptInvitePinRegistry,
  hashInvitePin,
} from "../../src/security/invite-pins.js";
import {
  WEB_SESSION_COOKIE_NAME,
  generateWebAuthCode,
  hashWebAuthCode,
} from "../../src/security/web-session.js";

const PUBLIC_ORIGIN = "https://beaconstep.org";
const ANON_KEY = "anon-id-secret-s7-auth-02-0123456789";
const DELETE_KEY = "delete-token-secret-s7-auth-02-012345";
const TURN_KEY = "turn-state-secret-s7-auth-02-01234567";
const WEB_SESSION_KEY = "web-session-secret-s7-auth-02-0123456";
const INVITE_KEY = "invite-pins-master-s7-auth-02-0123456";

function createDiskAssets(): AssetsBindingLike {
  return {
    async fetch(input: Request | string): Promise<Response> {
      const url = new URL(typeof input === "string" ? input : input.url);
      const filePath = path.join(process.cwd(), "web", url.pathname.replace(/^\/+/, ""));
      try {
        const bytes = readFileSync(filePath);
        const contentType = filePath.endsWith(".js")
          ? "application/javascript; charset=utf-8"
          : "text/html; charset=utf-8";
        return new Response(bytes, { status: 200, headers: { "Content-Type": contentType } });
      } catch {
        return new Response("Not Found", { status: 404 });
      }
    },
  };
}

function makeAuthEnv(): { env: WorkerEnv; store: D1MilestoneStore; sqlite: DatabaseSync } {
  clearInvitePinCache();
  const sqlite = new DatabaseSync(":memory:");
  for (const file of [
    "migrations/0001_milestones.sql",
    "migrations/0002_quota_counters.sql",
    "migrations/0003_short_note_codes.sql",
    "migrations/0006_unified_auth.sql",
  ]) {
    sqlite.exec(readFileSync(path.resolve(file), "utf8"));
  }
  const db = createSqliteD1Adapter(sqlite);
  const store = new D1MilestoneStore(db);
  const enc = encryptInvitePinRegistry(
    {
      v: 1,
      pins: [{ h: hashInvitePin("246810", INVITE_KEY), l: "pilot-01" }],
    },
    INVITE_KEY,
  );
  const env: WorkerEnv = {
    DB: db,
    ASSETS: createDiskAssets(),
    PUBLIC_ORIGIN,
    ANON_ID_HMAC_KEY: ANON_KEY,
    DELETE_TOKEN_HMAC_KEY: DELETE_KEY,
    TURN_STATE_HMAC_KEY: TURN_KEY,
    WEB_SESSION_HMAC_KEY: WEB_SESSION_KEY,
    INVITE_PINS_KEY: INVITE_KEY,
    INVITE_PINS_ENC: enc,
  };
  return { env, store, sqlite };
}

function csrfHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Origin: PUBLIC_ORIGIN,
    "Sec-Fetch-Site": "same-origin",
    ...extra,
  };
}

describe("S7-AUTH-02: Unified /api/notes/auth, /logout, Cookie Summary/Delete, Lockout & /scripts/notes-auth.js (#157)", () => {
  it("authenticates Single-PIN login, sets 15-min HttpOnly Secure SameSite=Strict cookie, supports cookie summary/logout/delete, and enforces CSRF", async () => {
    const { env, store } = makeAuthEnv();
    const phone = "+17075550199";
    const anonId = deriveAnonId(phone, ANON_KEY);
    await store.upsertMilestone(anonId, "court_date_checked", "2027-03-01");

    // 1. CSRF rejection when Origin / Sec-Fetch-Site missing or cross-site
    const crossSite = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({ phone, pin: "246810" }),
      }),
      env,
    );
    expect(crossSite.status).toBe(403);
    expect(crossSite.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(crossSite.headers.get("Pragma")).toBe("no-cache");

    // 2. Valid Single-PIN login sets 15-min cookie and returns milestones without anonId
    const loginRes = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
        method: "POST",
        headers: csrfHeaders(),
        body: JSON.stringify({ phone, pin: "246810" }),
      }),
      env,
    );
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(loginRes.headers.get("Pragma")).toBe("no-cache");
    const setCookie = loginRes.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain(`${WEB_SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/api/notes");
    expect(setCookie).toContain("Max-Age=900");

    const loginRaw = await loginRes.text();
    expect(loginRaw).not.toContain(anonId);
    expect(loginRaw).toContain("court_date_checked");

    const cookiePair = setCookie.split(";")[0]!;

    // 3. Authenticated cookie can read /api/notes/summary
    const sumRes = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/summary`, {
        method: "POST",
        headers: csrfHeaders({ Cookie: cookiePair }),
        body: JSON.stringify({}),
      }),
      env,
    );
    expect(sumRes.status).toBe(200);
    expect(await sumRes.text()).toContain("court_date_checked");

    // 4. One-tap /api/notes/logout clears cookie without erasing milestones
    const logoutRes = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/logout`, {
        method: "POST",
        headers: csrfHeaders({ Cookie: cookiePair }),
        body: JSON.stringify({}),
      }),
      env,
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect(await store.listMilestoneSummaries(anonId)).toHaveLength(1);

    // 5. Authenticated cookie can permanently erase all notes on /api/notes/delete and clears cookie
    const delRes = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/delete`, {
        method: "POST",
        headers: csrfHeaders({ Cookie: cookiePair }),
        body: JSON.stringify({}),
      }),
      env,
    );
    expect(delRes.status).toBe(200);
    expect(delRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect(await store.listMilestoneSummaries(anonId)).toHaveLength(0);
  });

  it("enforces uniform 401 -> 429 progressive lockout after 5 failed PIN attempts and atomic single-use #a= code exchange (200 -> 410)", async () => {
    const { env, store } = makeAuthEnv();
    const phone = "+17075550188";
    const anonId = deriveAnonId(phone, ANON_KEY);

    for (let i = 1; i <= 4; i += 1) {
      const bad = await handleWorkerRequest(
        new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
          method: "POST",
          headers: csrfHeaders(),
          body: JSON.stringify({ phone, pin: `00000${i}` }),
        }),
        env,
      );
      expect(bad.status).toBe(401);
    }

    // 5th failure triggers 429 lockout
    const fifth = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
        method: "POST",
        headers: csrfHeaders(),
        body: JSON.stringify({ phone, pin: "000005" }),
      }),
      env,
    );
    expect(fifth.status).toBe(429);
    expect(Number(fifth.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Even valid PIN is blocked pre-hash while locked
    const blockedValid = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
        method: "POST",
        headers: csrfHeaders(),
        body: JSON.stringify({ phone, pin: "246810" }),
      }),
      env,
    );
    expect(blockedValid.status).toBe(429);

    // Single-use 10-min #a= code exchange succeeds once (200) and replays return 410
    const rawCode = generateWebAuthCode();
    await store.createWebAuthCode(
      hashWebAuthCode(rawCode),
      anonId,
      "notes_auth",
      new Date(Date.now() + 600_000).toISOString(),
    );
    const ex1 = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
        method: "POST",
        headers: csrfHeaders(),
        body: JSON.stringify({ code: rawCode }),
      }),
      env,
    );
    expect(ex1.status).toBe(200);
    expect(ex1.headers.get("Set-Cookie")).toContain(`${WEB_SESSION_COOKIE_NAME}=`);

    const ex2 = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/api/notes/auth`, {
        method: "POST",
        headers: csrfHeaders(),
        body: JSON.stringify({ code: rawCode }),
      }),
      env,
    );
    expect(ex2.status).toBe(410);

    // /scripts/notes-auth.js is served cleanly with zero browser storage
    const jsRes = await handleWorkerRequest(
      new Request(`${PUBLIC_ORIGIN}/scripts/notes-auth.js`),
      env,
    );
    expect(jsRes.status).toBe(200);
    const jsText = await jsRes.text();
    expect(jsText).not.toMatch(/localStorage|sessionStorage|anonId/i);
  });
});
