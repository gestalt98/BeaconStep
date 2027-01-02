#!/usr/bin/env node
// Offline Operator Helper for Encrypted Invite PINs (S4-VOICE-04, Ruling S4-1)
// Usage:
//   node scripts/manage-invite-pins.mjs generate-key
//   INVITE_PINS_KEY=... node scripts/manage-invite-pins.mjs encrypt --pins '[{"pin":"123456","label":"pilot-01","exp":"2027-03-01T00:00:00Z"}]'

import { Buffer } from "node:buffer";
import { createCipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import process from "node:process";

const GCM_AAD = Buffer.from("beaconstep:invite-pins:v1", "utf8");
const HKDF_SALT = Buffer.from("beaconstep:invite-pins:salt:v1", "utf8");
const HKDF_INFO_AES = Buffer.from("beaconstep:invite-pins:aes:v1", "utf8");
const HKDF_INFO_HMAC = Buffer.from("beaconstep:invite-pins:hmac:v1", "utf8");
const MAX_BYTES = 4800;

function deriveSubkeys(masterKey) {
  const trimmed = String(masterKey ?? "").trim();
  if (trimmed.length < 16) {
    throw new Error("INVITE_PINS_KEY must be at least 16 characters.");
  }
  const ikm = Buffer.from(trimmed, "utf8");
  return {
    aesKey: Buffer.from(hkdfSync("sha256", ikm, HKDF_SALT, HKDF_INFO_AES, 32)),
    hmacKey: Buffer.from(hkdfSync("sha256", ikm, HKDF_SALT, HKDF_INFO_HMAC, 32)),
  };
}

function encryptPins(entries, masterKey) {
  const { aesKey, hmacKey } = deriveSubkeys(masterKey);
  const compactPins = entries.map((item) => {
    const pin = String(item.pin ?? "").trim();
    if (!/^\d{4,32}$/.test(pin)) {
      throw new Error(`Invalid PIN format for label "${item.label ?? "unknown"}": must be 4-32 digits.`);
    }
    const h = createHmac("sha256", hmacKey).update(pin, "utf8").digest("base64url");
    const rec = { h, l: String(item.label ?? "pilot").slice(0, 24) };
    if (item.exp) rec.e = String(item.exp);
    if (item.revoked === true) rec.r = true;
    return rec;
  });

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  cipher.setAAD(GCM_AAD);
  const plaintext = Buffer.from(JSON.stringify({ v: 1, pins: compactPins }), "utf8");
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encoded = `${iv.toString("base64url")}.${ct.toString("base64url")}.${tag.toString("base64url")}`;
  const bytes = Buffer.byteLength(encoded, "utf8");
  if (bytes > MAX_BYTES) {
    throw new Error(`Encrypted payload exceeds ${MAX_BYTES} bytes (got ${bytes}).`);
  }
  return { encoded, bytes, count: compactPins.length };
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "generate-key") {
    process.stdout.write(`${randomBytes(32).toString("base64url")}\n`);
    return;
  }
  if (cmd === "encrypt") {
    const idx = rest.indexOf("--pins");
    const rawJson = idx >= 0 ? rest[idx + 1] : "";
    if (!rawJson) {
      process.stderr.write("ERROR: --pins JSON array required.\n");
      process.exit(1);
    }
    const entries = JSON.parse(rawJson);
    const out = encryptPins(entries, process.env.INVITE_PINS_KEY);
    process.stdout.write(`${JSON.stringify({ ok: true, bytes: out.bytes, count: out.count, enc: out.encoded })}\n`);
    return;
  }
  process.stderr.write("Usage: manage-invite-pins.mjs <generate-key|encrypt --pins '[...]'>\n");
  process.exit(1);
}

main();
