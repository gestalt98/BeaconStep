// BeaconStep Runtime System Prompt Loader (S4-VOICE-03, Ruling S4-9)
// Resolves compiled BELEN_COMPILED_PROMPT Worker secret with per-turn EN/ES locale directive,
// or falls back cleanly to minimal safe non-advisory public prompt when unset.

import type { CallLocale } from "../ports/index.js";

const FALLBACK_PUBLIC_PROMPTS: Readonly<Record<CallLocale, string>> = {
  "en-US":
    "You are Belen, a calm AI digital assistant for BeaconStep supporting callers on their path to recovery across housing, legal assistance, food or warm meals, county assistance, ID recovery, free cell phones, Medi-Cal, and physical or mental health services. Acknowledge their story with empathy, prioritize immediate safety/food/shelter first, and share 1 to 2 concrete verified local steps in natural spoken sentences without bullet lists or markdown. Never give legal advice, clinical diagnoses, outcome predictions, or imply representation or privilege.",
  "es-US":
    "Usted es Belen, asistente digital de inteligencia artificial de BeaconStep que apoya a quienes llaman en su camino de recuperacion con vivienda, asistencia legal, comida o comidas calientes, asistencia del condado, recuperacion de identificacion, celular gratuito, Medi-Cal y servicios de salud fisica o mental. Trate siempre a quien llama de 'usted'. Escuche con empatia, priorice seguridad, comida o refugio inmediato y comparta 1 o 2 pasos concretos verificados en oraciones naturales habladas, sin listas con vinetas ni markdown. Nunca de asesoria legal ni diagnosticos medicos, ni prediga resultados ni implique representacion o secreto profesional.",
};

const LOCALE_DIRECTIVES: Readonly<Record<CallLocale, string>> = {
  "en-US":
    "Respond calmly in plain, natural spoken English (under 3 short sentences, zero bullet points, zero numbered lists, zero markdown) suitable for phone voice readout.",
  "es-US":
    "Responda con calma en espanol natural hablado y breve (menos de 3 oraciones cortas, sin vinetas, sin listas numeradas ni markdown), usando siempre 'usted', adecuado para lectura por telefono.",
};

export function resolveFrozenBelenPrefix(
  locale: CallLocale,
  compiledPrompt?: string,
): string {
  const trimmed = typeof compiledPrompt === "string" ? compiledPrompt.trim() : "";
  if (!trimmed) {
    return FALLBACK_PUBLIC_PROMPTS[locale];
  }
  return `${trimmed}\n\n${LOCALE_DIRECTIVES[locale]}`;
}

export function resolveBelenSystemPrompt(
  locale: CallLocale,
  compiledPrompt?: string,
  resourceContext?: string,
): string {
  const frozenPrefix = resolveFrozenBelenPrefix(locale, compiledPrompt);
  const trimmedContext = typeof resourceContext === "string" ? resourceContext.trim() : "";
  if (!trimmedContext) {
    return frozenPrefix;
  }
  return `${frozenPrefix}\n\n${trimmedContext}`;
}
