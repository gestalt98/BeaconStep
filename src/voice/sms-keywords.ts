// BeaconStep Deterministic Zero-LLM Inbound SMS Keyword Router & FCC 7-Keyword Opt-Out
// (S7-SMS-02, #158, ADR-003, Ruling S7-4). Zero runtime npm dependencies.
// All replies stay <= 160 GSM-7 characters with zero em/en-dashes and zero LLM invocation.

import type { CallLocale } from "../ports/index.js";
import { inboundSmsAutoReply, normalizeGsm7Sms } from "./scripts.js";

export type SmsKeywordAction =
  | "opt_out"
  | "delete"
  | "crisis"
  | "steps"
  | "legal"
  | "help"
  | "lang_es"
  | "lang_en"
  | "fallback";

export interface SmsKeywordRouteResult {
  readonly action: SmsKeywordAction;
  readonly locale: CallLocale;
  readonly reply: string | null;
  readonly purgeAuthCodes: boolean;
  readonly eraseCallerData: boolean;
}

const FCC_OPT_OUT_KEYWORDS = new Set([
  "stop",
  "stopall",
  "quit",
  "end",
  "revoke",
  "opt out",
  "optout",
  "cancel",
  "unsubscribe",
  "alto",
  "baja",
  "parar",
]);

const DELETE_KEYWORDS = new Set(["delete", "borrar", "erase", "eliminar"]);
const CRISIS_KEYWORDS = new Set(["988", "911", "crisis", "emergencia", "emergency"]);
const STEPS_KEYWORDS = new Set(["steps", "pasos"]);
const LEGAL_KEYWORDS = new Set(["legal", "abogado", "lawyer", "legal aid"]);
const HELP_KEYWORDS = new Set(["help", "ayuda", "info"]);
const LANG_ES_KEYWORDS = new Set(["es", "espanol", "spanish"]);
const LANG_EN_KEYWORDS = new Set(["en", "english", "ingles"]);

export function normalizeSmsKeyword(rawBody: string): string {
  return rawBody
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isFccSmsOptOut(optOutType: string, rawBody: string): boolean {
  if (optOutType.trim().toUpperCase() === "STOP") {
    return true;
  }
  const norm = normalizeSmsKeyword(rawBody);
  return FCC_OPT_OUT_KEYWORDS.has(norm);
}

export function routeInboundSmsKeyword(params: {
  readonly optOutType: string;
  readonly rawBody: string;
  readonly detectedLocale: CallLocale;
  readonly pilotPhoneDisplay?: string;
}): SmsKeywordRouteResult {
  if (isFccSmsOptOut(params.optOutType, params.rawBody)) {
    return {
      action: "opt_out",
      locale: params.detectedLocale,
      reply: null,
      purgeAuthCodes: true,
      eraseCallerData: false,
    };
  }

  const norm = normalizeSmsKeyword(params.rawBody);

  if (DELETE_KEYWORDS.has(norm)) {
    const locale: CallLocale =
      norm === "borrar" || norm === "eliminar" ? "es-US" : params.detectedLocale;
    const reply =
      locale === "es-US"
        ? normalizeGsm7Sms(
            "BeaconStep: Sus notas y enlaces fueron borrados. Registros del operador son aparte. Solo info general, no asesoria legal. Responda STOP para salir.",
          )
        : normalizeGsm7Sms(
            "BeaconStep: Your saved notes and links were erased. Phone carrier logs are separate. General info only, not legal advice. Reply STOP to opt out.",
          );
    return {
      action: "delete",
      locale,
      reply,
      purgeAuthCodes: true,
      eraseCallerData: true,
    };
  }

  if (CRISIS_KEYWORDS.has(norm)) {
    const locale: CallLocale = norm === "emergencia" ? "es-US" : params.detectedLocale;
    const reply =
      locale === "es-US"
        ? normalizeGsm7Sms(
            "BeaconStep: Si hay peligro inmediato llame al 911. Crisis emocional: llame o envie texto al 988 (24/7). Ayuda: https://beaconstep.org/help . STOP.",
          )
        : normalizeGsm7Sms(
            "BeaconStep: For immediate danger call 911. For mental health crisis call or text 988 (24/7). Free local help: https://beaconstep.org/help . Reply STOP.",
          );
    return {
      action: "crisis",
      locale,
      reply,
      purgeAuthCodes: false,
      eraseCallerData: false,
    };
  }

  if (STEPS_KEYWORDS.has(norm)) {
    const locale: CallLocale = norm === "pasos" ? "es-US" : params.detectedLocale;
    const reply =
      locale === "es-US"
        ? normalizeGsm7Sms(
            "BeaconStep: Vea sus 3 pasos en https://beaconstep.org/steps . Solo informacion general, no asesoria legal. Responda STOP para salir.",
          )
        : normalizeGsm7Sms(
            "BeaconStep: Read your 3-step checklist anytime at https://beaconstep.org/steps . General info only, not legal advice. Reply STOP to opt out.",
          );
    return {
      action: "steps",
      locale,
      reply,
      purgeAuthCodes: false,
      eraseCallerData: false,
    };
  }

  if (LEGAL_KEYWORDS.has(norm)) {
    const locale: CallLocale = norm === "abogado" ? "es-US" : params.detectedLocale;
    const reply =
      locale === "es-US"
        ? normalizeGsm7Sms(
            "BeaconStep: Legal Aid de Sonoma (707) 542-1290 (Vivienda: 707-843-4432). Solo informacion general, no asesoria legal. Responda STOP para salir.",
          )
        : normalizeGsm7Sms(
            "BeaconStep: Legal Aid of Sonoma County (707) 542-1290 (Housing: 707-843-4432). General info only, not legal advice. Reply STOP to opt out.",
          );
    return {
      action: "legal",
      locale,
      reply,
      purgeAuthCodes: false,
      eraseCallerData: false,
    };
  }

  if (HELP_KEYWORDS.has(norm)) {
    const locale: CallLocale = norm === "ayuda" ? "es-US" : params.detectedLocale;
    const reply =
      locale === "es-US"
        ? normalizeGsm7Sms(
            "BeaconStep: Visite https://beaconstep.org/help o escriba a help@beaconstep.org . Envie PASOS, LEGAL, 988, BORRAR o STOP. Aplican tarifas.",
          )
        : normalizeGsm7Sms(
            "BeaconStep: Visit https://beaconstep.org/help or email help@beaconstep.org . Text STEPS, LEGAL, 988, DELETE, or STOP. Msg/data rates may apply.",
          );
    return {
      action: "help",
      locale,
      reply,
      purgeAuthCodes: false,
      eraseCallerData: false,
    };
  }

  if (LANG_ES_KEYWORDS.has(norm)) {
    return {
      action: "lang_es",
      locale: "es-US",
      reply: normalizeGsm7Sms(
        "BeaconStep en espanol: Envie PASOS, LEGAL, 988, AYUDA, BORRAR o STOP. Guia escrita: https://beaconstep.org/steps?lang=es . No es asesoria legal.",
      ),
      purgeAuthCodes: false,
      eraseCallerData: false,
    };
  }

  if (LANG_EN_KEYWORDS.has(norm)) {
    return {
      action: "lang_en",
      locale: "en-US",
      reply: normalizeGsm7Sms(
        "BeaconStep in English: Text STEPS, LEGAL, 988, HELP, DELETE, or STOP. Written guide: https://beaconstep.org/steps . General info only, not legal advice.",
      ),
      purgeAuthCodes: false,
      eraseCallerData: false,
    };
  }

  return {
    action: "fallback",
    locale: params.detectedLocale,
    reply: inboundSmsAutoReply(params.detectedLocale, params.pilotPhoneDisplay),
    purgeAuthCodes: false,
    eraseCallerData: false,
  };
}
