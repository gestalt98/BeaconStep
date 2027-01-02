// BeaconStep County Resource Domain Types, Zero-Dep Runtime Guards & Context Formatter
// (S5-DATA-01, ADR-002, Rulings S5-1 & S5-2). Zero runtime npm dependencies.

import type { CallLocale } from "../ports/index.js";
import { isGsm7Safe, normalizeGsm7Sms } from "../voice/scripts.js";

export const COUNTY_RESOURCE_DOMAINS = [
  "housing",
  "food",
  "medical",
  "human_services",
  "mental_health_crisis",
  "legal_aid",
  "court",
] as const;

export type CountyResourceDomain = (typeof COUNTY_RESOURCE_DOMAINS)[number];

export const VERIFICATION_STATUSES = [
  "verified",
  "verify_before_live",
  "conflicting_sources",
] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export interface CountyResourceRecord {
  readonly id: string;
  readonly county_code: string;
  readonly domain: CountyResourceDomain;
  readonly name_en: string;
  readonly name_es: string;
  readonly phone: string;
  readonly address: string;
  readonly hours_en: string;
  readonly hours_es: string;
  readonly verification_status: VerificationStatus;
  readonly last_verified_date: string | null;
  readonly notes_en: string;
  readonly notes_es: string;
  readonly crisis_priority: 0 | 1;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

const DOMAIN_SET: ReadonlySet<string> = new Set(COUNTY_RESOURCE_DOMAINS);
const STATUS_SET: ReadonlySet<string> = new Set(VERIFICATION_STATUSES);
const VALID_PHONE_RE = /^(?:911|988|\+1[0-9]{10}|\([0-9]{3}\) [0-9]{3}-[0-9]{4}|[0-9]{3}-[0-9]{3}-[0-9]{4}|TBD_VERIFY)$/;
const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const ID_RE = /^[a-z0-9-]+$/;
const COUNTY_CODE_RE = /^[a-z0-9_]+$/;

export function isValidResourcePhone(phone: string, status: VerificationStatus): boolean {
  if (!VALID_PHONE_RE.test(phone)) {
    return false;
  }
  if (status === "verified" && phone === "TBD_VERIFY") {
    return false;
  }
  return true;
}

export function validateCountyResourceRecord(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== "object") {
    return { ok: false, errors: ["record must be an object"] };
  }
  const r = input as Record<string, unknown>;

  if (typeof r.id !== "string" || !ID_RE.test(r.id)) {
    errors.push("id must be lowercase kebab-case");
  }
  if (typeof r.county_code !== "string" || !COUNTY_CODE_RE.test(r.county_code)) {
    errors.push("county_code must be lowercase snake_case");
  }
  if (typeof r.domain !== "string" || !DOMAIN_SET.has(r.domain)) {
    errors.push("domain must be one of the 7 pilot domains");
  }
  if (typeof r.name_en !== "string" || r.name_en.trim().length < 2) {
    errors.push("name_en is required");
  }
  if (typeof r.name_es !== "string" || r.name_es.trim().length < 2) {
    errors.push("name_es is required");
  }
  if (typeof r.hours_en !== "string" || r.hours_en.trim().length < 2 || r.hours_en.length > 80) {
    errors.push("hours_en must be 2 to 80 chars");
  }
  if (typeof r.hours_es !== "string" || r.hours_es.trim().length < 2 || r.hours_es.length > 80) {
    errors.push("hours_es must be 2 to 80 chars");
  }
  const statusValid = typeof r.verification_status === "string" && STATUS_SET.has(r.verification_status);
  if (!statusValid) {
    errors.push("verification_status must be verified, verify_before_live, or conflicting_sources");
  }
  if (typeof r.phone !== "string") {
    errors.push("phone must be a string");
  } else if (statusValid && !isValidResourcePhone(r.phone, r.verification_status as VerificationStatus)) {
    errors.push("phone is malformed or TBD_VERIFY on a verified record");
  }
  if (r.last_verified_date !== null && r.last_verified_date !== undefined) {
    if (typeof r.last_verified_date !== "string" || !ISO_DATE_RE.test(r.last_verified_date)) {
      errors.push("last_verified_date must be YYYY-MM-DD or null");
    }
  }
  if (r.crisis_priority !== 0 && r.crisis_priority !== 1) {
    errors.push("crisis_priority must be 0 or 1");
  }

  return { ok: errors.length === 0, errors };
}

export const FALLBACK_CORE_RESOURCE_CONTEXT: Readonly<Record<CallLocale, string>> = {
  "en-US":
    "Verified local contacts (share only verified numbers):\n" +
    "- 988 Suicide and Crisis Lifeline: 988 (24/7)\n" +
    "- 911 Emergency Services: 911 (24/7)\n" +
    "- Legal Aid of Sonoma County (Main): (707) 542-1290\n" +
    "- Legal Aid of Sonoma County (Housing): (707) 843-4432\n" +
    "- Legal Aid of Sonoma County (Elder 60+): (707) 340-5610",
  "es-US":
    "Contactos locales verificados (comparta solo numeros verificados):\n" +
    "- Linea 988 de Prevencion del Suicidio y Crisis: 988 (24/7)\n" +
    "- Servicios de Emergencia 911: 911 (24/7)\n" +
    "- Legal Aid del Condado de Sonoma (Principal): (707) 542-1290\n" +
    "- Legal Aid del Condado de Sonoma (Vivienda): (707) 843-4432\n" +
    "- Legal Aid del Condado de Sonoma (Mayores 60+): (707) 340-5610",
};

export function formatVerifiedResourceContext(
  records: readonly CountyResourceRecord[],
  locale: CallLocale,
): string {
  const verified = records
    .filter(
      (r) =>
        r.verification_status === "verified" &&
        isValidResourcePhone(r.phone, "verified") &&
        validateCountyResourceRecord(r).ok,
    )
    .sort((a, b) => {
      if (b.crisis_priority !== a.crisis_priority) {
        return b.crisis_priority - a.crisis_priority;
      }
      if (a.domain !== b.domain) {
        return a.domain.localeCompare(b.domain);
      }
      return a.id.localeCompare(b.id);
    });

  if (verified.length === 0) {
    return FALLBACK_CORE_RESOURCE_CONTEXT[locale];
  }

  const header =
    locale === "es-US"
      ? "Contactos locales verificados (comparta solo numeros verificados):"
      : "Verified local contacts (share only verified numbers):";

  const lines = verified.map((r) => {
    const name = locale === "es-US" ? r.name_es : r.name_en;
    const hours = locale === "es-US" ? r.hours_es : r.hours_en;
    return `- ${name}: ${r.phone} (${hours})`;
  });

  return `${header}\n${lines.join("\n")}`;
}

// Shark S6-SMS-01 / S7-DATA-01 / S9-DATA-01 Guardrail: Pre-approved allowlist of verified Sonoma County & CA public intake numbers.
export const VERIFIED_RESOURCE_SMS_PHONE_ALLOWLIST: ReadonlySet<string> = new Set([
  "988",
  "911",
  "(707) 542-1290",
  "(707) 843-4432",
  "(707) 340-5610",
  "(707) 523-7903",
  "(707) 565-2715",
  "(707) 565-5900",
  "(707) 565-2149",
  "(866) 960-6264",
  "(707) 565-2791",
  "(707) 521-6534",
  "(707) 765-6530",
  "(707) 308-4684",
  "(707) 565-7500",
  "(800) 777-0133",
  "(877) 858-7463",
  "(800) 325-9604",
  "(707) 565-6900",
  "(707) 578-1830",
  "(707) 584-1579",
]);

export function detectResourceDomainFromText(text: string): CountyResourceDomain | null {
  const lower = text.toLowerCase();
  if (/\b(?:988|911|crisis|suicid|mental|emergenc|peligro)\b/i.test(lower)) {
    return "mental_health_crisis";
  }
  if (/\b(?:evict|housing|shelter|homeless|rent|landlord|desalojo|vivienda|refugio|calle)\b/i.test(lower)) {
    return "housing";
  }
  if (/\b(?:food|hungry|grocer|meal|pantry|comida|alimento|hambre|despensa)\b/i.test(lower)) {
    return "food";
  }
  if (/\b(?:medical|medi-cal|doctor|clinic|health|salud|medico|clinica)\b/i.test(lower)) {
    return "medical";
  }
  if (/\b(?:court|judge|hearing|arraign|citation|corte|juez|audiencia|citacion)\b/i.test(lower)) {
    return "court";
  }
  if (/\b(?:legal aid|lawyer|attorney|public defender|abogado|asistencia legal|defensor)\b/i.test(lower)) {
    return "legal_aid";
  }
  if (/\b(?:benefits|calfresh|snap|reentry|probation|case\s*worker|county|dmv|id\s*card|birth\s*certificate|lifeline|free\s*(?:cell\s*)?phone|beneficios|reingreso|libertad condicional|trabajador\s*social|condado|identificacion|celular|telefono\s*gratuito)\b/i.test(lower)) {
    return "human_services";
  }
  return null;
}

export function formatResourceReferralSms(
  record: CountyResourceRecord,
  locale: CallLocale,
): string | null {
  if (
    record.verification_status !== "verified" ||
    !record.last_verified_date ||
    !validateCountyResourceRecord(record).ok ||
    !VERIFIED_RESOURCE_SMS_PHONE_ALLOWLIST.has(record.phone)
  ) {
    return null;
  }

  const rawName = normalizeGsm7Sms((locale === "es-US" ? record.name_es : record.name_en).trim());
  const rawHours = normalizeGsm7Sms((locale === "es-US" ? record.hours_es : record.hours_en).trim());
  const footer =
    locale === "es-US"
      ? "Solo informacion general, no asesoria legal. Responda STOP para salir."
      : "General info only, not legal advice. Reply STOP to opt out.";

  const nameAndPhone = rawName.endsWith(record.phone)
    ? rawName
    : `${rawName} ${record.phone}`;

  const withHours = normalizeGsm7Sms(`BeaconStep: ${nameAndPhone}. ${rawHours}. ${footer}`);
  if (withHours.length <= 160 && isGsm7Safe(withHours)) {
    return withHours;
  }

  const withoutHours = normalizeGsm7Sms(`BeaconStep: ${nameAndPhone}. ${footer}`);
  if (withoutHours.length <= 160 && isGsm7Safe(withoutHours)) {
    return withoutHours;
  }

  const maxNameLen = 160 - `BeaconStep:  ${record.phone}. ${footer}`.length;
  if (maxNameLen < 4) {
    return null;
  }
  const clipped = normalizeGsm7Sms(
    `BeaconStep: ${rawName.slice(0, maxNameLen).trim()} ${record.phone}. ${footer}`,
  );
  if (clipped.length > 160 || !isGsm7Safe(clipped)) {
    return null;
  }
  return clipped;
}
