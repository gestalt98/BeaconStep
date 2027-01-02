// BeaconStep Cloudflare Worker Runtime Entrypoint (S2-ARCH-02, Ruling S2-1)
// Zero vendor SDK imports; stays within CF Workers Free (128 MB RAM / 10 ms CPU).

import { createHash, randomBytes } from "node:crypto";
import { createGeminiGroqFailoverAdapter } from "./adapters/llm/failover-llm.js";
import { createHttpRedactionGate } from "./adapters/redaction/http-redaction-gate.js";
import { D1JourneyStore } from "./adapters/store/d1-journey-store.js";
import {
  D1MilestoneStore,
  type D1DatabaseLike,
} from "./adapters/store/d1-milestone-store.js";
import { D1QuotaStore } from "./adapters/store/d1-quota-store.js";
import { D1SmsNudgeStore } from "./adapters/store/d1-sms-nudge-store.js";
import {
  TwilioAdapter,
  buildPinGatherTwiml,
  buildPinRejectedHangupTwiml,
  buildPressZeroDirectoryTwiml,
  buildStaticIvrTwiml,
  buildTurnTwiml,
  buildWarmHandoffTwiml,
  prewarmRedactor,
} from "./adapters/telephony/twilio-adapter.js";
import { createPersistentQuotaGovernor, createQuotaGovernor } from "./core/quota-governor.js";
import { createTurnHandler } from "./core/turn-handler.js";
import { createPiiFreeLogger } from "./observability/logger.js";
import type { CallLocale, TurnLog } from "./ports/index.js";
import {
  createNotesDeleteHandler,
  createNotesSummaryHandler,
} from "./routes/notes-delete.js";
import {
  createNotesAuthHandler,
  createNotesLogoutHandler,
} from "./routes/notes-auth.js";
import { assertDistinctHmacKeys, deriveAnonId } from "./security/caller-identity.js";
import { detectPromptInjection, isLegalAdviceRequest } from "./security/injection-guard.js";
import { verifyInvitePin } from "./security/invite-pins.js";
import {
  WEB_AUTH_CODE_TTL_SEC,
  evaluateLockoutPreCheck,
} from "./security/web-session.js";
import {
  MAX_TURN_STATE_TTL_SEC,
  signTurnStateToken,
  verifyTurnStateToken,
  type ReplyTemplateKey,
} from "./security/turn-state.js";
import {
  deleteDataGuidance,
  intakeDirectory,
  safeFallback,
  scriptA,
  scriptB,
  scriptC,
  scriptD,
  scriptE,
  summarySms,
} from "./voice/scripts.js";
import { routeInboundSmsKeyword } from "./voice/sms-keywords.js";
import { resolveBelenSystemPrompt } from "./voice/promptLoader.js";
import { D1CountyResourceStore } from "./adapters/store/d1-resource-store.js";
import {
  FALLBACK_CORE_RESOURCE_CONTEXT,
  detectResourceDomainFromText,
  formatResourceReferralSms,
  formatVerifiedResourceContext,
  type CountyResourceDomain,
} from "./core/county-resources.js";
import {
  detectRecoveryJourneysFromText,
  formatActiveJourneysPromptContext,
  formatReturnCallerJourneyGreeting,
  mergeDetectedJourneys,
  parseAndStripJourneyTags,
  resolveJourneyResourceId,
} from "./core/recovery-journeys.js";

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
  readonly PILOT_INBOUND_DID?: string;
  readonly BRAND_ASSET_CACHE_CONTROL?: string;
  readonly REDACTOR_BASE_URL?: string;
  readonly REDACTOR_AUTH_TOKEN?: string;
  readonly DELETE_TOKEN_HMAC_KEY?: string;
  readonly ANON_ID_HMAC_KEY?: string;
  readonly TURN_STATE_HMAC_KEY?: string;
  readonly WEB_SESSION_HMAC_KEY?: string;
  readonly INVITE_PINS_ENC?: string;
  readonly INVITE_PINS_KEY?: string;
  readonly STATIC_IVR_ONLY?: string;
  readonly SMS_ENABLED?: string;
  readonly SMS_DAILY_LIMIT?: string;
  readonly SMS_CALLER_DAILY_LIMIT?: string;
  readonly WARM_HANDOFF_ENABLED?: string;
  readonly WARM_HANDOFF_TARGET_E164?: string;
  readonly REDACTOR_TIMEOUT_MS?: string;
  readonly LLM_PRIMARY_PROVIDER?: string;
  readonly LLM_PRIMARY_BUDGET_RATIO?: string;
  readonly GEMINI_BASE_URL?: string;
  readonly GEMINI_MODEL?: string;
  readonly GEMINI_API_KEY?: string;
  readonly GROQ_BASE_URL?: string;
  readonly GROQ_MODEL?: string;
  readonly GROQ_API_KEY?: string;
  readonly BELEN_COMPILED_PROMPT?: string;
  readonly COUNTY_CODE?: string;
  readonly TWILIO_ACCOUNT_SID?: string;
  readonly TWILIO_AUTH_TOKEN?: string;
  readonly TWILIO_FROM_NUMBER?: string;
}

export const STRICT_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'";

const DEFAULT_BRAND_CACHE = "public, max-age=31536000, immutable";
const MAX_API_BODY_BYTES = 16 * 1024;
const WEBHOOK_REPLAY_TTL_SEC = 300;
const GEMINI_DAILY_LIMIT = 250;
const GROQ_DAILY_LIMIT = 100;

function buildHangupTwiml(text: string, locale: CallLocale): string {
  return buildTurnTwiml({ text, locale, hangup: true });
}

function resolveReplyByKey(key: ReplyTemplateKey, locale: CallLocale): string {
  switch (key) {
    case "scriptA":
      return scriptA("en-US");
    case "scriptB":
      return scriptB();
    case "scriptC":
      return scriptC(locale);
    case "scriptD":
      return scriptD(locale);
    case "scriptE":
      return scriptE(locale);
    case "intakeDirectory":
      return intakeDirectory(locale);
    case "deleteDataGuidance":
      return deleteDataGuidance(locale);
    case "safeFallback":
      return safeFallback(locale);
    case "continuePrompt":
      return locale === "es-US"
        ? "Continuamos en español. ¿Con qué le sería más útil empezar hoy?"
        : "Continuing in English. What would be most helpful to look at today?";
  }
}

function isSpanishSwitchIntent(speech: string, digit: string): boolean {
  if (digit === "2") return true;
  return /\b(?:espa[nñ]ol|spanish)\b/i.test(speech);
}

function isConsentRefusal(speech: string): boolean {
  return /\b(?:no|no acepto|no quiero|do not agree|don't agree|decline|stop|cancel|hang up)\b/i.test(
    speech,
  );
}

function isConsentAffirmative(speech: string, digit: string): boolean {
  if (digit === "1") return true;
  if (!speech.trim() || isConsentRefusal(speech)) return false;
  return /\b(?:yes|yeah|yep|sure|okay|ok|agree|continue|s[ií]|acepto|de acuerdo|continuar|claro)\b/i.test(
    speech,
  );
}

function isValidUsE164(raw: string | undefined | null): raw is string {
  return typeof raw === "string" && /^\+1[2-9]\d{9}$/.test(raw.trim());
}

const MAX_SMS_PER_CALL = 3;
const DEFAULT_SMS_DAILY_LIMIT = 100;
const DEFAULT_SMS_CALLER_DAILY_LIMIT = 6;

function resolvePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt((raw ?? "").trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isResourceSmsRequest(speech: string, digit: string): boolean {
  if (digit === "7") return true;
  if (!speech.trim()) return false;
  return /\b(?:text|send)\s+(?:me\s+)?(?:that|the)\s+(?:number|info|phone)|(?:env[ií]e?me|m[aá]nde?me|env[ií]ame|m[aá]ndame)\s+(?:ese|el)\s+n[uú]mero\b/i.test(
    speech,
  );
}

function detectInboundSmsLocale(body: string, explicitLocale: string | null): CallLocale {
  if (explicitLocale === "es-US") return "es-US";
  if (explicitLocale === "en-US") return "en-US";
  if (/[áéíóúñ¿¡]/i.test(body) || /\b(?:hola|ayuda|corte|necesito|gracias|espa[nñ]ol|numero|abogado)\b/i.test(body)) {
    return "es-US";
  }
  return "en-US";
}

async function tryDispatchSms(params: {
  readonly env: WorkerEnv;
  readonly store: D1MilestoneStore | null;
  readonly adapter: TwilioAdapter;
  readonly to: string | null;
  readonly body: string;
  readonly idemKey: string;
  readonly callSid?: string;
  readonly anonId?: string | null;
  readonly ctx?: ExecutionContextLike;
  readonly log: (entry: TurnLog) => void;
}): Promise<boolean> {
  if (
    params.env.SMS_ENABLED !== "true" ||
    !params.env.TWILIO_ACCOUNT_SID ||
    !params.env.TWILIO_AUTH_TOKEN ||
    !params.env.TWILIO_FROM_NUMBER ||
    !isValidUsE164(params.to) ||
    !params.store
  ) {
    return false;
  }
  const d1Key = `sms_sent:${params.idemKey}`;
  const claimed = await params.store.claimIdemKey(d1Key, 3600);
  if (!claimed) {
    return false;
  }
  if (params.callSid) {
    const sentCount = await params.store.incrementLockoutCounter(
      `sms_cap:${params.callSid}`,
      3600,
    );
    if (sentCount > MAX_SMS_PER_CALL) {
      params.log({ cid: "sms_cap", stage: "consent", status: "fail_closed", ms: 0 });
      return false;
    }
  }
  const utcDate = new Date().toISOString().slice(0, 10);
  const resolvedAnonId =
    params.anonId ?? safeTryDeriveAnonId(params.to, params.env.ANON_ID_HMAC_KEY);
  if (resolvedAnonId) {
    const callerDailyLimit = resolvePositiveInt(
      params.env.SMS_CALLER_DAILY_LIMIT,
      DEFAULT_SMS_CALLER_DAILY_LIMIT,
    );
    const callerDailyCount = await params.store.incrementLockoutCounter(
      `sms_caller_day:${resolvedAnonId}:${utcDate}`,
      86400,
    );
    if (callerDailyCount > callerDailyLimit) {
      params.log({ cid: "sms_caller_cap", stage: "consent", status: "fail_closed", ms: 0 });
      return false;
    }
  }
  if (params.env.DB) {
    const smsDailyLimit = resolvePositiveInt(params.env.SMS_DAILY_LIMIT, DEFAULT_SMS_DAILY_LIMIT);
    const smsQuota = createPersistentQuotaGovernor({
      service: "sms_outbound",
      dailyLimit: smsDailyLimit,
      store: new D1QuotaStore(params.env.DB),
    });
    try {
      await smsQuota.consume(1);
    } catch {
      params.log({ cid: "sms_quota", stage: "consent", status: "fail_closed", ms: 0 });
      return false;
    }
  }
  const nudgeStore = params.env.DB ? new D1SmsNudgeStore(params.env.DB) : null;
  const sendTask = params.adapter
    .sendSmsWithStatus(params.to.trim(), params.body, params.idemKey)
    .then(async (outcome) => {
      if (outcome === "landline_skipped") {
        params.log({ cid: "sms_landline", stage: "consent", status: "ok", ms: 0 });
        await nudgeStore?.recordTelemetry("landline_skipped").catch(() => {});
      } else {
        params.log({ cid: "sms", stage: "consent", status: "ok", ms: 0 });
        await nudgeStore?.recordTelemetry("sent").catch(() => {});
      }
    })
    .catch(async () => {
      params.log({ cid: "sms", stage: "consent", status: "fail_closed", ms: 0 });
      await nudgeStore?.recordTelemetry("bounced").catch(() => {});
    });
  if (params.ctx) {
    params.ctx.waitUntil(sendTask);
  } else {
    await sendTask;
  }
  return true;
}

function safeTryDeriveAnonId(rawFrom: string | null, hmacKey: string | undefined): string | null {
  if (!rawFrom || !hmacKey) return null;
  try {
    return deriveAnonId(rawFrom, hmacKey);
  } catch {
    return null;
  }
}

const PAGE_REWRITES: Readonly<Record<string, string>> = {
  "/": "/pages/index.html",
  "/steps": "/pages/steps.html",
  "/steps/": "/pages/steps.html",
  "/notes": "/pages/notes.html",
  "/notes/": "/pages/notes.html",
  "/privacy": "/pages/privacy.html",
  "/privacy/": "/pages/privacy.html",
  "/terms": "/pages/terms.html",
  "/terms/": "/pages/terms.html",
  "/sms": "/pages/sms.html",
  "/sms/": "/pages/sms.html",
  "/help": "/pages/help.html",
  "/help/": "/pages/help.html",
  "/how-it-works": "/pages/how-it-works.html",
  "/how-it-works/": "/pages/how-it-works.html",
  "/about": "/pages/about.html",
  "/about/": "/pages/about.html",
};

const BLOCKED_BELEN_CTA_DIDS = new Set([
  "+17075421290",
  "+17078434432",
  "+17073405610",
]);

function resolvePilotDidCta(rawDid: string | undefined): { href: string; display: string } {
  const cleaned = (rawDid ?? "").trim();
  if (!/^\+1[2-9]\d{9}$/.test(cleaned) || BLOCKED_BELEN_CTA_DIDS.has(cleaned)) {
    return { href: "/help", display: "" };
  }
  const digits = cleaned.slice(2);
  const display = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  return { href: `tel:${cleaned}`, display };
}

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
    pathname.startsWith("/assets/brand/") ||
    pathname.startsWith("/assets/fonts/")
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

  // Companion HTML pages (/, /steps, /notes, /privacy)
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
    const notesNoStore =
      pathname === "/notes" || pathname === "/notes/"
        ? { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" }
        : undefined;
    if (request.method === "GET") {
      let html = await assetRes.text();
      if (url.searchParams.get("theme") === "light") {
        html = html.replace('data-theme="dark"', 'data-theme="light"');
      }
      if (pathname === "/") {
        const cta = resolvePilotDidCta(env.PILOT_INBOUND_DID);
        html = html
          .replace("{{CALL_BELEN_HREF}}", cta.href)
          .replace("{{CALL_BELEN_NUMBER}}", cta.display);
      }
      return withSecurityHeaders(
        new Response(html, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers: assetRes.headers,
        }),
        notesNoStore,
      );
    }
    return withSecurityHeaders(assetRes, notesNoStore);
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
    const cacheExtra =
      pathname.startsWith("/assets/brand/") || pathname.startsWith("/assets/fonts/")
        ? { "Cache-Control": env.BRAND_ASSET_CACHE_CONTROL ?? DEFAULT_BRAND_CACHE }
        : undefined;
    return withSecurityHeaders(assetRes, cacheExtra);
  }

  // Unified single-PIN & single-use link session exchange (S7-AUTH-02, ADR-003, Ruling S7-3)
  if (pathname === "/api/notes/auth") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_API_BODY_BYTES) {
      return jsonResponse({ error: "payload_too_large" }, 413);
    }
    if (!env.DB || !env.WEB_SESSION_HMAC_KEY) {
      return jsonResponse({ error: "service_unconfigured" }, 503);
    }
    try {
      assertDistinctHmacKeys({
        anonIdKey: env.ANON_ID_HMAC_KEY,
        deleteTokenKey: env.DELETE_TOKEN_HMAC_KEY,
        turnStateKey: env.TURN_STATE_HMAC_KEY,
        invitePinsKey: env.INVITE_PINS_KEY,
        webSessionKey: env.WEB_SESSION_HMAC_KEY,
      });
    } catch {
      return jsonResponse({ error: "misconfigured_keys" }, 503);
    }
    const handler = createNotesAuthHandler({
      store: new D1MilestoneStore(env.DB),
      publicOrigin: origin,
      webSessionSecret: env.WEB_SESSION_HMAC_KEY,
      anonIdHmacKey: env.ANON_ID_HMAC_KEY,
      invitePinsEnc: env.INVITE_PINS_ENC,
      invitePinsKey: env.INVITE_PINS_KEY,
    });
    const clonedReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const res = await handler(clonedReq);
    return withSecurityHeaders(res, {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    });
  }

  if (pathname === "/api/notes/logout") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const handler = createNotesLogoutHandler(origin);
    const res = await handler(request);
    return withSecurityHeaders(res, {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    });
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
      webSessionSecret: env.WEB_SESSION_HMAC_KEY,
      publicOrigin: origin,
    });
    const clonedReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const res = await handler(clonedReq);
    return withSecurityHeaders(res, {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    });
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
      webSessionSecret: env.WEB_SESSION_HMAC_KEY,
      publicOrigin: origin,
    });
    const clonedReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const res = await handler(clonedReq);
    return withSecurityHeaders(res, {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    });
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

  // Authenticated Twilio inbound, turn, warm-handoff status, and inbound SMS webhooks
  if (
    pathname === "/webhooks/inbound" ||
    pathname === "/webhooks/turn" ||
    pathname === "/webhooks/handoff-status" ||
    pathname === "/webhooks/sms"
  ) {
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
    const params = new URLSearchParams(rawBody);
    const callSid = (params.get("CallSid") ?? "unknown").trim().slice(0, 64);
    const rawFrom = params.get("From");
    const digit = (params.get("Digits") ?? "").trim();
    const speech = (params.get("SpeechResult") ?? "").trim();
    const nowSec = Math.floor(Date.now() / 1000);

    try {
      assertDistinctHmacKeys({
        anonIdKey: env.ANON_ID_HMAC_KEY,
        deleteTokenKey: env.DELETE_TOKEN_HMAC_KEY,
        turnStateKey: env.TURN_STATE_HMAC_KEY,
        invitePinsKey: env.INVITE_PINS_KEY,
        webSessionKey: env.WEB_SESSION_HMAC_KEY,
      });
    } catch {
      log({ cid: "hmac_key_reuse", stage: "consent", status: "fail_closed", ms: 0 });
      return jsonResponse({ error: "misconfigured_keys" }, 503);
    }

    if (pathname === "/webhooks/sms") {
      // S7-SMS-02 (#158): Deterministic zero-LLM inbound SMS keyword router + FCC 7-keyword opt-out; zero body logged.
      const optOutType = params.get("OptOutType") ?? "";
      const rawSmsBody = params.get("Body") ?? "";
      const smsLocale = detectInboundSmsLocale(rawSmsBody, url.searchParams.get("locale"));
      const pilotCta = resolvePilotDidCta(env.PILOT_INBOUND_DID ?? env.TWILIO_FROM_NUMBER);
      const routed = routeInboundSmsKeyword({
        optOutType,
        rawBody: rawSmsBody,
        detectedLocale: smsLocale,
        pilotPhoneDisplay: pilotCta.display || undefined,
      });

      const anonId = safeTryDeriveAnonId(rawFrom, env.ANON_ID_HMAC_KEY);
      if (env.DB && anonId) {
        const store = new D1MilestoneStore(env.DB);
        const nudgeStore = new D1SmsNudgeStore(env.DB);
        if (routed.eraseCallerData) {
          await store.deleteCallerData(anonId);
        } else if (routed.purgeAuthCodes) {
          await store.purgeWebAuthCodes(anonId);
          const canceled = await nudgeStore.cancelNudge(anonId).catch(() => false);
          if (canceled) {
            await nudgeStore.recordTelemetry("nudge_canceled").catch(() => {});
          }
          if (routed.action === "opt_out") {
            await nudgeStore.recordTelemetry("opt_out").catch(() => {});
          }
        }
      }

      if (routed.action === "opt_out" || routed.reply === null) {
        log({ cid: "sms_optout", stage: "consent", status: "opt_out", ms: 0 });
        return xmlResponse('<?xml version="1.0" encoding="UTF-8"?>\n<Response/>', 200);
      }

      const replyBody = routed.reply
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      log({
        cid: routed.action === "fallback" ? "sms_inbound" : `sms_${routed.action}`,
        stage: "consent",
        status: "ok",
        ms: 0,
      });
      return xmlResponse(
        `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Message>${replyBody}</Message>\n</Response>`,
        200,
      );
    }

    if (pathname === "/webhooks/handoff-status") {
      const dialStatus = (params.get("DialCallStatus") ?? "").trim().toLowerCase();
      const handoffLocale: CallLocale =
        url.searchParams.get("locale") === "es-US" ? "es-US" : "en-US";
      if (dialStatus === "completed" || dialStatus === "answered") {
        log({ cid: "handoff_done", stage: "consent", status: "ok", ms: 0 });
        return xmlResponse(
          '<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Hangup/>\n</Response>',
          200,
        );
      }
      log({ cid: "handoff_fallback", stage: "consent", status: "handoff", ms: 0 });
      return xmlResponse(
        buildPressZeroDirectoryTwiml({
          locale: handoffLocale,
          actionUrl: `${origin}/ivr/static/dtmf?locale=${handoffLocale}`,
        }),
        200,
      );
    }

    const pinGateConfigured = Boolean(
      env.INVITE_PINS_ENC && env.INVITE_PINS_KEY && env.TURN_STATE_HMAC_KEY,
    );

    if (pathname === "/webhooks/inbound") {
      // Closed-pilot upfront DTMF-only PIN gate (Ruling S9-1, #265) or static IVR fallback when PIN secrets are unset
      if (env.STATIC_IVR_ONLY === "true") {
        if (pinGateConfigured) {
          log({ cid: "pin_prompt", stage: "consent", status: "ok", ms: 0 });
          const pinActionUrl = `${origin}/webhooks/turn?st=${encodeURIComponent(
            signTurnStateToken(
              {
                v: 2,
                callSid,
                locale: "en-US",
                consented: false,
                retryCount: 0,
                lastAction: "pin_prompt",
                lastReplyKey: "scriptA",
                ivrOnlyOverride: false,
                pinMode: true,
                exp: nowSec + MAX_TURN_STATE_TTL_SEC,
              },
              env.TURN_STATE_HMAC_KEY!,
              nowSec,
            ),
          )}`;
          return xmlResponse(
            buildPinGatherTwiml({
              mode: "closed_pilot",
              locale: "en-US",
              actionUrl: pinActionUrl,
            }),
            200,
          );
        }
        log({ cid: "static_ivr", stage: "consent", status: "handoff", ms: 0 });
        return xmlResponse(
          buildStaticIvrTwiml({
            actionUrl: `${origin}/ivr/static/dtmf`,
            digit: digit || null,
          }),
          200,
        );
      }

      if (env.REDACTOR_BASE_URL && env.REDACTOR_AUTH_TOKEN) {
        const healthzUrl = `${env.REDACTOR_BASE_URL.replace(/\/+$/, "")}/v1/health`;
        prewarmRedactor({
          healthzUrl,
          authToken: env.REDACTOR_AUTH_TOKEN,
          fetchImpl,
          waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
        });
      }

      let isReturnCaller = false;
      let activeJourneys: import("./ports/index.js").CallerJourneyRecord[] = [];
      const anonId = safeTryDeriveAnonId(rawFrom, env.ANON_ID_HMAC_KEY);
      if (anonId && env.DB) {
        const store = new D1MilestoneStore(env.DB);
        const existingMilestones = await store.listMilestoneSummaries(anonId);
        try {
          const journeyStore = new D1JourneyStore(env.DB);
          activeJourneys = await journeyStore.listActiveJourneys(anonId);
        } catch (err) {
          if (!String(err).includes("no such table")) {
            throw err;
          }
        }
        isReturnCaller = existingMilestones.length > 0 || activeJourneys.length > 0;
      }

      const greetingKey: ReplyTemplateKey = isReturnCaller ? "scriptC" : "scriptA";
      const greeting = isReturnCaller
        ? formatReturnCallerJourneyGreeting(scriptC("en-US"), activeJourneys, "en-US")
        : scriptA("en-US");
      const turnActionUrl = env.TURN_STATE_HMAC_KEY
        ? `${origin}/webhooks/turn?st=${encodeURIComponent(
            signTurnStateToken(
              {
                v: 1,
                callSid,
                locale: "en-US",
                consented: false,
                retryCount: 0,
                lastAction: "opening",
                lastReplyKey: greetingKey,
                exp: nowSec + MAX_TURN_STATE_TTL_SEC,
              },
              env.TURN_STATE_HMAC_KEY,
              nowSec,
            ),
          )}`
        : `${origin}/webhooks/turn`;

      log({ cid: "inbound", stage: "consent", status: "ok", ms: 0 });
      const twiml = buildTurnTwiml({
        text: greeting,
        locale: "en-US",
        actionUrl: turnActionUrl,
        isDisclosure: true,
      });
      return xmlResponse(twiml, 200);
    }

    // Live multi-turn /webhooks/turn with stateless HMAC turn token (S3-VOICE-01, Ruling S3-7)
    const verifiedState = verifyTurnStateToken(
      url.searchParams.get("st"),
      env.TURN_STATE_HMAC_KEY,
      callSid,
      nowSec,
    );
    if (!verifiedState.ok || !env.TURN_STATE_HMAC_KEY) {
      log({ cid: "turn_invalid_state", stage: "consent", status: "fail_closed", ms: 0 });
      return xmlResponse(
        buildStaticIvrTwiml({ actionUrl: `${origin}/ivr/static/dtmf`, digit: digit || null }),
        200,
      );
    }

    const state = verifiedState.payload;
    const signNextUrl = (next: {
      locale: CallLocale;
      consented: boolean;
      retryCount: number;
      lastAction: string;
      lastReplyKey: ReplyTemplateKey;
      ivrOnlyOverride?: boolean;
      pinMode?: boolean;
      lastResourceDomain?: CountyResourceDomain;
    }): string => {
      const ivrOnlyOverride = next.ivrOnlyOverride ?? state.ivrOnlyOverride === true;
      const pinMode = next.pinMode ?? false;
      const lastResourceDomain = next.lastResourceDomain ?? state.lastResourceDomain;
      const payload =
        ivrOnlyOverride || pinMode || lastResourceDomain
          ? {
              v: 2 as const,
              callSid,
              locale: next.locale,
              consented: next.consented,
              retryCount: next.retryCount,
              lastAction: next.lastAction,
              lastReplyKey: next.lastReplyKey,
              ivrOnlyOverride,
              pinMode,
              ...(lastResourceDomain ? { lastResourceDomain } : {}),
              exp: nowSec + MAX_TURN_STATE_TTL_SEC,
            }
          : {
              v: 1 as const,
              callSid,
              locale: next.locale,
              consented: next.consented,
              retryCount: next.retryCount,
              lastAction: next.lastAction,
              lastReplyKey: next.lastReplyKey,
              exp: nowSec + MAX_TURN_STATE_TTL_SEC,
            };
      return `${origin}/webhooks/turn?st=${encodeURIComponent(
        signTurnStateToken(payload, env.TURN_STATE_HMAC_KEY!, nowSec),
      )}`;
    };

    // S4-VOICE-04: Invite PIN verification step (evaluated strictly after ?st= verification)
    if (state.pinMode) {
      const anonId = safeTryDeriveAnonId(rawFrom, env.ANON_ID_HMAC_KEY);
      if (!env.DB || !env.INVITE_PINS_ENC || !env.INVITE_PINS_KEY || !anonId) {
        log({ cid: "pin_fail_closed", stage: "consent", status: "fail_closed", ms: 0 });
        return xmlResponse(
          buildStaticIvrTwiml({ actionUrl: `${origin}/ivr/static/dtmf`, digit: null }),
          200,
        );
      }

      const store = new D1MilestoneStore(env.DB);
      const lockoutKey = `pin_lockout:${anonId}`;
      const existingLockout = await store.getIdemResult(lockoutKey);
      let sharedLocked = false;
      try {
        const cred = await store.getCallerAuthCredential(anonId);
        sharedLocked = !evaluateLockoutPreCheck(cred, nowSec).allowed;
      } catch (err) {
        if (!String(err).includes("no such table")) {
          throw err;
        }
      }
      if ((existingLockout && existingLockout.status >= 3) || sharedLocked) {
        log({ cid: "pin_locked", stage: "consent", status: "fail_closed", ms: 0 });
        return xmlResponse(buildPinRejectedHangupTwiml(state.locale), 200);
      }

      const pinCheck = verifyInvitePin(digit, env.INVITE_PINS_ENC, env.INVITE_PINS_KEY);
      if (!pinCheck.valid) {
        const failCount = await store.incrementLockoutCounter(lockoutKey, 1800);
        let sharedLockedAfterFail = false;
        try {
          const authState = await store.recordCallerAuthFailure(anonId);
          sharedLockedAfterFail =
            authState.adminReviewRequired || authState.lockedUntil !== null;
        } catch (err) {
          if (!String(err).includes("no such table")) {
            throw err;
          }
        }
        log({ cid: "pin_invalid", stage: "consent", status: "fail_closed", ms: 0 });
        if (failCount >= 3 || sharedLockedAfterFail) {
          return xmlResponse(buildPinRejectedHangupTwiml(state.locale), 200);
        }
        return xmlResponse(
          buildPinGatherTwiml({
            locale: state.locale,
            mode: "retry",
            actionUrl: signNextUrl({
              locale: state.locale,
              consented: false,
              retryCount: state.retryCount + 1,
              lastAction: "pin_retry",
              lastReplyKey: state.lastReplyKey,
              ivrOnlyOverride: false,
              pinMode: true,
            }),
          }),
          200,
        );
      }

      try {
        await store.resetCallerAuthFailures(anonId);
      } catch (err) {
        if (!String(err).includes("no such table")) {
          throw err;
        }
      }

      // Valid PIN: prewarm redactor, set ivrOnlyOverride=true, and consented=true post-disclosure (Ruling S9-2, #266)
      if (env.REDACTOR_BASE_URL && env.REDACTOR_AUTH_TOKEN) {
        const healthzUrl = `${env.REDACTOR_BASE_URL.replace(/\/+$/, "")}/v1/health`;
        prewarmRedactor({
          healthzUrl,
          authToken: env.REDACTOR_AUTH_TOKEN,
          fetchImpl,
          waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
        });
      }

      const existingMilestones = await store.listMilestoneSummaries(anonId);
      let activeJourneys: import("./ports/index.js").CallerJourneyRecord[] = [];
      try {
        const journeyStore = new D1JourneyStore(env.DB);
        activeJourneys = await journeyStore.listActiveJourneys(anonId);
      } catch (err) {
        if (!String(err).includes("no such table")) {
          throw err;
        }
      }
      const isReturnCaller = existingMilestones.length > 0 || activeJourneys.length > 0;
      const greetingKey: ReplyTemplateKey = isReturnCaller ? "scriptC" : "scriptA";
      const greeting = isReturnCaller
        ? formatReturnCallerJourneyGreeting(scriptC("en-US"), activeJourneys, "en-US")
        : scriptA("en-US");
      log({ cid: "pin_granted", stage: "consent", status: "ok", ms: 0 });
      return xmlResponse(
        buildTurnTwiml({
          text: greeting,
          locale: "en-US",
          isDisclosure: true,
          actionUrl: signNextUrl({
            locale: "en-US",
            consented: true,
            retryCount: 0,
            lastAction: "pin_opening",
            lastReplyKey: greetingKey,
            ivrOnlyOverride: true,
            pinMode: false,
          }),
        }),
        200,
      );
    }

    // S4-VOICE-04: Evaluate STATIC_IVR_ONLY && !state.ivrOnlyOverride after ?st= verification
    if (env.STATIC_IVR_ONLY === "true" && !state.ivrOnlyOverride) {
      if (digit === "*" && pinGateConfigured) {
        log({ cid: "pin_prompt", stage: "consent", status: "ok", ms: 0 });
        return xmlResponse(
          buildPinGatherTwiml({
            locale: state.locale,
            actionUrl: signNextUrl({
              locale: state.locale,
              consented: false,
              retryCount: 0,
              lastAction: "pin_prompt",
              lastReplyKey: state.lastReplyKey,
              ivrOnlyOverride: false,
              pinMode: true,
            }),
          }),
          200,
        );
      }
      log({ cid: "static_ivr", stage: "consent", status: "handoff", ms: 0 });
      const nextStaticLocale: CallLocale =
        digit === "2" ? "es-US" : digit === "1" ? "en-US" : state.locale;
      const nextStaticActionUrl = pinGateConfigured
        ? signNextUrl({
            locale: nextStaticLocale,
            consented: false,
            retryCount: 0,
            lastAction: "static_ivr",
            lastReplyKey: state.lastReplyKey,
            ivrOnlyOverride: false,
            pinMode: false,
          })
        : `${origin}/ivr/static/dtmf`;
      return xmlResponse(
        buildStaticIvrTwiml({
          actionUrl: nextStaticActionUrl,
          digit: digit || null,
          locale: nextStaticLocale,
        }),
        200,
      );
    }

    // Pre-consent handling: EN->ES switch MUST replay full Script B before consented=true
    if (!state.consented) {
      if (digit === "9") {
        // Ruling S6-1: Press 9 is strictly penalty-free exit-only (zero STT/LLM, zero SMS).
        log({ cid: "turn_opt_out", stage: "consent", status: "opt_out", ms: 0 });
        return xmlResponse(buildHangupTwiml(scriptE(state.locale), state.locale), 200);
      }
      if (isSpanishSwitchIntent(speech, digit)) {
        log({ cid: "turn_lang_es", stage: "consent", status: "ok", ms: 0 });
        return xmlResponse(
          buildTurnTwiml({
            text: scriptB(),
            locale: "es-US",
            isDisclosure: true,
            actionUrl: signNextUrl({
              locale: "es-US",
              consented: false,
              retryCount: 0,
              lastAction: "opening",
              lastReplyKey: "scriptB",
            }),
          }),
          200,
        );
      }
      if (digit === "0") {
        log({ cid: "turn_dir", stage: "consent", status: "handoff", ms: 0 });
        if (
          env.WARM_HANDOFF_ENABLED === "true" &&
          isValidUsE164(env.WARM_HANDOFF_TARGET_E164)
        ) {
          return xmlResponse(
            buildWarmHandoffTwiml({
              targetE164: env.WARM_HANDOFF_TARGET_E164,
              locale: state.locale,
              actionUrl: `${origin}/webhooks/handoff-status?locale=${state.locale}`,
            }),
            200,
          );
        }
        return xmlResponse(
          buildPressZeroDirectoryTwiml({
            locale: state.locale,
            actionUrl: signNextUrl({
              locale: state.locale,
              consented: false,
              retryCount: 0,
              lastAction: "handoff",
              lastReplyKey: "intakeDirectory",
            }),
          }),
          200,
        );
      }
      if (digit === "8") {
        return xmlResponse(
          buildTurnTwiml({
            text: resolveReplyByKey(state.lastReplyKey, state.locale),
            locale: state.locale,
            actionUrl: signNextUrl({
              locale: state.locale,
              consented: false,
              retryCount: state.retryCount,
              lastAction: "repeat",
              lastReplyKey: state.lastReplyKey,
            }),
          }),
          200,
        );
      }

      // S4-VOICE-00: Affirmative opt-in gate (check negation FIRST, then Press 1 or spoken yes/sí)
      if (isConsentRefusal(speech)) {
        log({ cid: "turn_opt_out", stage: "consent", status: "opt_out", ms: 0 });
        return xmlResponse(buildHangupTwiml(scriptE(state.locale), state.locale), 200);
      }

      if (isConsentAffirmative(speech, digit)) {
        log({ cid: "turn_consent_granted", stage: "consent", status: "ok", ms: 0 });
        const promptText =
          state.locale === "es-US"
            ? "Gracias. ¿Con qué le sería más útil empezar hoy?"
            : "Thank you. What would be most helpful to look at today?";
        return xmlResponse(
          buildTurnTwiml({
            text: promptText,
            locale: state.locale,
            actionUrl: signNextUrl({
              locale: state.locale,
              consented: true,
              retryCount: 0,
              lastAction: "consent_granted",
              lastReplyKey: "continuePrompt",
            }),
          }),
          200,
        );
      }

      const nextRetry = state.retryCount + 1;
      if (nextRetry >= 2) {
        log({ cid: "turn_consent_timeout", stage: "consent", status: "opt_out", ms: 0 });
        return xmlResponse(buildHangupTwiml(scriptE(state.locale), state.locale), 200);
      }

      const repromptText =
        state.locale === "es-US"
          ? "Para aceptar y continuar, presione 1 o diga 'sí'. Si prefiere no continuar, presione 9 para nuestra guía escrita en beaconstep.org."
          : "To agree and continue, press 1 or say 'yes'. If you would rather not continue, press 9 for our written guide at beaconstep.org.";
      return xmlResponse(
        buildTurnTwiml({
          text: repromptText,
          locale: state.locale,
          actionUrl: signNextUrl({
            locale: state.locale,
            consented: false,
            retryCount: nextRetry,
            lastAction: "consent_reprompt",
            lastReplyKey: state.lastReplyKey,
          }),
        }),
        200,
      );
    }

    // Caller stayed on the line past disclosure -> consented=true
    const effectiveLocale: CallLocale =
      digit === "2" ? "es-US" : digit === "1" ? "en-US" : state.locale;
    if (
      !env.DB ||
      !env.REDACTOR_BASE_URL ||
      !env.REDACTOR_AUTH_TOKEN ||
      (!env.GROQ_API_KEY && !env.GEMINI_API_KEY)
    ) {
      log({ cid: "turn_unconfigured", stage: "redaction", status: "fail_closed", ms: 0 });
      return xmlResponse(buildHangupTwiml(safeFallback(effectiveLocale), effectiveLocale), 200);
    }

    const store = new D1MilestoneStore(env.DB);
    const smsAllowed =
      env.SMS_ENABLED === "true" &&
      (env.STATIC_IVR_ONLY !== "true" || state.ivrOnlyOverride === true);

    // S6-SMS-02 (Ruling S6-1): Consented Press 7 or spoken EN/ES verified resource referral SMS
    if (isResourceSmsRequest(speech, digit)) {
      const countyCodeForSms = (env.COUNTY_CODE ?? "sonoma_ca").trim() || "sonoma_ca";
      const requestedDomain: CountyResourceDomain =
        detectResourceDomainFromText(speech) ?? state.lastResourceDomain ?? "legal_aid";
      const resourceStore = new D1CountyResourceStore(env.DB);
      let targetResource =
        requestedDomain === "legal_aid"
          ? await resourceStore.getVerifiedResourceById("sonoma-legal-aid-main")
          : requestedDomain === "mental_health_crisis"
            ? await resourceStore.getVerifiedResourceById(
                /\b911\b/i.test(speech) ? "sonoma-crisis-911" : "sonoma-crisis-988",
              )
            : null;
      if (!targetResource) {
        const domainRows = await resourceStore.listVerifiedResources(
          countyCodeForSms,
          requestedDomain,
        );
        targetResource =
          domainRows[0] ?? (await resourceStore.getVerifiedResourceById("sonoma-legal-aid-main"));
      }
      const formattedSms = targetResource
        ? formatResourceReferralSms(targetResource, effectiveLocale)
        : null;
      let dispatched = false;
      if (smsAllowed && targetResource && formattedSms) {
        dispatched = await tryDispatchSms({
          env,
          store,
          adapter,
          to: rawFrom,
          body: formattedSms,
          idemKey: `resource:${callSid}:${targetResource.id}`,
          callSid,
          ctx,
          log,
        });
      }
      const confirmReply = dispatched
        ? effectiveLocale === "es-US"
          ? "Listo, le envié ese número verificado por mensaje de texto. ¿En qué más puedo ayudarle hoy?"
          : "Done, I just texted that verified number to your phone. What else can I help you with today?"
        : effectiveLocale === "es-US"
          ? "Los mensajes de texto no están disponibles en esta llamada ahora mismo. Puede escuchar los números locales presionando 0 o visitar beaconstep.org/help."
          : "Text messages are not available on this call right now. You can press 0 to hear verified local numbers or visit beaconstep.org/help.";
      return xmlResponse(
        buildTurnTwiml({
          text: confirmReply,
          locale: effectiveLocale,
          actionUrl: signNextUrl({
            locale: effectiveLocale,
            consented: true,
            retryCount: 0,
            lastAction: "resource_sms",
            lastReplyKey: "continuePrompt",
            lastResourceDomain: requestedDomain,
          }),
        }),
        200,
      );
    }

    const quotaStore = new D1QuotaStore(env.DB);
    const geminiQuota = env.GEMINI_API_KEY
      ? createPersistentQuotaGovernor({
          service: "gemini_free",
          dailyLimit: GEMINI_DAILY_LIMIT,
          store: quotaStore,
        })
      : createQuotaGovernor({ service: "gemini_free", dailyLimit: GEMINI_DAILY_LIMIT });
    const groqQuota = env.GROQ_API_KEY
      ? createPersistentQuotaGovernor({
          service: "groq_free",
          dailyLimit: GROQ_DAILY_LIMIT,
          store: quotaStore,
        })
      : createQuotaGovernor({ service: "groq_free", dailyLimit: GROQ_DAILY_LIMIT });

    const redactor = createHttpRedactionGate({
      endpointUrl: env.REDACTOR_BASE_URL,
      authToken: env.REDACTOR_AUTH_TOKEN,
      fetchImpl,
    });
    const primaryProvider =
      env.LLM_PRIMARY_PROVIDER === "gemini_free" ? "gemini_free" : "groq_free";
    const parsedRatio = Number.parseFloat(env.LLM_PRIMARY_BUDGET_RATIO ?? "");
    const primaryBudgetRatio = Number.isFinite(parsedRatio) ? parsedRatio : undefined;
    // S5-VOICE-01 (Ruling S5-2): Query D1 county_resources directly (zero KV) and append
    // verified resource context strictly AFTER the frozen static prompt prefix; fail closed to static core.
    const countyCode = (env.COUNTY_CODE ?? "sonoma_ca").trim() || "sonoma_ca";
    let countyResourceContext = FALLBACK_CORE_RESOURCE_CONTEXT[effectiveLocale];
    const turnAnonId = safeTryDeriveAnonId(rawFrom, env.ANON_ID_HMAC_KEY);
    let turnActiveJourneys: import("./ports/index.js").CallerJourneyRecord[] = [];
    if (env.DB) {
      try {
        const resourceStore = new D1CountyResourceStore(env.DB);
        const verifiedRows = await resourceStore.listVerifiedResources(countyCode);
        countyResourceContext = formatVerifiedResourceContext(verifiedRows, effectiveLocale);
      } catch {
        countyResourceContext = FALLBACK_CORE_RESOURCE_CONTEXT[effectiveLocale];
      }
      if (turnAnonId) {
        try {
          const journeyStore = new D1JourneyStore(env.DB);
          turnActiveJourneys = await journeyStore.listActiveJourneys(turnAnonId);
        } catch (err) {
          if (!String(err).includes("no such table")) {
            throw err;
          }
        }
      }
    }
    const journeyPromptContext = formatActiveJourneysPromptContext(
      turnActiveJourneys,
      effectiveLocale,
    );
    const dynamicTurnContext = `${countyResourceContext}\n\n${journeyPromptContext}`;

    const llm = createGeminiGroqFailoverAdapter({
      primaryProvider,
      primaryBudgetRatio,
      geminiBaseUrl:
        env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai",
      geminiApiKey: env.GEMINI_API_KEY,
      geminiModel: env.GEMINI_MODEL ?? "gemini-3.1-flash-lite",
      geminiQuota,
      groqBaseUrl: env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1",
      groqApiKey: env.GROQ_API_KEY,
      groqModel: env.GROQ_MODEL ?? "openai/gpt-oss-20b",
      groqQuota,
      invokedPostRedactionGate: true,
      resolveSystemPrompt: (locale) =>
        resolveBelenSystemPrompt(locale, env.BELEN_COMPILED_PROMPT, dynamicTurnContext),
      cid: "turn",
      log,
      fetchImpl,
    });

    const parsedRedactorMs = Number.parseInt(env.REDACTOR_TIMEOUT_MS ?? "400", 10);
    const handler = createTurnHandler({
      store,
      redactor,
      llm,
      isLegalAdviceRequest,
      isInjection: (text) => detectPromptInjection(text).blocked,
      breakerOpen: () => redactor.isOpen(),
      recordFailure: () => {},
      log,
      compiledPrompt: env.BELEN_COMPILED_PROMPT,
      redactionTimeoutMs: Number.isFinite(parsedRedactorMs) ? parsedRedactorMs : 400,
    });

    const turnOut = await handler.handleTurn({
      cid: "turn",
      idemKey: `turn:${replayHash}`,
      consented: true,
      locale: effectiveLocale,
      text: speech,
      dtmfDigit: digit || undefined,
      retryCount: state.retryCount,
      lastReply: resolveReplyByKey(state.lastReplyKey, effectiveLocale),
    });

    if (turnOut.action === "delete_data") {
      const anonId = safeTryDeriveAnonId(rawFrom, env.ANON_ID_HMAC_KEY);
      if (anonId) {
        await store.deleteCallerData(anonId);
      }
      return xmlResponse(
        buildTurnTwiml({
          text: turnOut.reply,
          locale: effectiveLocale,
          actionUrl: signNextUrl({
            locale: effectiveLocale,
            consented: true,
            retryCount: 0,
            lastAction: "delete_data",
            lastReplyKey: "deleteDataGuidance",
          }),
        }),
        200,
      );
    }

    if (turnOut.action === "sms_guide") {
      // Ruling S6-1: Press 9 is strictly exit-only (zero unsolicited SMS on exit).
      return xmlResponse(buildHangupTwiml(turnOut.reply, effectiveLocale), 200);
    }

    if (turnOut.action === "handoff") {
      if (digit === "0") {
        if (
          env.WARM_HANDOFF_ENABLED === "true" &&
          isValidUsE164(env.WARM_HANDOFF_TARGET_E164)
        ) {
          return xmlResponse(
            buildWarmHandoffTwiml({
              targetE164: env.WARM_HANDOFF_TARGET_E164,
              locale: effectiveLocale,
              actionUrl: `${origin}/webhooks/handoff-status?locale=${effectiveLocale}`,
            }),
            200,
          );
        }
        // Ruling S3-2 & S6-SMS-02: Press 0 reads verified Legal Aid directory with repeat (8) and optional Press 7 SMS
        return xmlResponse(
          buildPressZeroDirectoryTwiml({
            locale: effectiveLocale,
            smsEnabled: smsAllowed,
            actionUrl: signNextUrl({
              locale: effectiveLocale,
              consented: true,
              retryCount: 0,
              lastAction: "handoff",
              lastReplyKey: "intakeDirectory",
              lastResourceDomain: "legal_aid",
            }),
          }),
          200,
        );
      }
      return xmlResponse(buildHangupTwiml(turnOut.reply, effectiveLocale), 200);
    }

    // S9-JOURNEY-01 (#271): Option B Hybrid multi-journey detection, D1 state persistence, and post-call referral SMS
    const parsedReply = parseAndStripJourneyTags(turnOut.reply);
    const spokenReply = parsedReply.spokenReply || turnOut.reply;
    const detectedJourneys =
      turnOut.action === "speak" && digit !== "1" && digit !== "2"
        ? mergeDetectedJourneys(parsedReply.journeys, detectRecoveryJourneysFromText(speech))
        : [];
    let dispatchedJourneySms = false;

    if (turnOut.action === "speak" && digit !== "1" && digit !== "2" && turnAnonId && env.DB) {
      const journeyStore = new D1JourneyStore(env.DB);
      const resourceStore = new D1CountyResourceStore(env.DB);
      const statusUpdatedKeys = new Set<string>();

      for (const upd of parsedReply.statusUpdates) {
        statusUpdatedKeys.add(upd.journeyKey);
        try {
          await journeyStore.upsertJourneyState({
            anonId: turnAnonId,
            journeyKey: upd.journeyKey,
            currentStep: 1,
            status: upd.status,
            locale: effectiveLocale,
            incrementBarrier: upd.status === "barrier_plan_b",
          });
        } catch (err) {
          if (!String(err).includes("no such table")) {
            throw err;
          }
        }
      }

      for (const journeyKey of detectedJourneys) {
        if (statusUpdatedKeys.has(journeyKey)) {
          continue;
        }
        let referralDispatched = false;
        if (smsAllowed) {
          try {
            const targetResId = resolveJourneyResourceId(journeyKey, speech);
            const targetResource = await resourceStore.getVerifiedResourceById(targetResId);
            const formattedSms = targetResource
              ? formatResourceReferralSms(targetResource, effectiveLocale)
              : null;
            if (targetResource && formattedSms) {
              referralDispatched = await tryDispatchSms({
                env,
                store,
                adapter,
                to: rawFrom,
                body: formattedSms,
                idemKey: `journey:${callSid}:${journeyKey}`,
                callSid,
                anonId: turnAnonId,
                ctx,
                log,
              });
              if (referralDispatched) {
                dispatchedJourneySms = true;
              }
            }
          } catch (err) {
            if (!String(err).includes("no such table")) {
              throw err;
            }
          }
        }
        try {
          await journeyStore.upsertJourneyState({
            anonId: turnAnonId,
            journeyKey,
            currentStep: 1,
            status: referralDispatched ? "referral_sent" : "active",
            locale: effectiveLocale,
          });
        } catch (err) {
          if (!String(err).includes("no such table")) {
            throw err;
          }
        }
      }
    }

    // S4-VOICE-01 & S6-SMS-02: Dispatch single-segment /notes#c=<code> summary SMS once per call
    // when no direct journey referral SMS was sent on this turn (never on mid-call DTMF 1/2 language switch).
    if (
      turnOut.action === "speak" &&
      smsAllowed &&
      !dispatchedJourneySms &&
      digit !== "1" &&
      digit !== "2"
    ) {
      if (turnAnonId) {
        const smsIdemKey = `summary:${callSid}`;
        const shortCode = randomBytes(12).toString("base64url").slice(0, 16);
        const codeHash = createHash("sha256").update(shortCode, "utf8").digest("hex");
        const jti = randomBytes(12).toString("hex");
        const expiresAtIso = new Date((nowSec + WEB_AUTH_CODE_TTL_SEC) * 1000).toISOString();
        const dispatched = await tryDispatchSms({
          env,
          store,
          adapter,
          to: rawFrom,
          body: summarySms(effectiveLocale, shortCode),
          idemKey: smsIdemKey,
          callSid,
          anonId: turnAnonId,
          ctx,
          log,
        });
        if (dispatched) {
          await store.createNoteCode(codeHash, turnAnonId, jti, expiresAtIso).catch(() => {});
          await store.createWebAuthCode(codeHash, turnAnonId, "notes_summary", expiresAtIso).catch(() => {});
        }
      }
    }

    const detectedDomain = detectResourceDomainFromText(speech) ?? state.lastResourceDomain;
    const nextReplyKey: ReplyTemplateKey =
      turnOut.action === "upl_pivot"
        ? "scriptD"
        : turnOut.action === "repeat"
          ? state.lastReplyKey
          : "continuePrompt";

    return xmlResponse(
      buildTurnTwiml({
        text: spokenReply,
        locale: effectiveLocale,
        actionUrl: signNextUrl({
          locale: effectiveLocale,
          consented: true,
          retryCount: turnOut.retryCount,
          lastAction: turnOut.action,
          lastReplyKey: nextReplyKey,
          ...(detectedDomain ? { lastResourceDomain: detectedDomain } : {}),
        }),
      }),
      200,
    );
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
