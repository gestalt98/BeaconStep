// BeaconStep Unified /api/notes/auth & /api/notes/logout Routes (S7-AUTH-02, ADR-003, Ruling S7-3)
// Enforces strict Origin + Sec-Fetch-Site: same-origin CSRF, pre-hash progressive 5/10 lockout,
// 15-minute __Secure-bs_notes_session HttpOnly/Secure/SameSite=Strict cookie, and zero PII logging.

import type { MilestoneStore } from "../ports/index.js";
import { deriveAnonId } from "../security/caller-identity.js";
import { verifyInvitePin } from "../security/invite-pins.js";
import {
  WEB_SESSION_TTL_SEC,
  buildWebSessionClearCookieHeader,
  buildWebSessionSetCookieHeader,
  evaluateLockoutPreCheck,
  hashWebAuthCode,
  isValidSixDigitPin,
  signWebSessionCookieValue,
  validateNotesCsrfHeaders,
  verifyPinHash,
} from "../security/web-session.js";
import { hashShortNoteCode } from "./notes-delete.js";

const SHORT_CODE_RE = /^[A-Za-z0-9_-]{16,48}$/;

export interface NotesAuthHandlerDeps {
  readonly store: MilestoneStore;
  readonly publicOrigin: string;
  readonly webSessionSecret: string;
  readonly anonIdHmacKey?: string;
  readonly invitePinsEnc?: string;
  readonly invitePinsKey?: string;
  readonly nowSec?: () => number;
}

function noStoreJson(
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
      ...extraHeaders,
    },
  });
}

export function createNotesAuthHandler(deps: NotesAuthHandlerDeps) {
  const getNowSec = deps.nowSec ?? (() => Math.floor(Date.now() / 1000));

  return async (req: Request): Promise<Response> => {
    if (req.method.toUpperCase() !== "POST") {
      return noStoreJson(405, { error: "method_not_allowed" });
    }

    const csrf = validateNotesCsrfHeaders(req, deps.publicOrigin);
    if (!csrf.ok) {
      return noStoreJson(403, { error: csrf.error });
    }

    const url = new URL(req.url);
    if (url.searchParams.has("anonId") || url.searchParams.has("anon_id")) {
      return noStoreJson(400, { error: "raw_anon_id_forbidden" });
    }

    let parsed: unknown;
    try {
      parsed = await req.json();
    } catch {
      return noStoreJson(400, { error: "invalid_json" });
    }
    if (!parsed || typeof parsed !== "object") {
      return noStoreJson(400, { error: "invalid_body" });
    }
    const body = parsed as Record<string, unknown>;
    if ("anonId" in body || "anon_id" in body) {
      return noStoreJson(400, { error: "raw_anon_id_forbidden" });
    }

    const nowSec = getNowSec();
    const rawCode = typeof body.code === "string" ? body.code.trim() : "";

    // Path A: Single-use 10-minute SMS auth link exchange (#a= / #c=)
    if (rawCode.length > 0) {
      if (!SHORT_CODE_RE.test(rawCode)) {
        return noStoreJson(401, { error: "invalid_credentials" });
      }
      let resolvedAnonId: string | null = null;
      if (deps.store.consumeWebAuthCode) {
        const consumed = await deps.store.consumeWebAuthCode(hashWebAuthCode(rawCode));
        if (consumed.consumed && consumed.anonId) {
          resolvedAnonId = consumed.anonId;
        }
      }
      if (!resolvedAnonId && deps.store.consumeNoteCode) {
        const consumedLegacy = await deps.store.consumeNoteCode(hashShortNoteCode(rawCode));
        if (consumedLegacy.consumed && consumedLegacy.anonId) {
          resolvedAnonId = consumedLegacy.anonId;
        }
      }
      if (!resolvedAnonId) {
        return noStoreJson(410, { error: "code_already_used_or_expired" });
      }

      const cookieVal = signWebSessionCookieValue(
        { anonId: resolvedAnonId },
        deps.webSessionSecret,
        nowSec,
      );
      const milestones = deps.store.listMilestoneSummaries
        ? await deps.store.listMilestoneSummaries(resolvedAnonId)
        : [];
      return noStoreJson(
        200,
        { authenticated: true, milestones },
        { "Set-Cookie": buildWebSessionSetCookieHeader(cookieVal, WEB_SESSION_TTL_SEC) },
      );
    }

    // Path B: Direct Single-PIN login ({ phone, pin })
    const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
    const rawPin = typeof body.pin === "string" ? body.pin.trim() : "";
    if (!rawPhone || !isValidSixDigitPin(rawPin)) {
      return noStoreJson(401, { error: "invalid_credentials" });
    }
    if (!deps.anonIdHmacKey) {
      return noStoreJson(503, { error: "service_unconfigured" });
    }

    let anonId: string;
    try {
      anonId = deriveAnonId(rawPhone, deps.anonIdHmacKey);
    } catch {
      return noStoreJson(401, { error: "invalid_credentials" });
    }

    // Pre-hash progressive lockout check (5 fails = 15m lock, 10 fails = admin review)
    const cred = deps.store.getCallerAuthCredential
      ? await deps.store.getCallerAuthCredential(anonId)
      : null;
    const preCheck = evaluateLockoutPreCheck(cred, nowSec);
    if (!preCheck.allowed) {
      return noStoreJson(
        429,
        { error: "too_many_attempts", retryAfterSec: preCheck.retryAfterSec },
        { "Retry-After": String(preCheck.retryAfterSec) },
      );
    }

    let pinValid = false;
    // Stage 1 Closed Pilot Invite PIN registry
    if (deps.invitePinsEnc && deps.invitePinsKey) {
      const inviteCheck = verifyInvitePin(rawPin, deps.invitePinsEnc, deps.invitePinsKey, nowSec * 1000);
      if (inviteCheck.valid) {
        pinValid = true;
      }
    }
    // Stage 2 Personal PIN verifier stored in caller_auth_credentials
    if (!pinValid && cred && cred.pinHash !== "__lockout_only__") {
      if (verifyPinHash(rawPin, cred.pinHash, deps.webSessionSecret)) {
        pinValid = true;
      }
    }

    if (!pinValid) {
      const nextState = deps.store.recordCallerAuthFailure
        ? await deps.store.recordCallerAuthFailure(anonId)
        : null;
      if (nextState && (nextState.adminReviewRequired || nextState.lockedUntil !== null)) {
        const retryAfter = nextState.lockedUntil
          ? Math.max(1, nextState.lockedUntil - nowSec)
          : WEB_SESSION_TTL_SEC;
        return noStoreJson(
          429,
          { error: "too_many_attempts", retryAfterSec: retryAfter },
          { "Retry-After": String(retryAfter) },
        );
      }
      return noStoreJson(401, { error: "invalid_credentials" });
    }

    if (deps.store.resetCallerAuthFailures) {
      await deps.store.resetCallerAuthFailures(anonId);
    }

    const cookieVal = signWebSessionCookieValue({ anonId }, deps.webSessionSecret, nowSec);
    const milestones = deps.store.listMilestoneSummaries
      ? await deps.store.listMilestoneSummaries(anonId)
      : [];

    return noStoreJson(
      200,
      { authenticated: true, milestones },
      { "Set-Cookie": buildWebSessionSetCookieHeader(cookieVal, WEB_SESSION_TTL_SEC) },
    );
  };
}

export function createNotesLogoutHandler(publicOrigin: string) {
  return async (req: Request): Promise<Response> => {
    if (req.method.toUpperCase() !== "POST") {
      return noStoreJson(405, { error: "method_not_allowed" });
    }
    const csrf = validateNotesCsrfHeaders(req, publicOrigin);
    if (!csrf.ok) {
      return noStoreJson(403, { error: csrf.error });
    }
    return noStoreJson(
      200,
      { signedOut: true },
      { "Set-Cookie": buildWebSessionClearCookieHeader() },
    );
  };
}
