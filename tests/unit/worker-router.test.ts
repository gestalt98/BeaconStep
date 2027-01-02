import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  D1MilestoneStore,
  createSqliteD1Adapter,
} from "../../src/adapters/store/d1-milestone-store.js";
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
              : filePath.endsWith(".woff2")
                ? "font/woff2"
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
  it("serves / as Option C Home (200) with Call Belen tel: CTA injection & /help fallback, plus /steps, /notes, /privacy, /styles/*, /scripts/companion.js, /assets/brand/*, and /assets/fonts/* with strict CSP", async () => {
    const env = createSqliteEnv({ PILOT_INBOUND_DID: "TBD_PILOT_DID" });

    const rootFallback = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/"),
      env,
    );
    expect(rootFallback.status).toBe(200);
    expect(rootFallback.headers.get("Content-Security-Policy")).toBe(STRICT_CSP);
    const rootFallbackHtml = await rootFallback.text();
    expect(rootFallbackHtml).toContain('href="/help"');
    expect(rootFallbackHtml).toContain('data-theme="dark"');

    const rootLiveDid = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/?theme=light"),
      createSqliteEnv({ PILOT_INBOUND_DID: "+17075550199" }),
    );
    expect(rootLiveDid.status).toBe(200);
    const liveHtml = await rootLiveDid.text();
    expect(liveHtml).toContain('href="tel:+17075550199"');
    expect(liveHtml).not.toContain("tel://");
    expect(liveHtml).toContain("(707) 555-0199");
    expect(liveHtml).toContain('data-theme="light"');

    // Never allow Legal Aid human intake number to be injected into Call Belen CTA
    const blockedLegalAid = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/"),
      createSqliteEnv({ PILOT_INBOUND_DID: "+17075421290" }),
    );
    const blockedHtml = await blockedLegalAid.text();
    expect(blockedHtml).toContain('id="call-belen-cta" class="btn btn-call-belen" href="/help"');

    for (const route of ["/steps", "/notes", "/privacy", "/terms", "/sms", "/help", "/how-it-works", "/about"]) {
      const res = await handleWorkerRequest(
        new Request(`https://staging.beaconstep.org${route}`),
        env,
      );
      expect(res.status, route).toBe(200);
      expect(res.headers.get("Content-Security-Policy")).toBe(STRICT_CSP);
      expect(res.headers.get("X-Frame-Options")).toBe("DENY");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(res.headers.get("Set-Cookie"), `${route} zero cookies pre-login`).toBeNull();
      if (route === "/notes") {
        expect(res.headers.get("Cache-Control")).toBe("no-store, max-age=0");
        expect(res.headers.get("Pragma")).toBe("no-cache");
      }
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

    const fontRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/assets/fonts/atkinson-hyperlegible-next-latin-400.woff2"),
      env,
    );
    expect(fontRes.status).toBe(200);
    expect(fontRes.headers.get("Content-Type")).toBe("font/woff2");
    expect(fontRes.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(fontRes.headers.get("Content-Security-Policy")).toContain("font-src 'self'");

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
    expect(badRawId.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(badRawId.headers.get("Pragma")).toBe("no-cache");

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
    expect(firstDelete.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(firstDelete.headers.get("Pragma")).toBe("no-cache");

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

  it("serves non-PII milestone summary on POST /api/notes/summary without burning jti and rejects post-delete with 410 (S3-ARCH-04)", async () => {
    const env = createSqliteEnv();
    const store = new D1MilestoneStore(env.DB!);
    await store.upsertMilestone("anon-summary-1", "court_date_checked", "2027-01-15");
    await store.upsertMilestone("anon-summary-1", "paperwork_gathered");

    const badRawId = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anonId: "anon-summary-1" }),
      }),
      env,
    );
    expect(badRawId.status).toBe(400);
    expect(badRawId.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(badRawId.headers.get("Pragma")).toBe("no-cache");

    const invalidSig = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "bad.sig" }),
      }),
      env,
    );
    expect(invalidSig.status).toBe(403);

    const token = signDeleteCapabilityToken(
      { anonId: "anon-summary-1", exp: Math.floor(Date.now() / 1000) + 300, jti: "jti-sum-1" },
      "test-delete-hmac-secret",
    );

    // Reading summary twice succeeds without burning the delete nonce and never echoes anonId
    for (let i = 0; i < 2; i += 1) {
      const summaryRes = await handleWorkerRequest(
        new Request("https://staging.beaconstep.org/api/notes/summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        }),
        env,
      );
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.headers.get("Cache-Control")).toBe("no-store, max-age=0");
      expect(summaryRes.headers.get("Pragma")).toBe("no-cache");
      const rawJson = await summaryRes.text();
      expect(rawJson).not.toContain("anon-summary-1");
      expect(rawJson).not.toContain("anon_id");
      const parsed = JSON.parse(rawJson) as {
        status: string;
        milestones: Array<{ step: string; dueIso: string | null }>;
      };
      expect(parsed.status).toBe("ok");
      expect(parsed.milestones.map((m) => m.step)).toEqual([
        "court_date_checked",
        "paperwork_gathered",
      ]);
    }

    // Delete still succeeds with the same token after summary reads
    const delRes = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }),
      env,
    );
    expect(delRes.status).toBe(200);

    // Subsequent summary read returns 410 after deletion
    const postDeleteSummary = await handleWorkerRequest(
      new Request("https://staging.beaconstep.org/api/notes/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }),
      env,
    );
    expect(postDeleteSummary.status).toBe(410);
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
    expect(inboundXml).toContain("my name is Belen");
    expect(inboundXml).not.toContain("<Record");
    await Promise.all(pending);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
