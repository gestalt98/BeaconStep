// BeaconStep Unified Web Session Cookie, CSRF Guard, PIN Hashing & Progressive Lockout
// (S7-AUTH-01, ADR-003, Ruling S7-3). Zero runtime npm dependencies.
// Never echoes raw PINs, cookies, or anonId in errors or logs.

import { createHash, createHmac, randomBytes } from "node:crypto";
import type { CallerAuthCredentialRecord } from "../ports/index.js";
import { timingSafeEqualStr } from "./webhook-auth.js";

export const WEB_SESSION_COOKIE_NAME = "__Secure-bs_notes_session";
export const WEB_SESSION_TTL_SEC = 900; // 15 minutes
export const WEB_AUTH_CODE_TTL_SEC = 600; // 10 minutes
export const PIN_LOCKOUT_SOFT_THRESHOLD = 5;
export const PIN_LOCKOUT_HARD_THRESHOLD = 10;
export const PIN_LOCKOUT_DURATION_SEC = 900; // 15 minutes

const SIX_DIGIT_PIN_RE = /^\d{6}$/;
const PIN_HASH_PREFIX = "hmac_sha256_v1";
const MIN_SECRET_LEN = 16;

export interface WebSessionPayload {
  readonly v: 1;
  readonly anonId: string;
  readonly exp: number;
  readonly jti: string;
}

export type WebSessionVerifyResult =
  | { readonly ok: true; readonly payload: WebSessionPayload }
  | { readonly ok: false; readonly error: string };

export function isValidSixDigitPin(pin: string): boolean {
  return typeof pin === "string" && SIX_DIGIT_PIN_RE.test(pin.trim());
}

export function hashWebAuthCode(code: string): string {
  return createHash("sha256").update(code.trim(), "utf8").digest("hex");
}

export function generateWebAuthCode(): string {
  return randomBytes(16).toString("base64url");
}

function hmacHex(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("hex");
}

function hmacBase64Url(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("base64url");
}

export function hashPin(pin: string, pepper: string, saltHex?: string): string {
  const cleanPin = pin.trim();
  if (!SIX_DIGIT_PIN_RE.test(cleanPin)) {
    throw new Error("PIN must be exactly 6 numeric digits");
  }
  if (typeof pepper !== "string" || pepper.trim().length < MIN_SECRET_LEN) {
    throw new Error("PIN hash secret is required and must be at least 16 characters");
  }
  const salt = saltHex ?? randomBytes(16).toString("hex");
  const digest = hmacHex(pepper.trim(), `${PIN_HASH_PREFIX}:${salt}:${cleanPin}`);
  return `${PIN_HASH_PREFIX}$${salt}$${digest}`;
}

export function verifyPinHash(pin: string, storedHash: string, pepper: string): boolean {
  const cleanPin = typeof pin === "string" ? pin.trim() : "";
  if (!SIX_DIGIT_PIN_RE.test(cleanPin)) {
    return false;
  }
  if (typeof pepper !== "string" || pepper.trim().length < MIN_SECRET_LEN) {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== PIN_HASH_PREFIX || !parts[1] || !parts[2]) {
    return false;
  }
  const expected = hmacHex(pepper.trim(), `${PIN_HASH_PREFIX}:${parts[1]}:${cleanPin}`);
  return timingSafeEqualStr(expected, parts[2]);
}

export type LockoutCheckResult =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly status: 429;
      readonly retryAfterSec: number;
      readonly reason: "locked" | "admin_review_required";
    };

export function evaluateLockoutPreCheck(
  cred: Pick<
    CallerAuthCredentialRecord,
    "failedAttempts" | "lockedUntil" | "adminReviewRequired"
  > | null,
  nowSec: number = Math.floor(Date.now() / 1000),
): LockoutCheckResult {
  if (!cred) {
    return { allowed: true };
  }
  if (cred.adminReviewRequired || cred.failedAttempts >= PIN_LOCKOUT_HARD_THRESHOLD) {
    return {
      allowed: false,
      status: 429,
      retryAfterSec: PIN_LOCKOUT_DURATION_SEC,
      reason: "admin_review_required",
    };
  }
  if (cred.lockedUntil !== null && cred.lockedUntil > nowSec) {
    return {
      allowed: false,
      status: 429,
      retryAfterSec: Math.max(1, cred.lockedUntil - nowSec),
      reason: "locked",
    };
  }
  return { allowed: true };
}

export function computeNextFailureState(
  currentFailedAttempts: number,
  nowSec: number = Math.floor(Date.now() / 1000),
): {
  readonly failedAttempts: number;
  readonly lockedUntil: number | null;
  readonly adminReviewRequired: boolean;
} {
  const nextCount = Math.max(0, Math.floor(currentFailedAttempts)) + 1;
  if (nextCount >= PIN_LOCKOUT_HARD_THRESHOLD) {
    return {
      failedAttempts: nextCount,
      lockedUntil: nowSec + PIN_LOCKOUT_DURATION_SEC,
      adminReviewRequired: true,
    };
  }
  if (nextCount >= PIN_LOCKOUT_SOFT_THRESHOLD) {
    return {
      failedAttempts: nextCount,
      lockedUntil: nowSec + PIN_LOCKOUT_DURATION_SEC,
      adminReviewRequired: false,
    };
  }
  return {
    failedAttempts: nextCount,
    lockedUntil: null,
    adminReviewRequired: false,
  };
}

export function signWebSessionCookieValue(
  payload: { readonly anonId: string; readonly exp?: number; readonly jti?: string },
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
  if (typeof secret !== "string" || secret.trim().length < MIN_SECRET_LEN) {
    throw new Error("WEB_SESSION_HMAC_KEY is required and must be at least 16 characters");
  }
  if (!payload.anonId) {
    throw new Error("Web session requires anonId");
  }
  const fullPayload: WebSessionPayload = {
    v: 1,
    anonId: payload.anonId,
    exp: payload.exp ?? nowSec + WEB_SESSION_TTL_SEC,
    jti: payload.jti ?? `ws_${randomBytes(10).toString("hex")}`,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = hmacBase64Url(secret.trim(), `beaconstep:web_session:v1:${encoded}`);
  return `${encoded}.${sig}`;
}

export function verifyWebSessionCookieValue(
  rawCookieValue: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): WebSessionVerifyResult {
  if (typeof secret !== "string" || secret.trim().length < MIN_SECRET_LEN) {
    return { ok: false, error: "session_unconfigured" };
  }
  if (typeof rawCookieValue !== "string" || rawCookieValue.length === 0) {
    return { ok: false, error: "missing_session" };
  }
  const parts = rawCookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: "malformed_session" };
  }
  const [encoded, providedSig] = parts;
  const expectedSig = hmacBase64Url(secret.trim(), `beaconstep:web_session:v1:${encoded}`);
  if (!timingSafeEqualStr(expectedSig, providedSig)) {
    return { ok: false, error: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "malformed_session" };
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "malformed_session" };
  }
  const rec = parsed as Record<string, unknown>;
  if (
    rec.v !== 1 ||
    typeof rec.anonId !== "string" ||
    rec.anonId.length === 0 ||
    typeof rec.jti !== "string" ||
    rec.jti.length === 0 ||
    typeof rec.exp !== "number" ||
    !Number.isFinite(rec.exp)
  ) {
    return { ok: false, error: "malformed_session" };
  }
  if (rec.exp <= nowSec) {
    return { ok: false, error: "session_expired" };
  }
  return {
    ok: true,
    payload: {
      v: 1,
      anonId: rec.anonId,
      exp: rec.exp,
      jti: rec.jti,
    },
  };
}

export function buildWebSessionSetCookieHeader(
  cookieValue: string,
  maxAgeSec: number = WEB_SESSION_TTL_SEC,
): string {
  const boundedMaxAge = Math.min(Math.max(1, Math.floor(maxAgeSec)), WEB_SESSION_TTL_SEC);
  return `${WEB_SESSION_COOKIE_NAME}=${cookieValue}; HttpOnly; Secure; SameSite=Strict; Path=/api/notes; Max-Age=${boundedMaxAge}`;
}

export function buildWebSessionClearCookieHeader(): string {
  return `${WEB_SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/api/notes; Max-Age=0`;
}

export function extractWebSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) {
    return null;
  }
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const name = pair.slice(0, idx).trim();
    if (name === WEB_SESSION_COOKIE_NAME) {
      const value = pair.slice(idx + 1).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
}

export function validateNotesCsrfHeaders(
  req: Request,
  publicOrigin: string,
): { readonly ok: true } | { readonly ok: false; readonly error: string } {
  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(publicOrigin).origin;
  } catch {
    return { ok: false, error: "invalid_public_origin" };
  }

  const originHeader = req.headers.get("Origin")?.trim() ?? "";
  if (!originHeader || originHeader !== expectedOrigin) {
    return { ok: false, error: "csrf_origin_mismatch" };
  }

  const secFetchSite = req.headers.get("Sec-Fetch-Site")?.trim().toLowerCase() ?? "";
  if (secFetchSite !== "same-origin") {
    return { ok: false, error: "csrf_fetch_site_mismatch" };
  }

  return { ok: true };
}
