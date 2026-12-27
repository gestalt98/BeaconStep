// Strict E.164 normalization & keyed caller identity derivation (S3-PRIV-01)
// Strictly separates ANON_ID_HMAC_KEY from DELETE_TOKEN_HMAC_KEY and TURN_STATE_HMAC_KEY.
// Never echoes raw phone numbers in errors or logs.

import { createHmac } from "node:crypto";
import { timingSafeEqualStr } from "./webhook-auth.js";

const E164_STRICT_RE = /^\+[1-9]\d{7,14}$/;
const US_10_DIGIT_RE = /^[2-9]\d{9}$/;
const US_11_DIGIT_RE = /^1[2-9]\d{9}$/;
const ANON_ID_DOMAIN_PREFIX = "beaconstep:anon_id:v1:";

export function normalizeE164(rawPhone: string): string {
  if (typeof rawPhone !== "string") {
    throw new Error("Invalid phone number input");
  }
  const stripped = rawPhone.trim().replace(/[\s().-]+/g, "");
  if (E164_STRICT_RE.test(stripped)) {
    return stripped;
  }
  if (US_10_DIGIT_RE.test(stripped)) {
    return `+1${stripped}`;
  }
  if (US_11_DIGIT_RE.test(stripped)) {
    return `+${stripped}`;
  }
  throw new Error("Phone number must be valid E.164");
}

export function deriveAnonId(rawPhone: string, anonIdHmacKey: string): string {
  if (typeof anonIdHmacKey !== "string" || anonIdHmacKey.trim().length < 8) {
    throw new Error("ANON_ID_HMAC_KEY is required and must be at least 8 characters");
  }
  const normalized = normalizeE164(rawPhone);
  return createHmac("sha256", anonIdHmacKey.trim())
    .update(`${ANON_ID_DOMAIN_PREFIX}${normalized}`, "utf8")
    .digest("hex");
}

export interface HmacKeyBundle {
  readonly anonIdKey?: string;
  readonly deleteTokenKey?: string;
  readonly turnStateKey?: string;
  readonly invitePinsKey?: string;
  readonly webSessionKey?: string;
}

export function assertDistinctHmacKeys(keys: HmacKeyBundle): void {
  const entries: Array<[string, string]> = [];
  if (keys.anonIdKey && keys.anonIdKey.trim().length > 0) {
    entries.push(["ANON_ID_HMAC_KEY", keys.anonIdKey.trim()]);
  }
  if (keys.deleteTokenKey && keys.deleteTokenKey.trim().length > 0) {
    entries.push(["DELETE_TOKEN_HMAC_KEY", keys.deleteTokenKey.trim()]);
  }
  if (keys.turnStateKey && keys.turnStateKey.trim().length > 0) {
    entries.push(["TURN_STATE_HMAC_KEY", keys.turnStateKey.trim()]);
  }
  if (keys.invitePinsKey && keys.invitePinsKey.trim().length > 0) {
    entries.push(["INVITE_PINS_KEY", keys.invitePinsKey.trim()]);
  }
  if (keys.webSessionKey && keys.webSessionKey.trim().length > 0) {
    entries.push(["WEB_SESSION_HMAC_KEY", keys.webSessionKey.trim()]);
  }

  for (let i = 0; i < entries.length; i += 1) {
    const left = entries[i];
    if (!left) continue;
    for (let j = i + 1; j < entries.length; j += 1) {
      const right = entries[j];
      if (!right) continue;
      if (timingSafeEqualStr(left[1], right[1])) {
        throw new Error(
          `HMAC keys must be distinct (${left[0]} and ${right[0]} share the same value)`,
        );
      }
    }
  }
}
