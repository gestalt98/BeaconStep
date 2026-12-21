// BeaconStep Cloudflare Worker Runtime Entrypoint (S2-ARCH-02, Ruling S2-1)
// Zero vendor SDK imports; stays within CF Workers Free (128 MB RAM / 10 ms CPU).

import { createHash } from "node:crypto";
import {
  D1MilestoneStore,
  type D1DatabaseLike,
} from "./adapters/store/d1-milestone-store.js";
import {
  TwilioAdapter,
  buildInboundTwiml,
  buildStaticIvrTwiml,
  prewarmRedactor,
} from "./adapters/telephony/twilio-adapter.js";
import { createPiiFreeLogger } from "./observability/logger.js";
import type { CallLocale } from "./ports/index.js";
import {
  createNotesDeleteHandler,
  createNotesSummaryHandler,
} from "./routes/notes-delete.js";
import { scriptA } from "./voice/scripts.js";

export interface AssetsBindingLike {
  fetch(request: Request | string): Promise<Response>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerEnv {
  readonly DB?: D1DatabaseLike;
  readonly ASSETS?: AssetsBindingLike;
  readonly PUBLIC_ORIGIN?: string;
  readonly BRAND_ASSET_CACHE_CONTROL?: string;
  readonly REDACTOR_BASE_URL?: string;
  readonly REDACTOR_AUTH_TOKEN?: string;
  readonly DELETE_TOKEN_HMAC_KEY?: string;
  readonly ANON_ID_HMAC_KEY?: string;
  readonly TURN_STATE_HMAC_KEY?: string;
  readonly TWILIO_ACCOUNT_SID?: string;
  readonly TWILIO_AUTH_TOKEN?: string;
  readonly TWILIO_FROM_NUMBER?: string;
}

export const STRICT_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'";

const DEFAULT_BRAND_CACHE = "public, max-age=31536000, immutable";
const MAX_API_BODY_BYTES = 16 * 1024;
const WEBHOOK_REPLAY_TTL_SEC = 300;

const PAGE_REWRITES: Readonly<Record<string, string>> = {
  "/steps": "/pages/steps.html",
  "/steps/": "/pages/steps.html",
  "/notes": "/pages/notes.html",
  "/notes/": "/pages/notes.html",
  "/privacy": "/pages/privacy.html",
  "/privacy/": "/pages/privacy.html",
};

export function withSecurityHeaders(
  response: Response,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", STRICT_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function xmlResponse(twiml: string, status = 200): Response {
  return withSecurityHeaders(
    new Response(twiml, {
      status,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }),
  );
}

function jsonResponse(payload: Record<string, unknown>, status: number): Response {
  return withSecurityHeaders(
    new Response(JSON.stringify(payload), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }),
  );
}

function resolveOrigin(request: Request, env: WorkerEnv): string {
  if (env.PUBLIC_ORIGIN && env.PUBLIC_ORIGIN.trim().length > 0) {
    return env.PUBLIC_ORIGIN.replace(/\/+$/, "");
  }
  return new URL(request.url).origin;
}

function isAllowedStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith("/styles/") ||
    pathname.startsWith("/scripts/") ||
    pathname.startsWith("/assets/brand/")
  );
}

async function parseOptionalFormParams(request: Request): Promise<URLSearchParams> {
  if (request.method !== "POST") {
    return new URL(request.url).searchParams;
  }
  const body = await request.text();
  return new URLSearchParams(body);
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv,
  ctx?: ExecutionContextLike,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const origin = resolveOrigin(request, env);

  // Root redirect to /steps (Ruling S2-1)
  if (pathname === "/") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    return withSecurityHeaders(
      new Response(null, {
        status: 302,
        headers: { Location: `${origin}/steps` },
      }),
    );
  }

  // Companion HTML pages (/steps, /notes, /privacy)
  const pageTarget = PAGE_REWRITES[pathname];
  if (pageTarget) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    if (!env.ASSETS) {
      return jsonResponse({ error: "assets_unavailable" }, 503);
    }
    const assetUrl = new URL(pageTarget, url.origin).toString();
    const assetRes = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method }));
    return withSecurityHeaders(assetRes);
  }

  // Static CSS, externalized companion JS, and immutable Option 5 brand assets
  if (isAllowedStaticAssetPath(pathname)) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    if (!env.ASSETS) {
      return jsonResponse({ error: "assets_unavailable" }, 503);
    }
    const assetRes = await env.ASSETS.fetch(request);
    const cacheExtra = pathname.startsWith("/assets/brand/")
      ? { "Cache-Control": env.BRAND_ASSET_CACHE_CONTROL ?? DEFAULT_BRAND_CACHE }
      : undefined;
    return withSecurityHeaders(assetRes, cacheExtra);
  }

  // Signed capability-token milestone summary endpoint (S3-ARCH-04, Ruling S3-6; non-burning read)
  if (pathname === "/api/notes/summary") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY_BYTES) {
      return jsonResponse({ error: "payload_too_large" }, 413);
    }
    if (!env.DB || !env.DELETE_TOKEN_HMAC_KEY) {
      return jsonResponse({ error: "service_unconfigured" }, 503);
    }
    const handler = createNotesSummaryHandler({
      store: new D1MilestoneStore(env.DB),
      tokenSecret: env.DELETE_TOKEN_HMAC_KEY,
    });
    const clonedReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const res = await handler(clonedReq);
    return withSecurityHeaders(res, { "Cache-Control": "no-store" });
  }

  // Signed single-use capability-token delete endpoint (Ruling 8)
  if (pathname === "/api/notes/delete") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY_BYTES) {
      return jsonResponse({ error: "payload_too_large" }, 413);
    }
    if (!env.DB || !env.DELETE_TOKEN_HMAC_KEY) {
      return jsonResponse({ error: "service_unconfigured" }, 503);
    }
    const handler = createNotesDeleteHandler({
      store: new D1MilestoneStore(env.DB),
      tokenSecret: env.DELETE_TOKEN_HMAC_KEY,
    });
    const clonedReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const res = await handler(clonedReq);
    return withSecurityHeaders(res, { "Cache-Control": "no-store" });
  }

  // Zero-AI bilingual static IVR rollback endpoints (/ivr/static and /ivr/static/dtmf)
  if (pathname === "/ivr/static" || pathname === "/ivr/static/dtmf") {
    if (request.method !== "GET" && request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const params = await parseOptionalFormParams(request);
    const digit = params.get("Digits") ?? params.get("digit");
    const localeParam = params.get("locale");
    const locale: CallLocale = localeParam === "es-US" ? "es-US" : "en-US";
    const twiml = buildStaticIvrTwiml({
      actionUrl: `${origin}/ivr/static/dtmf`,
      digit,
      locale,
    });
    return xmlResponse(twiml, 200);
  }

  // Authenticated Twilio inbound call webhook (recording OFF + non-blocking pre-warm)
  if (pathname === "/webhooks/inbound" || pathname === "/webhooks/turn") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY_BYTES) {
      return jsonResponse({ error: "payload_too_large" }, 413);
    }
    if (!env.TWILIO_AUTH_TOKEN) {
      return jsonResponse({ error: "webhook_unconfigured" }, 503);
    }
    const adapter = new TwilioAdapter({
      accountSid: env.TWILIO_ACCOUNT_SID ?? "AC_STAGING",
      authToken: env.TWILIO_AUTH_TOKEN,
      fromNumber: env.TWILIO_FROM_NUMBER ?? "",
      webhookBaseUrl: origin,
      fetchImpl,
    });
    const verifyReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const valid = await adapter.verifyWebhook(verifyReq);
    if (!valid) {
      return jsonResponse({ error: "forbidden" }, 403);
    }

    const signatureHeader = request.headers.get("x-twilio-signature") ?? "";
    const replayHash = createHash("sha256")
      .update(`${pathname}${url.search}|${signatureHeader}|${rawBody}`, "utf8")
      .digest("hex");
    const replayKey = `twilio_replay:${replayHash}`;
    if (env.DB) {
      const store = new D1MilestoneStore(env.DB);
      const existingReplay = await store.getIdemResult(replayKey);
      if (existingReplay !== null) {
        return jsonResponse({ error: "replay_detected" }, 409);
      }
      await store.saveIdemResult(replayKey, 200, WEBHOOK_REPLAY_TTL_SEC);
      const gcPromise = store.pruneExpiredRecords().catch(() => ({
        deletedIdemKeys: 0,
        deletedDeleteTokens: 0,
      }));
      if (ctx) {
        ctx.waitUntil(gcPromise);
      } else {
        await gcPromise;
      }
    }

    const log = createPiiFreeLogger((line) => console.log(line));
    if (pathname === "/webhooks/inbound") {
      if (env.REDACTOR_BASE_URL && env.REDACTOR_AUTH_TOKEN) {
        const healthzUrl = `${env.REDACTOR_BASE_URL.replace(/\/+$/, "")}/v1/health`;
        prewarmRedactor({
          healthzUrl,
          authToken: env.REDACTOR_AUTH_TOKEN,
          fetchImpl,
          waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
        });
      }
      log({ cid: "inbound", stage: "consent", status: "ok", ms: 0 });
      const twiml = buildInboundTwiml({
        greeting: scriptA("en-US"),
        locale: "en-US",
        actionUrl: `${origin}/webhooks/turn`,
      });
      return xmlResponse(twiml, 200);
    }

    // Fail-safe static IVR handoff for /webhooks/turn until Sprint 3 live voice turn activation
    const params = new URLSearchParams(rawBody);
    const digit = params.get("Digits");
    log({ cid: "turn", stage: "consent", status: "handoff", ms: 0 });
    const twiml = buildStaticIvrTwiml({
      actionUrl: `${origin}/ivr/static/dtmf`,
      digit,
    });
    return xmlResponse(twiml, 200);
  }

  return jsonResponse({ error: "not_found" }, 404);
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContextLike,
  ): Promise<Response> {
    return handleWorkerRequest(request, env, ctx);
  },
};
