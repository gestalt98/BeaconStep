// BeaconStep Encrypted Invite PIN Registry (S4-VOICE-04, Ruling S4-1)
// AES-256-GCM + HKDF-SHA256 key separation (separate AES & HMAC subkeys from INVITE_PINS_KEY),
// 96-bit CSPRNG IV + AAD "beaconstep:invite-pins:v1", isolate-cached decrypt, constant-time verify.
// Zero raw PINs ever stored in plaintext or logged.

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { timingSafeEqualStr } from "./webhook-auth.js";

const PIN_FORMAT_RE = /^\d{4,32}$/;
const MAX_ENCRYPTED_SECRET_BYTES = 4800;
const GCM_AAD = Buffer.from("beaconstep:invite-pins:v1", "utf8");
const HKDF_SALT = Buffer.from("beaconstep:invite-pins:salt:v1", "utf8");
const HKDF_INFO_AES = Buffer.from("beaconstep:invite-pins:aes:v1", "utf8");
const HKDF_INFO_HMAC = Buffer.from("beaconstep:invite-pins:hmac:v1", "utf8");

export interface CompactPinEntry {
  /** Base64url HMAC-SHA256 digest of the numeric PIN (4-32 digits) using the HKDF-derived HMAC subkey */
  readonly h: string;
  /** Short non-PII tester label (e.g. "pilot-01") */
  readonly l: string;
  /** Optional ISO-8601 expiry timestamp */
  readonly e?: string;
  /** Optional revocation flag */
  readonly r?: boolean;
}

export interface CompactPinRegistry {
  readonly v: 1;
  readonly pins: readonly CompactPinEntry[];
}

export interface PinVerifyResult {
  readonly valid: boolean;
  readonly label?: string;
}

function deriveSubkeys(masterKey: string): { aesKey: Buffer; hmacKey: Buffer } {
  const trimmed = masterKey.trim();
  if (trimmed.length < 16) {
    throw new Error("INVITE_PINS_KEY must be at least 16 characters");
  }
  const ikm = Buffer.from(trimmed, "utf8");
  const aesKey = Buffer.from(hkdfSync("sha256", ikm, HKDF_SALT, HKDF_INFO_AES, 32));
  const hmacKey = Buffer.from(hkdfSync("sha256", ikm, HKDF_SALT, HKDF_INFO_HMAC, 32));
  return { aesKey, hmacKey };
}

export function hashInvitePin(rawPin: string, masterKey: string): string {
  const clean = rawPin.trim();
  if (!PIN_FORMAT_RE.test(clean)) {
    throw new Error("Invite PIN must be 4 to 32 numeric digits");
  }
  const { hmacKey } = deriveSubkeys(masterKey);
  return createHmac("sha256", hmacKey).update(clean, "utf8").digest("base64url");
}

export function encryptInvitePinRegistry(
  registry: CompactPinRegistry,
  masterKey: string,
): string {
  const { aesKey } = deriveSubkeys(masterKey);
  const iv = randomBytes(12);
  const plaintext = Buffer.from(JSON.stringify(registry), "utf8");
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  cipher.setAAD(GCM_AAD);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encoded = `${iv.toString("base64url")}.${ciphertext.toString("base64url")}.${authTag.toString("base64url")}`;
  if (Buffer.byteLength(encoded, "utf8") > MAX_ENCRYPTED_SECRET_BYTES) {
    throw new Error(
      `Encrypted INVITE_PINS_ENC exceeds ${MAX_ENCRYPTED_SECRET_BYTES} UTF-8 bytes`,
    );
  }
  return encoded;
}

interface CachedRegistry {
  readonly cacheKey: string;
  readonly registry: CompactPinRegistry;
  readonly hmacKey: Buffer;
}

let isolateCache: CachedRegistry | null = null;

export function clearInvitePinCache(): void {
  isolateCache = null;
}

function decryptWithCache(encSecret: string, masterKey: string): CachedRegistry | null {
  const enc = encSecret.trim();
  const key = masterKey.trim();
  if (!enc || key.length < 16 || Buffer.byteLength(enc, "utf8") > MAX_ENCRYPTED_SECRET_BYTES) {
    return null;
  }
  const cacheKey = createHash("sha256").update(`${enc}|${key}`, "utf8").digest("hex");
  if (isolateCache && isolateCache.cacheKey === cacheKey) {
    return isolateCache;
  }

  const parts = enc.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }
  try {
    const { aesKey, hmacKey } = deriveSubkeys(key);
    const iv = Buffer.from(parts[0], "base64url");
    const ciphertext = Buffer.from(parts[1], "base64url");
    const authTag = Buffer.from(parts[2], "base64url");
    if (iv.length !== 12 || authTag.length !== 16) {
      return null;
    }
    const decipher = createDecipheriv("aes-256-gcm", aesKey, iv);
    decipher.setAAD(GCM_AAD);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      "utf8",
    );
    const parsed = JSON.parse(plaintext) as CompactPinRegistry;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.pins)) {
      return null;
    }
    isolateCache = { cacheKey, registry: parsed, hmacKey };
    return isolateCache;
  } catch {
    return null;
  }
}

export function verifyInvitePin(
  rawPin: string,
  encSecret: string | undefined,
  masterKey: string | undefined,
  nowMs: number = Date.now(),
): PinVerifyResult {
  const clean = rawPin.trim().replace(/#$/, "");
  if (!PIN_FORMAT_RE.test(clean) || !encSecret || !masterKey) {
    return { valid: false };
  }
  const cached = decryptWithCache(encSecret, masterKey);
  if (!cached) {
    return { valid: false };
  }
  const candidateHash = createHmac("sha256", cached.hmacKey).update(clean, "utf8").digest("base64url");
  let matchedLabel: string | undefined;
  let matched = false;
  for (const entry of cached.registry.pins) {
    if (!entry || typeof entry.h !== "string") continue;
    const hashMatches = timingSafeEqualStr(entry.h, candidateHash);
    const notRevoked = entry.r !== true;
    const notExpired = !entry.e || (Number.isFinite(Date.parse(entry.e)) && Date.parse(entry.e) > nowMs);
    if (hashMatches && notRevoked && notExpired) {
      matched = true;
      matchedLabel = typeof entry.l === "string" ? entry.l : "pilot";
    }
  }
  return matched ? { valid: true, label: matchedLabel } : { valid: false };
}
