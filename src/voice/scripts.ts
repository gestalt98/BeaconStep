// BeaconStep Bilingual EN/ES Voice Scripts A-E & SMS Microcopy (S1-VOICE-01, S2-VOICE-01, S4-VOICE-00)
//
// LEGAL SIGN-OFF GATE (Ruling 9, Ruling S2-2, S4-VOICE-00):
// Legal Aid of Sonoma County intake numbers below are external human referral lines,
// strictly separated from BeaconStep's PILOT_INBOUND_DID. Plain-language scripts synced
// to December 22, 2026 Shark-redlined copy; confirm final verbatim wording with
// California pro bono compliance counsel before live public caller activation.
//
// Zero vendor SDK imports permitted in this module.

import type { CallLocale } from "../ports/index.js";
import { formatSpokenPhoneNumber } from "./persona.js";

export interface VerifiedIntakeLine {
  readonly key: "main" | "housing" | "elder";
  readonly display: string;
  readonly e164: string;
  readonly labelEn: string;
  readonly labelEs: string;
}

export const LEGAL_AID_INTAKE_NUMBERS: Readonly<
  Record<"main" | "housing" | "elder", VerifiedIntakeLine>
> = {
  main: {
    key: "main",
    display: "(707) 542-1290",
    e164: "+17075421290",
    labelEn: "Legal Aid of Sonoma County main intake",
    labelEs: "Línea principal de Legal Aid of Sonoma County",
  },
  housing: {
    key: "housing",
    display: "(707) 843-4432",
    e164: "+17078434432",
    labelEn: "Legal Aid of Sonoma County housing line",
    labelEs: "Línea de vivienda de Legal Aid of Sonoma County",
  },
  elder: {
    key: "elder",
    display: "(707) 340-5610",
    e164: "+17073405610",
    labelEn: "Legal Aid of Sonoma County elder 60+ line",
    labelEs: "Línea para adultos mayores de 60 años de Legal Aid of Sonoma County",
  },
} as const;

export const VERIFIED_INTAKE_ALLOWLIST: readonly string[] = [
  LEGAL_AID_INTAKE_NUMBERS.main.display,
  LEGAL_AID_INTAKE_NUMBERS.housing.display,
  LEGAL_AID_INTAKE_NUMBERS.elder.display,
] as const;

// GSM 03.38 basic character set (single-segment SMS supports up to 160 chars).
// Preserves é (Belén), ñ, ¿, ¡ while normalizing á, í, ó, ú in SMS transport only (Option A).
const GSM7_BASIC_CHARS = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);

export function normalizeGsm7Sms(text: string): string {
  return text
    .replaceAll("á", "a")
    .replaceAll("í", "i")
    .replaceAll("ó", "o")
    .replaceAll("ú", "u")
    .replaceAll("Á", "A")
    .replaceAll("Í", "I")
    .replaceAll("Ó", "O")
    .replaceAll("Ú", "U");
}

export function isGsm7Safe(text: string): boolean {
  for (const ch of text) {
    if (!GSM7_BASIC_CHARS.has(ch)) {
      return false;
    }
  }
  return true;
}

export type ScriptKey =
  | "opening"
  | "returnCaller"
  | "uplPivot"
  | "optOutHandoff"
  | "safeFallback"
  | "deleteDataGuidance"
  | "welcomeSms"
  | "summarySms"
  | "reminderSms";

export type BilingualScriptCatalog = Readonly<
  Record<ScriptKey, Readonly<Record<CallLocale, string>>>
>;

export const SCRIPTS: BilingualScriptCatalog = {
  opening: {
    "en-US":
      "Hello, and welcome to BeaconStep. My name is Belen. I am an AI voice helper, not a real person or a lawyer, here to help you sort out your next steps. Para español, diga 'español' o presione 2. Before we start, two quick notes. First, BeaconStep does not record your voice by default, and we do not save notes until you agree to continue. Once you agree, our system turns your words into text right away and automatically removes names and personal details before our AI helper reads them, though no system is perfect. Because this is a small local pilot, we do not yet use enterprise zero-retention systems, and your phone company still keeps normal call logs. Please do not share Social Security numbers or private secrets about your case. You can say 'delete my data' anytime to erase your saved BeaconStep notes. Second, BeaconStep is not a law firm. I do not give legal advice, I cannot speak for you in court, and talking with me does not make me your lawyer or keep your words legally privileged. I share general steps, help you make checklists, and connect you with free local human help. To agree and continue, press 1 or say 'yes'. If you would rather not use this voice helper, hang up now or press 9 for our written guide at beaconstep.org.",
    "es-US":
      "Hola, y bienvenido a BeaconStep. Mi nombre es Belén. Soy una guía de voz de inteligencia artificial, no una persona real ni una abogada, y estoy aquí para ayudarle a ordenar sus próximos pasos. Antes de empezar, dos avisos breves. Primero, BeaconStep no graba su voz de forma predeterminada y no guardamos notas hasta que usted acepte continuar. Cuando acepte, nuestro sistema convierte sus palabras en texto al momento y quita automáticamente nombres y datos personales antes de que nuestra guía de IA los lea, aunque ningún sistema es perfecto. Como este es un piloto local, todavía no usamos sistemas empresariales de retención cero, y su compañía telefónica guarda registros normales de llamadas. Por favor, no comparta su número de Seguro Social ni secretos privados de su caso. Puede decir 'borrar mis datos' en cualquier momento para borrar sus notas guardadas en BeaconStep. Segundo, BeaconStep no es un bufete de abogados. No doy asesoría legal, no puedo representarle en corte, y hablar conmigo no me convierte en su abogada ni tiene secreto profesional legal. Comparto pasos generales, le ayudo a hacer listas de tareas y le conecto con ayuda humana local y gratuita. Para aceptar y continuar, presione 1 o diga 'sí'. Si prefiere no usar esta guía de voz, cuelgue ahora o presione 9 para leer nuestra guía escrita en beaconstep.org.",
  },
  returnCaller: {
    "en-US":
      "Welcome back to BeaconStep. This is Belen, your AI voice helper, not a real person or a lawyer. As a quick reminder, BeaconStep does not record audio by default. We turn your words into text and automatically remove personal details before our AI helper reads them. I share general steps, not legal advice, and talking with me is not legally privileged. Press 9 anytime for our written guide, or say 'delete my data' to erase saved notes. Press 1 or say 'yes' to continue.",
    "es-US":
      "Bienvenido de nuevo a BeaconStep. Soy Belén, su guía de voz de inteligencia artificial, no una persona real ni una abogada. Como recordatorio, BeaconStep no graba audio de forma predeterminada. Convertimos sus palabras en texto y quitamos datos personales automáticamente antes de que nuestra guía de IA los lea. Comparto pasos generales, no asesoría legal, y hablar conmigo no tiene secreto profesional legal. Presione 9 en cualquier momento para la guía escrita, o diga 'borrar mis datos' para borrar sus notas. Presione 1 o diga 'sí' para continuar.",
  },
  uplPivot: {
    "en-US":
      "I hear how stressful that choice feels, and I want to be honest with you. Because I am an AI helper, I cannot give legal advice or tell you what to decide or how to argue your case. What I can do right now is walk through what usually happens at that court date, help you write down questions for a real lawyer or public defender, or give you the phone number for free local legal aid in Sonoma County. Which of those would help most?",
    "es-US":
      "Entiendo lo difícil que se siente esa decisión y quiero ser honesta con usted. Como soy una guía de inteligencia artificial, no puedo darle asesoría legal ni decirle qué decidir o cómo defender su caso. Lo que sí puedo hacer ahora es repasar lo que suele pasar en esa fecha de corte, ayudarle a anotar preguntas para un abogado real o defensor público, o darle el número de asistencia legal gratuita en el condado de Sonoma. ¿Cuál de esas opciones le ayudaría más?",
  },
  optOutHandoff: {
    "en-US":
      `No problem at all. BeaconStep has not recorded or saved this call. You can read our written steps anytime at beaconstep.org/steps from any phone, computer, or library. If you want to talk with a real person for free legal help, you can call Legal Aid of Sonoma County at ${LEGAL_AID_INTAKE_NUMBERS.main.display}. For housing help, call ${LEGAL_AID_INTAKE_NUMBERS.housing.display}. For adults 60 and older, call ${LEGAL_AID_INTAKE_NUMBERS.elder.display}. Press 8 if you would like me to repeat those numbers. Take care, and reach out anytime.`,
    "es-US":
      `No hay ningún problema. BeaconStep no ha grabado ni guardado esta llamada. Puede leer nuestros pasos escritos en cualquier momento en beaconstep.org/steps desde cualquier teléfono, computadora o biblioteca. Si quiere hablar con una persona real para recibir ayuda legal gratuita, puede llamar a Legal Aid of Sonoma County al ${LEGAL_AID_INTAKE_NUMBERS.main.display}. Para ayuda de vivienda, llame al ${LEGAL_AID_INTAKE_NUMBERS.housing.display}. Para adultos de 60 años o más, llame al ${LEGAL_AID_INTAKE_NUMBERS.elder.display}. Presione 8 si quiere que repita esos números. Cuídese y comuníquese cuando lo necesite.`,
  },
  safeFallback: {
    "en-US":
      `I am sorry, I am having a brief technical issue right now and cannot process that safely. I have not saved what you just said. You can press 0 to hear local Legal Aid of Sonoma County intake numbers, press 9 for our written guide at beaconstep.org/steps, or call Legal Aid of Sonoma County at ${LEGAL_AID_INTAKE_NUMBERS.main.display}. Take your time, and feel free to try again in a moment.`,
    "es-US":
      `Lo siento, estoy teniendo un problema técnico breve en este momento y no puedo procesarlo de forma segura. No he guardado lo que acaba de decir. Puede presionar 0 para escuchar los números de Legal Aid of Sonoma County, presionar 9 para nuestra guía escrita en beaconstep.org/steps, o llamar a Legal Aid of Sonoma County al ${LEGAL_AID_INTAKE_NUMBERS.main.display}. Tómese su tiempo y puede intentarlo de nuevo en un momento.`,
  },
  deleteDataGuidance: {
    "en-US":
      "Understood. I am erasing your saved BeaconStep notes now. You can also visit beaconstep.org/notes anytime to manage or erase your notes. BeaconStep does not record your voice by default. Would you like to continue with general steps, press 9 for our written guide, or end the call?",
    "es-US":
      "Entendido. Estoy borrando sus notas guardadas en BeaconStep ahora mismo. También puede visitar beaconstep.org/notes en cualquier momento para ver o borrar sus notas. BeaconStep no graba su voz de forma predeterminada. ¿Le gustaría continuar con pasos generales, presionar 9 para nuestra guía escrita o terminar la llamada?",
  },
  welcomeSms: {
    "en-US": normalizeGsm7Sms(
      "BeaconStep: Hi, this is Belen (AI helper). Your checklist: https://beaconstep.org/steps. General steps only, not legal advice. Reply STOP to opt out.",
    ),
    "es-US": normalizeGsm7Sms(
      "BeaconStep: Hola, soy Belén (guía IA). Su lista: https://beaconstep.org/steps. Solo información general, no asesoría legal. Responda STOP para cancelar.",
    ),
  },
  summarySms: {
    "en-US": normalizeGsm7Sms(
      "BeaconStep notes: https://beaconstep.org/notes General steps only, not legal advice. Reply STOP to opt out.",
    ),
    "es-US": normalizeGsm7Sms(
      "Notas BeaconStep: https://beaconstep.org/notes Solo información general, no asesoría legal. Responda STOP para cancelar.",
    ),
  },
  reminderSms: {
    "en-US": normalizeGsm7Sms(
      `BeaconStep reminder: Check your steps at https://beaconstep.org/steps or call Legal Aid ${LEGAL_AID_INTAKE_NUMBERS.main.display} for human help. Reply STOP to opt out.`,
    ),
    "es-US": normalizeGsm7Sms(
      `Recordatorio BeaconStep: Revise https://beaconstep.org/steps o llame a Legal Aid al ${LEGAL_AID_INTAKE_NUMBERS.main.display} para apoyo humano. Responda STOP para cancelar.`,
    ),
  },
} as const;

export function intakeDirectory(locale: CallLocale = "en-US"): string {
  const mainSpoken = formatSpokenPhoneNumber(LEGAL_AID_INTAKE_NUMBERS.main.display, locale);
  const housingSpoken = formatSpokenPhoneNumber(LEGAL_AID_INTAKE_NUMBERS.housing.display, locale);
  const elderSpoken = formatSpokenPhoneNumber(LEGAL_AID_INTAKE_NUMBERS.elder.display, locale);
  if (locale === "es-US") {
    return (
      `Para hablar con apoyo humano en Legal Aid of Sonoma County: ` +
      `línea principal, ${mainSpoken}. ` +
      `Línea de vivienda, ${housingSpoken}. ` +
      `Línea para mayores de 60 años, ${elderSpoken}. ` +
      `También puede leer la guía escrita en beaconstep.org/steps.`
    );
  }
  return (
    `To reach human support at Legal Aid of Sonoma County: ` +
    `main intake, ${mainSpoken}. ` +
    `Housing line, ${housingSpoken}. ` +
    `Elder 60 plus line, ${elderSpoken}. ` +
    `You can also read the written guide at beaconstep.org/steps.`
  );
}

export function scriptA(locale: CallLocale = "en-US"): string {
  return SCRIPTS.opening[locale];
}

export function scriptB(): string {
  return SCRIPTS.opening["es-US"];
}

export function scriptC(locale: CallLocale = "en-US"): string {
  return SCRIPTS.returnCaller[locale];
}

export function scriptD(locale: CallLocale = "en-US"): string {
  return SCRIPTS.uplPivot[locale];
}

export function scriptE(locale: CallLocale = "en-US"): string {
  return SCRIPTS.optOutHandoff[locale];
}

export function safeFallback(locale: CallLocale = "en-US"): string {
  return SCRIPTS.safeFallback[locale];
}

export function deleteDataGuidance(locale: CallLocale = "en-US"): string {
  return SCRIPTS.deleteDataGuidance[locale];
}

export const deleteDataConfirmation = deleteDataGuidance;

export function welcomeSms(locale: CallLocale = "en-US"): string {
  return SCRIPTS.welcomeSms[locale];
}

export function summarySms(locale: CallLocale = "en-US", noteCode?: string): string {
  const cleanCode = noteCode?.trim();
  if (!cleanCode) {
    return SCRIPTS.summarySms[locale];
  }
  const url = `https://beaconstep.org/notes#c=${cleanCode}`;
  if (locale === "es-US") {
    return normalizeGsm7Sms(
      `Notas BeaconStep: ${url} Solo información general, no asesoría legal. Responda STOP para cancelar.`,
    );
  }
  return normalizeGsm7Sms(
    `BeaconStep notes: ${url} General steps only, not legal advice. Reply STOP to opt out.`,
  );
}

export function reminderSms(locale: CallLocale = "en-US"): string {
  return SCRIPTS.reminderSms[locale];
}

export function inboundSmsAutoReply(locale: CallLocale = "en-US"): string {
  if (locale === "es-US") {
    return normalizeGsm7Sms(
      "BeaconStep aun no lee mensajes. Llame a este numero para Belen, visite https://beaconstep.org/help o llame al 988/911. Responda STOP para cancelar.",
    );
  }
  return normalizeGsm7Sms(
    "BeaconStep does not read text replies yet. Call this number for Belen, visit https://beaconstep.org/help, or call 988/911 in crisis. Reply STOP to opt out.",
  );
}

export const scripts = {
  SCRIPTS,
  LEGAL_AID_INTAKE_NUMBERS,
  VERIFIED_INTAKE_ALLOWLIST,
  normalizeGsm7Sms,
  isGsm7Safe,
  intakeDirectory,
  scriptA,
  scriptB,
  scriptC,
  scriptD,
  scriptE,
  safeFallback,
  deleteDataGuidance,
  deleteDataConfirmation,
  welcomeSms,
  summarySms,
  reminderSms,
  inboundSmsAutoReply,
} as const;
