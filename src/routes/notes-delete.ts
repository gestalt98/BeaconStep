// Signed single-use capability-token route for POST /api/notes/delete (S1-ARCH-04, Ruling 8).
// Never accepts or echoes raw anonId in URL params, request bodies, or responses.

import { createHmac } from "node:crypto";
import type { DeleteCapabilityPayload, MilestoneStore } from "../ports/index.js";
import { timingSafeEqualStr } from "../security/webhook-auth.js";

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
  readonly nowSec?: () => number;
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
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
    if (typeof rec.token !== "string" || rec.token.trim().length === 0) {
      return jsonResponse(400, { error: "missing_token" });
    }

    const verified = verifyDeleteCapabilityToken(rec.token.trim(), deps.tokenSecret, getNowSec());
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
    if (typeof rec.token !== "string" || rec.token.trim().length === 0) {
      return jsonResponse(400, { error: "missing_token" });
    }

    const verified = verifyDeleteCapabilityToken(rec.token.trim(), deps.tokenSecret, getNowSec());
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
