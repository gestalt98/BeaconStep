import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { createSqliteD1Adapter } from "../../src/adapters/store/d1-milestone-store.js";
import {
  STRICT_CSP,
  handleWorkerRequest,
  type AssetsBindingLike,
  type WorkerEnv,
} from "../../src/index.js";
import { signDeleteCapabilityToken } from "../../src/routes/notes-delete.js";

function createDiskAssets(): AssetsBindingLike {
  return {
    async fetch(input: Request | string): Promise<Response> {
      const url = new URL(typeof input === "string" ? input : input.url);
      const filePath = path.join(process.cwd(), "web", url.pathname.replace(/^\/+/, ""));
      try {
        const bytes = readFileSync(filePath);
        const contentType = filePath.endsWith(".html")
          ? "text/html; charset=utf-8"
          : filePath.endsWith(".css")
            ? "text/css; charset=utf-8"
            : filePath.endsWith(".js")
              ? "application/javascript; charset=utf-8"
              : "image/png";
        return new Response(bytes, { status: 200, headers: { "Content-Type": contentType } });
      } catch {
        return new Response("Not Found", { status: 404 });
      }
    },
  };
}

function createSqliteEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(path.resolve("migrations/0001_milestones.sql"), "utf8"));
  return {
    DB: createSqliteD1Adapter(sqlite),
    ASSETS: createDiskAssets(),
    PUBLIC_ORIGIN: "https://staging.beaconstep.org",
    BRAND_ASSET_CACHE_CONTROL: "public, max-age=31536000, immutable",
    DELETE_TOKEN_HMAC_KEY: "test-delete-hmac-secret",
    TWILIO_AUTH_TOKEN: "test-twilio-auth-token",
    ...overrides,
  };
}

describe("Cloudflare Worker Router (S2-ARCH-02)", () => {
  it("redirects / to /steps and serves /steps, /notes, /privacy, /styles/*, /scripts/companion.js, and /assets/brand/* with strict CSP", async () => {
    const env = createSqliteEnv();

    const rootRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/"),
      env,
    );
    expect(rootRes.status).toBe(302);
    expect(rootRes.headers.get("Location")).toBe("https://staging.beaconstep.org/steps");
    expect(rootRes.headers.get("Content-Security-Policy")).toBe(STRICT_CSP);

    for (const route of ["/steps", "/notes", "/privacy"]) {
      const res = await handleWorkerRequest(
        new Request(`https://staging.beaconstep.org${route}`),
        env,
      );
      expect(res.status, route).toBe(200);
      expect(res.headers.get("Content-Security-Policy")).toBe(STRICT_CSP);
      expect(res.headers.get("X-Frame-Options")).toBe("DENY");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
      const html = await res.text();
      expect(html).toContain('<script src="/scripts/companion.js" defer></script>');
    }

    const scriptRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/scripts/companion.js"),
      env,
    );
    expect(scriptRes.status).toBe(200);

    const brandRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/assets/brand/favicon-32x32.png"),
      env,
    );
    expect(brandRes.status).toBe(200);
    expect(brandRes.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");

    // Ensure /content/* i18n mirrors are not publicly exposed as routes
    const blockedMirror = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/content/steps-i18n.json"),
      env,
    );
    expect(blockedMirror.status).toBe(404);
  });

  it("enforces POST /api/notes/delete 400, 403, 200, and 410 replay rejection with Cache-Control: no-store", async () => {
    const env = createSqliteEnv();

    const badRawId = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anonId: "raw-id-forbidden" }),
      }),
      env,
    );
    expect(badRawId.status).toBe(400);
    expect(badRawId.headers.get("Cache-Control")).toBe("no-store");

    const invalidSig = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "tampered.token" }),
      }),
      env,
    );
    expect(invalidSig.status).toBe(403);

    const validToken = signDeleteCapabilityToken(
      { anonId: "anon-worker-1", exp: Math.floor(Date.now() / 1000) + 300, jti: "jti-worker-1" },
      "test-delete-hmac-secret",
    );
    const firstDelete = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: validToken }),
      }),
      env,
    );
    expect(firstDelete.status).toBe(200);
    expect(firstDelete.headers.get("Cache-Control")).toBe("no-store");

    const replayDelete = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: validToken }),
      }),
      env,
    );
    expect(replayDelete.status).toBe(410);
  });

  it("serves zero-AI bilingual TwiML on /ivr/static and verifies Twilio signature + pre-warm on /webhooks/inbound", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ status: "ok", ner_loaded: true }), { status: 200 }),
    );
    const env = createSqliteEnv({
      REDACTOR_BASE_URL: "https://redactor.staging.internal",
      REDACTOR_AUTH_TOKEN: "staging-redactor-secret",
    });

    const ivrRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/ivr/static"),
      env,
    );
    expect(ivrRes.status).toBe(200);
    expect(ivrRes.headers.get("Content-Type")).toContain("application/xml");
    const ivrXml = await ivrRes.text();
    expect(ivrXml).toContain("Press 1 for English");
    expect(ivrXml).toContain("Presione 2 para español");
    expect(ivrXml).not.toContain("<Record");

    const unauthInbound = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/webhooks/inbound", { method: "POST" }),
      env,
    );
    expect(unauthInbound.status).toBe(403);

    const url = "https://staging.beaconstep.org/webhooks/inbound";
    const body = "CallSid=CA123&From=%2B17075550199";
    const sig = createHmac("sha1", "test-twilio-auth-token")
      .update(`${url}CallSidCA123From+17075550199`, "utf8")
      .digest("base64");
    const pending: Promise<unknown>[] = [];
    const authInbound = await handleWorkerRequest(
      new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body,
      }),
      env,
      { waitUntil: (p) => pending.push(p) },
      fetchMock,
    );
    expect(authInbound.status).toBe(200);
    const inboundXml = await authInbound.text();
    expect(inboundXml).toContain("My name is Belen");
    expect(inboundXml).not.toContain("<Record");
    await Promise.all(pending);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
