// Signed single-use capability-token route for POST /api/notes/delete (S1-ARCH-04, Ruling 8).
// Never accepts or echoes raw anonId in URL params, request bodies, or responses.

import { createHash, createHmac, randomBytes } from "node:crypto";
import type { DeleteCapabilityPayload, MilestoneStore } from "../ports/index.js";
import { timingSafeEqualStr } from "../security/webhook-auth.js";
import {
  buildWebSessionClearCookieHeader,
  extractWebSessionCookie,
  validateNotesCsrfHeaders,
  verifyWebSessionCookieValue,
} from "../security/web-session.js";

export const MAX_SHORT_NOTE_CODE_TTL_SEC = 7 * 24 * 60 * 60;
const SHORT_CODE_REGEX = /^[A-Za-z0-9_-]{16,32}$/;

export function generateShortNoteCode(): string {
  return randomBytes(12).toString("base64url");
}

export function hashShortNoteCode(code: string): string {
  return createHash("sha256").update(code.trim(), "utf8").digest("hex");
}

export async function mintShortNoteCode(
  store: MilestoneStore,
  anonId: string,
  ttlSec: number = MAX_SHORT_NOTE_CODE_TTL_SEC,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<{ readonly code: string; readonly expiresAtIso: string }> {
  if (!anonId || !store.createNoteCode) {
    throw new Error("Short note code minting requires anonId and note_codes store support");
  }
  const boundedTtl = Math.min(Math.max(60, Math.floor(ttlSec)), MAX_SHORT_NOTE_CODE_TTL_SEC);
  const code = generateShortNoteCode();
  const codeHash = hashShortNoteCode(code);
  const jti = `nc_${randomBytes(8).toString("hex")}`;
  const expiresAtIso = new Date((nowSec + boundedTtl) * 1000).toISOString();
  await store.createNoteCode(codeHash, anonId, jti, expiresAtIso);
  return { code, expiresAtIso };
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function hmacBase64Url(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("base64url");
}

export function signDeleteCapabilityToken(
  payload: DeleteCapabilityPayload,
  secret: string,
): string {
  if (!secret || !payload.anonId || !payload.jti || !Number.isFinite(payload.exp)) {
    throw new Error("Invalid capability token parameters");
  }
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = hmacBase64Url(secret, encodedPayload);
  return `${encodedPayload}.${sig}`;
}

export type TokenVerifyResult =
  | { readonly ok: true; readonly payload: DeleteCapabilityPayload }
  | { readonly ok: false; readonly status: 403 | 410; readonly error: string };

export function verifyDeleteCapabilityToken(
  token: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): TokenVerifyResult {
  if (!secret || typeof token !== "string") {
    return { ok: false, status: 403, error: "invalid_token" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, status: 403, error: "invalid_token" };
  }
  const [encodedPayload, providedSig] = parts;
  const expectedSig = hmacBase64Url(secret, encodedPayload);
  if (!timingSafeEqualStr(expectedSig, providedSig)) {
    return { ok: false, status: 403, error: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(encodedPayload));
  } catch {
    return { ok: false, status: 403, error: "malformed_token" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, status: 403, error: "malformed_token" };
  }
  const rec = parsed as Record<string, unknown>;
  if (
    typeof rec.anonId !== "string" ||
    rec.anonId.length === 0 ||
    typeof rec.jti !== "string" ||
    rec.jti.length === 0 ||
    typeof rec.exp !== "number" ||
    !Number.isFinite(rec.exp)
  ) {
    return { ok: false, status: 403, error: "malformed_token" };
  }

  if (rec.exp <= nowSec) {
    return { ok: false, status: 410, error: "token_expired" };
  }

  return {
    ok: true,
    payload: {
      anonId: rec.anonId,
      exp: rec.exp,
      jti: rec.jti,
    },
  };
}

export interface NotesDeleteHandlerDeps {
  readonly store: MilestoneStore;
  readonly tokenSecret: string;
  readonly webSessionSecret?: string;
  readonly publicOrigin?: string;
  readonly nowSec?: () => number;
}

function jsonResponse(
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

export function createNotesDeleteHandler(deps: NotesDeleteHandlerDeps) {
  const getNowSec = deps.nowSec ?? (() => Math.floor(Date.now() / 1000));

  return async (req: Request): Promise<Response> => {
    if (req.method.toUpperCase() !== "POST") {
      return jsonResponse(405, { error: "method_not_allowed" });
    }

    const url = new URL(req.url);
    if (url.searchParams.has("anonId") || url.searchParams.has("anon_id")) {
      return jsonResponse(400, { error: "raw_anon_id_forbidden" });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, { error: "invalid_json" });
    }

    if (!body || typeof body !== "object") {
      return jsonResponse(400, { error: "invalid_body" });
    }
    const rec = body as Record<string, unknown>;
    if ("anonId" in rec || "anon_id" in rec) {
      return jsonResponse(400, { error: "raw_anon_id_forbidden" });
    }
    const rawCode = typeof rec.code === "string" ? rec.code.trim() : "";
    const rawToken = typeof rec.token === "string" ? rec.token.trim() : "";

    const sessionCookie = extractWebSessionCookie(req.headers.get("Cookie"));
    if (rawCode.length === 0 && rawToken.length === 0 && sessionCookie && deps.webSessionSecret) {
      if (deps.publicOrigin) {
        const csrf = validateNotesCsrfHeaders(req, deps.publicOrigin);
        if (!csrf.ok) {
          return jsonResponse(403, { error: csrf.error });
        }
      }
      const verifiedSession = verifyWebSessionCookieValue(
        sessionCookie,
        deps.webSessionSecret,
        getNowSec(),
      );
      if (!verifiedSession.ok) {
        return jsonResponse(401, { error: verifiedSession.error });
      }
      await deps.store.deleteCallerData(verifiedSession.payload.anonId);
      return jsonResponse(
        200,
        { deleted: true },
        { "Set-Cookie": buildWebSessionClearCookieHeader() },
      );
    }

    if (rawCode.length === 0 && rawToken.length === 0) {
      return jsonResponse(400, { error: "missing_token" });
    }

    if (rawCode.length > 0) {
      if (!SHORT_CODE_REGEX.test(rawCode)) {
        return jsonResponse(403, { error: "invalid_code" });
      }
      if (!deps.store.resolveNoteCode || !deps.store.consumeNoteCode) {
        return jsonResponse(500, { error: "code_store_unavailable" });
      }
      const codeHash = hashShortNoteCode(rawCode);
      const record = await deps.store.resolveNoteCode(codeHash);
      if (!record) {
        return jsonResponse(403, { error: "invalid_code" });
      }
      const nowIso = new Date(getNowSec() * 1000).toISOString();
      if (record.consumedAtIso !== null || record.expiresAtIso <= nowIso) {
        return jsonResponse(410, { error: "code_already_used_or_expired" });
      }
      const consumed = await deps.store.consumeNoteCode(codeHash);
      if (!consumed.consumed || !consumed.anonId) {
        return jsonResponse(410, { error: "code_already_used_or_expired" });
      }
      await deps.store.deleteCallerData(consumed.anonId);
      return jsonResponse(200, { deleted: true });
    }

    const verified = verifyDeleteCapabilityToken(rawToken, deps.tokenSecret, getNowSec());
    if (!verified.ok) {
      return jsonResponse(verified.status, { error: verified.error });
    }

    if (!deps.store.consumeDeleteToken) {
      return jsonResponse(500, { error: "token_store_unavailable" });
    }

    const expiresAtIso = new Date(verified.payload.exp * 1000).toISOString();
    const consumed = await deps.store.consumeDeleteToken(verified.payload.jti, expiresAtIso);
    if (!consumed) {
      return jsonResponse(410, { error: "token_already_used" });
    }

    await deps.store.deleteCallerData(verified.payload.anonId);
    return jsonResponse(200, { deleted: true });
  };
}

export function createNotesSummaryHandler(deps: NotesDeleteHandlerDeps) {
  const getNowSec = deps.nowSec ?? (() => Math.floor(Date.now() / 1000));

  return async (req: Request): Promise<Response> => {
    if (req.method.toUpperCase() !== "POST") {
      return jsonResponse(405, { error: "method_not_allowed" });
    }

    const url = new URL(req.url);
    if (url.searchParams.has("anonId") || url.searchParams.has("anon_id")) {
      return jsonResponse(400, { error: "raw_anon_id_forbidden" });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, { error: "invalid_json" });
    }

    if (!body || typeof body !== "object") {
      return jsonResponse(400, { error: "invalid_body" });
    }
    const rec = body as Record<string, unknown>;
    if ("anonId" in rec || "anon_id" in rec) {
      return jsonResponse(400, { error: "raw_anon_id_forbidden" });
    }
    const rawCode = typeof rec.code === "string" ? rec.code.trim() : "";
    const rawToken = typeof rec.token === "string" ? rec.token.trim() : "";

    const sessionCookie = extractWebSessionCookie(req.headers.get("Cookie"));
    if (rawCode.length === 0 && rawToken.length === 0 && sessionCookie && deps.webSessionSecret) {
      if (deps.publicOrigin) {
        const csrf = validateNotesCsrfHeaders(req, deps.publicOrigin);
        if (!csrf.ok) {
          return jsonResponse(403, { error: csrf.error });
        }
      }
      const verifiedSession = verifyWebSessionCookieValue(
        sessionCookie,
        deps.webSessionSecret,
        getNowSec(),
      );
      if (!verifiedSession.ok) {
        return jsonResponse(401, { error: verifiedSession.error });
      }
      if (!deps.store.listMilestoneSummaries) {
        return jsonResponse(500, { error: "summary_store_unavailable" });
      }
      const milestones = await deps.store.listMilestoneSummaries(verifiedSession.payload.anonId);
      return jsonResponse(200, { status: "ok", milestones });
    }

    if (rawCode.length === 0 && rawToken.length === 0) {
      return jsonResponse(400, { error: "missing_token" });
    }

    if (rawCode.length > 0) {
      if (!SHORT_CODE_REGEX.test(rawCode)) {
        return jsonResponse(403, { error: "invalid_code" });
      }
      if (!deps.store.resolveNoteCode || !deps.store.listMilestoneSummaries) {
        return jsonResponse(500, { error: "summary_store_unavailable" });
      }
      const record = await deps.store.resolveNoteCode(hashShortNoteCode(rawCode));
      if (!record) {
        return jsonResponse(403, { error: "invalid_code" });
      }
      const nowIso = new Date(getNowSec() * 1000).toISOString();
      if (record.consumedAtIso !== null || record.expiresAtIso <= nowIso) {
        return jsonResponse(410, { error: "code_already_used_or_expired" });
      }
      const milestones = await deps.store.listMilestoneSummaries(record.anonId);
      return jsonResponse(200, { status: "ok", milestones });
    }

    const verified = verifyDeleteCapabilityToken(rawToken, deps.tokenSecret, getNowSec());
    if (!verified.ok) {
      return jsonResponse(verified.status, { error: verified.error });
    }

    if (!deps.store.listMilestoneSummaries || !deps.store.isDeleteTokenConsumed) {
      return jsonResponse(500, { error: "summary_store_unavailable" });
    }

    const alreadyConsumed = await deps.store.isDeleteTokenConsumed(verified.payload.jti);
    if (alreadyConsumed) {
      return jsonResponse(410, { error: "token_already_used" });
    }

    const milestones = await deps.store.listMilestoneSummaries(verified.payload.anonId);
    return jsonResponse(200, { status: "ok", milestones });
  };
}
