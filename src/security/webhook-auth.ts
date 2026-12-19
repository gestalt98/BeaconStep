// Constant-time webhook signature verification and least-privilege RBAC scopes (S1-PRIV-03)

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const HEX_SHA256_RE = /^[0-9a-fA-F]{64}$/;

export type RoleScope =
  | "caller:session"
  | "caller:delete_token"
  | "ops:healthz"
  | "ops:quota_read";

export interface TwilioSignatureParams {
  readonly authToken: string;
  readonly signatureHeader: string | null;
  readonly url: string;
  readonly formParams: Record<string, string>;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  // Double-HMAC with an ephemeral random key compares fixed 32-byte digests
  // in constant time without leaking input length.
  const key = randomBytes(32);
  const digestA = createHmac("sha256", key).update(a, "utf8").digest();
  const digestB = createHmac("sha256", key).update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

export function verifyHmacSha256(
  secret: string,
  payload: string,
  signatureHex: string | null,
): boolean {
  if (!secret || !signatureHex) {
    return false;
  }
  const candidate = signatureHex.trim();
  if (!HEX_SHA256_RE.test(candidate)) {
    return false;
  }
  const expectedHex = createHmac("sha256", secret).update(payload, "utf8").digest("hex");
  return timingSafeEqualStr(expectedHex, candidate.toLowerCase());
}

export function verifyTwilioSignature(params: TwilioSignatureParams): boolean {
  const { authToken, signatureHeader, url, formParams } = params;
  if (!authToken || !signatureHeader || !url) {
    return false;
  }
  const candidate = signatureHeader.trim();
  if (!candidate) {
    return false;
  }
  const sortedKeys = Object.keys(formParams).sort();
  let signingPayload = url;
  for (const key of sortedKeys) {
    signingPayload += key + (formParams[key] ?? "");
  }
  const expectedBase64 = createHmac("sha1", authToken)
    .update(signingPayload, "utf8")
    .digest("base64");
  return timingSafeEqualStr(expectedBase64, candidate);
}

export function requireScope(
  grantedScopes: readonly RoleScope[],
  required: RoleScope,
): boolean {
  if (!Array.isArray(grantedScopes) || !required) {
    return false;
  }
  return grantedScopes.includes(required);
}
