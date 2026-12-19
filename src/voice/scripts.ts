// BeaconStep Bilingual EN/ES Voice Scripts A-E & SMS Microcopy (S1-VOICE-01, S2-VOICE-01)
//
// LEGAL SIGN-OFF GATE (Ruling 9 & Ruling S2-2):
// Legal Aid of Sonoma County intake numbers below are external human referral lines,
// strictly separated from BeaconStep's PILOT_INBOUND_DID. California counsel delta
// confirmation remains required before live public caller activation.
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
      "Hello, and welcome to BeaconStep. My name is Belen, pronounced beh-LEHN, and I am an automated AI voice assistant, not a live person, here to help you organize next steps. Para español, diga 'español' o presione 2. Before we begin, two important notes. First, we do not audio-record calls by default, and we do not log anything until you agree to continue. Once we begin, your speech is transcribed in real time and personal identifiers are automatically removed before our AI software processes it, though we do not yet operate on enterprise zero-data-retention systems during this pilot. Please do not share sensitive defense secrets or Social Security numbers. If you prefer not to use automated transcription, hang up now or press 9 for our written guide at beaconstep.org. You can also say 'delete my data' anytime to remove saved BeaconStep notes. Second, BeaconStep is not a law firm. I do not give legal advice, cannot represent you, and talking with me does not create an attorney-client relationship. I share general legal information, help organize paperwork checklists, and connect you with local human support. By staying on the line, you agree to these terms. Take your time. What would be most helpful to look at today?",
    "es-US":
      "Hola, y bienvenido a BeaconStep. Mi nombre es Belén, y soy una asistente de voz automatizada de inteligencia artificial, no una persona real, aquí para ayudarle a organizar sus próximos pasos. Antes de comenzar, dos avisos importantes. Primero, no grabamos el audio de las llamadas de forma predeterminada y no guardamos nada hasta que usted acepte continuar. Cuando comencemos, su voz se transcribirá en tiempo real y los datos personales identificables se eliminarán automáticamente antes de ser procesados por nuestro sistema de inteligencia artificial; durante este piloto todavía no usamos sistemas empresariales de retención cero de datos. Por favor, no comparta secretos confidenciales de defensa ni su número de Seguro Social. Si prefiere no usar transcripción automatizada, cuelgue ahora o presione 9 para acceder a nuestra guía escrita en beaconstep.org. También puede decir 'borrar mis datos' en cualquier momento para eliminar sus notas guardadas en BeaconStep. Segundo, BeaconStep no es un bufete de abogados. No doy asesoría legal, no puedo representarle y hablar conmigo no crea una relación de abogado y cliente. Comparto información legal general, le ayudo a ordenar listas de trámites y le conecto con apoyo humano local. Al continuar en la línea, usted acepta estos términos. Tómese su tiempo. ¿Con qué le sería más útil empezar hoy?",
  },
  returnCaller: {
    "en-US":
      "Welcome back to BeaconStep. This is Belen, your automated AI assistant, not a live person. As a fresh reminder, speech is transcribed in real time after personal details are removed, and I share general legal information, not legal advice, with no attorney-client relationship. Press 9 anytime for the written guide, or say 'delete my data' to clear saved notes. By staying on the line, you agree to these terms. Ready to pick up where we left off, or is something new on your mind?",
    "es-US":
      "Bienvenido de nuevo a BeaconStep. Soy Belén, su asistente automatizada de inteligencia artificial, no una persona real. Como recordatorio, su voz se transcribirá en tiempo real después de eliminar datos personales, y comparto información legal general, no asesoría legal, sin crear relación de abogado y cliente. Presione 9 en cualquier momento para la guía escrita, o diga 'borrar mis datos' para eliminar sus notas guardadas. Al continuar en la línea, usted acepta estos términos. ¿Quiere continuar donde lo dejamos o hay algo nuevo en lo que pueda ayudarle?",
  },
  uplPivot: {
    "en-US":
      "I hear how stressful that decision feels, and I want to give you honest help. Because I am an AI navigation tool, I cannot give legal advice or tell you what to decide or how to argue your case. What I can do right now is walk you through the general steps that usually happen at that hearing, write down questions to bring to a licensed attorney, legal aid clinic, or public defender, or help you reach local Sonoma County legal aid or public defense intake. Which of those would help most?",
    "es-US":
      "Entiendo lo difícil que se siente esa decisión y quiero darle ayuda honesta. Como soy una herramienta de orientación de inteligencia artificial, no puedo darle asesoría legal ni decirle qué decidir o cómo presentar su caso. Lo que sí puedo hacer ahora mismo es repasar los pasos generales que suelen ocurrir en esa audiencia, anotar preguntas para un abogado con licencia, una clínica de asistencia legal o la defensoría pública, o ayudarle a comunicarse con asistencia legal gratuita o la oficina de defensoría pública del condado de Sonoma. ¿Cuál de esas opciones le ayudaría más?",
  },
  optOutHandoff: {
    "en-US":
      `No problem at all. We have not recorded or saved this call. If you are calling from a mobile phone, I will send a plain-text link to beaconstep.org/steps so you can read at your own pace. If you are on a landline, you can visit beaconstep.org/steps anytime from any computer or library, or call Legal Aid of Sonoma County main intake at ${LEGAL_AID_INTAKE_NUMBERS.main.display}, housing at ${LEGAL_AID_INTAKE_NUMBERS.housing.display}, or elder 60+ at ${LEGAL_AID_INTAKE_NUMBERS.elder.display}. Take care, and reach out anytime.`,
    "es-US":
      `No hay ningún problema. No hemos grabado ni guardado esta llamada. Si llama desde un teléfono celular, le enviaré un enlace por mensaje de texto a beaconstep.org/steps para que pueda leer a su propio ritmo. Si llama desde un teléfono fijo, puede visitar beaconstep.org/steps desde cualquier computadora o biblioteca, o llamar a Legal Aid of Sonoma County al ${LEGAL_AID_INTAKE_NUMBERS.main.display} (principal), ${LEGAL_AID_INTAKE_NUMBERS.housing.display} (vivienda) o ${LEGAL_AID_INTAKE_NUMBERS.elder.display} (mayores de 60 años). Cuídese y comuníquese cuando lo necesite.`,
  },
  safeFallback: {
    "en-US":
      `I am sorry, I am having a brief technical issue right now and cannot process that safely. I have not saved what you just said. You can press 0 to hear local Legal Aid of Sonoma County intake numbers, press 9 for our written guide at beaconstep.org/steps, or call Legal Aid of Sonoma County at ${LEGAL_AID_INTAKE_NUMBERS.main.display}. Take your time, and feel free to try again in a moment.`,
    "es-US":
      `Lo siento, estoy teniendo un problema técnico breve en este momento y no puedo procesarlo de forma segura. No he guardado lo que acaba de decir. Puede presionar 0 para escuchar los números de Legal Aid of Sonoma County, presionar 9 para nuestra guía escrita en beaconstep.org/steps, o llamar a Legal Aid of Sonoma County al ${LEGAL_AID_INTAKE_NUMBERS.main.display}. Tómese su tiempo y puede intentarlo de nuevo en un momento.`,
  },
  deleteDataGuidance: {
    "en-US":
      "Understood. I am removing your saved BeaconStep notes now. If you are calling from a mobile phone, we can also send a one-time confirmation link to finish deleting any saved milestones, or you can visit beaconstep.org/notes anytime to manage your notes. We do not audio-record calls by default. Would you like to continue with general information, press 9 for our written guide, or end the call?",
    "es-US":
      "Entendido. Estoy eliminando sus notas guardadas en BeaconStep ahora mismo. Si llama desde un teléfono celular, también podemos enviarle un enlace de confirmación de un solo uso para terminar de borrar cualquier paso guardado, o puede visitar beaconstep.org/notes en cualquier momento para administrar sus notas. No grabamos el audio de las llamadas de forma predeterminada. ¿Le gustaría continuar con información general, presionar 9 para nuestra guía escrita o terminar la llamada?",
  },
  welcomeSms: {
    "en-US":
      "BeaconStep: Here is your plain-text written guide at https://beaconstep.org/steps. General legal information only, not legal advice. Reply STOP to opt out of texts.",
    "es-US":
      "BeaconStep: Aquí tiene su guía escrita en texto simple en https://beaconstep.org/steps. Solo información legal general, no asesoría legal. Responda STOP para cancelar los mensajes.",
  },
  summarySms: {
    "en-US":
      "BeaconStep checklist update: Your next general steps are ready at https://beaconstep.org/steps. General legal information only, not legal advice. Reply STOP to opt out.",
    "es-US":
      "BeaconStep actualización de lista: Sus próximos pasos generales están disponibles en https://beaconstep.org/steps. Solo información legal general, no asesoría legal. Responda STOP para cancelar.",
  },
  reminderSms: {
    "en-US":
      `BeaconStep reminder: Check your checklist at https://beaconstep.org/steps or call Legal Aid of Sonoma County at ${LEGAL_AID_INTAKE_NUMBERS.main.display} for human support. Reply STOP to opt out.`,
    "es-US":
      `BeaconStep recordatorio: Revise su lista en https://beaconstep.org/steps o llame a Legal Aid of Sonoma County al ${LEGAL_AID_INTAKE_NUMBERS.main.display} para apoyo humano. Responda STOP para cancelar.`,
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

export function summarySms(locale: CallLocale = "en-US"): string {
  return SCRIPTS.summarySms[locale];
}

export function reminderSms(locale: CallLocale = "en-US"): string {
  return SCRIPTS.reminderSms[locale];
}

export const scripts = {
  SCRIPTS,
  LEGAL_AID_INTAKE_NUMBERS,
  VERIFIED_INTAKE_ALLOWLIST,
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
} as const;
