// Stateless HMAC-SHA256 Turn State Token (S3-VOICE-01, Ruling S3-7)
// Carries strictly non-PII call-state flags across /webhooks/turn hops (max 30-min exp).
// Never place phone numbers, transcripts, caller names, or LLM text inside this token.

import { createHmac } from "node:crypto";
import { COUNTY_RESOURCE_DOMAINS, type CountyResourceDomain } from "../core/county-resources.js";
import type { CallLocale } from "../ports/index.js";
import { timingSafeEqualStr } from "./webhook-auth.js";

const VALID_DOMAINS: ReadonlySet<string> = new Set(COUNTY_RESOURCE_DOMAINS);

export const MAX_TURN_STATE_TTL_SEC = 1800;

export type ReplyTemplateKey =
  | "scriptA"
  | "scriptB"
  | "scriptC"
  | "scriptD"
  | "scriptE"
  | "intakeDirectory"
  | "deleteDataGuidance"
  | "safeFallback"
  | "continuePrompt";

const VALID_REPLY_KEYS: ReadonlySet<string> = new Set<ReplyTemplateKey>([
  "scriptA",
  "scriptB",
  "scriptC",
  "scriptD",
  "scriptE",
  "intakeDirectory",
  "deleteDataGuidance",
  "safeFallback",
  "continuePrompt",
]);

export interface TurnStatePayload {
  readonly v: 1 | 2;
  readonly callSid: string;
  readonly locale: CallLocale;
  readonly consented: boolean;
  readonly retryCount: number;
  readonly lastAction: string;
  readonly lastReplyKey: ReplyTemplateKey;
  readonly ivrOnlyOverride?: boolean;
  readonly pinMode?: boolean;
  readonly lastResourceDomain?: CountyResourceDomain;
  readonly exp: number;
}

export type TurnStateVerifyResult =
  | { readonly ok: true; readonly payload: TurnStatePayload }
  | { readonly ok: false; readonly error: string };

function hmacBase64Url(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("base64url");
}

export function signTurnStateToken(
  payload: TurnStatePayload,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
  if (!secret || secret.trim().length < 8) {
    throw new Error("TURN_STATE_HMAC_KEY is required");
  }
  if (
    (payload.v !== 1 && payload.v !== 2) ||
    !payload.callSid ||
    (payload.locale !== "en-US" && payload.locale !== "es-US") ||
    typeof payload.consented !== "boolean" ||
    !Number.isInteger(payload.retryCount) ||
    payload.retryCount < 0 ||
    !VALID_REPLY_KEYS.has(payload.lastReplyKey) ||
    !Number.isFinite(payload.exp)
  ) {
    throw new Error("Invalid turn state payload");
  }
  const boundedExp = Math.min(Math.floor(payload.exp), nowSec + MAX_TURN_STATE_TTL_SEC);
  const canonical: TurnStatePayload =
    payload.v === 2
      ? {
          v: 2,
          callSid: payload.callSid.slice(0, 64),
          locale: payload.locale,
          consented: payload.consented,
          retryCount: payload.retryCount,
          lastAction: payload.lastAction.slice(0, 32),
          lastReplyKey: payload.lastReplyKey,
          ivrOnlyOverride: payload.ivrOnlyOverride === true,
          pinMode: payload.pinMode === true,
          ...(payload.lastResourceDomain && VALID_DOMAINS.has(payload.lastResourceDomain)
            ? { lastResourceDomain: payload.lastResourceDomain }
            : {}),
          exp: boundedExp,
        }
      : {
          v: 1,
          callSid: payload.callSid.slice(0, 64),
          locale: payload.locale,
          consented: payload.consented,
          retryCount: payload.retryCount,
          lastAction: payload.lastAction.slice(0, 32),
          lastReplyKey: payload.lastReplyKey,
          exp: boundedExp,
        };
  const encoded = Buffer.from(JSON.stringify(canonical), "utf8").toString("base64url");
  const sig = hmacBase64Url(secret.trim(), encoded);
  return `${encoded}.${sig}`;
}

export function verifyTurnStateToken(
  token: string | null | undefined,
  secret: string | null | undefined,
  expectedCallSid?: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): TurnStateVerifyResult {
  if (!token || !secret || secret.trim().length < 8) {
    return { ok: false, error: "missing_token_or_key" };
  }
  const parts = token.trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: "malformed_token" };
  }
  const [encoded, providedSig] = parts;
  const expectedSig = hmacBase64Url(secret.trim(), encoded);
  if (!timingSafeEqualStr(expectedSig, providedSig)) {
    return { ok: false, error: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "malformed_payload" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "malformed_payload" };
  }
  const rec = parsed as Record<string, unknown>;
  if (
    (rec.v !== 1 && rec.v !== 2) ||
    typeof rec.callSid !== "string" ||
    rec.callSid.length === 0 ||
    (rec.locale !== "en-US" && rec.locale !== "es-US") ||
    typeof rec.consented !== "boolean" ||
    typeof rec.retryCount !== "number" ||
    !Number.isInteger(rec.retryCount) ||
    rec.retryCount < 0 ||
    typeof rec.lastAction !== "string" ||
    typeof rec.lastReplyKey !== "string" ||
    !VALID_REPLY_KEYS.has(rec.lastReplyKey) ||
    typeof rec.exp !== "number" ||
    !Number.isFinite(rec.exp)
  ) {
    return { ok: false, error: "invalid_fields" };
  }

  if (rec.exp <= nowSec) {
    return { ok: false, error: "token_expired" };
  }
  if (expectedCallSid && rec.callSid !== expectedCallSid) {
    return { ok: false, error: "call_sid_mismatch" };
  }

  return {
    ok: true,
    payload: {
      v: rec.v,
      callSid: rec.callSid,
      locale: rec.locale,
      consented: rec.consented,
      retryCount: rec.retryCount,
      lastAction: rec.lastAction,
      lastReplyKey: rec.lastReplyKey as ReplyTemplateKey,
      ivrOnlyOverride: rec.v === 2 ? rec.ivrOnlyOverride === true : false,
      pinMode: rec.v === 2 ? rec.pinMode === true : false,
      ...(rec.v === 2 &&
      typeof rec.lastResourceDomain === "string" &&
      VALID_DOMAINS.has(rec.lastResourceDomain)
        ? { lastResourceDomain: rec.lastResourceDomain as CountyResourceDomain }
        : {}),
      exp: rec.exp,
    },
  };
}
