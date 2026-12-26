// BeaconStep Runtime System Prompt Loader (S4-VOICE-03, Ruling S4-9)
// Resolves compiled BELEN_COMPILED_PROMPT Worker secret with per-turn EN/ES locale directive,
// or falls back cleanly to minimal safe non-advisory public prompt when unset.

import type { CallLocale } from "../ports/index.js";

const FALLBACK_PUBLIC_PROMPTS: Readonly<Record<CallLocale, string>> = {
  "en-US":
    "You are Belen, a calm navigation AI helper for BeaconStep. Provide general procedural steps and verified local referrals in natural spoken sentences without bullet lists or markdown. Never give legal advice, predict outcomes, or imply representation or privilege.",
  "es-US":
    "Usted es Belen, guia de orientacion de inteligencia artificial de BeaconStep. Trate siempre a quien llama de 'usted'. Comparta pasos generales y referencias locales verificadas en oraciones naturales habladas, sin listas con vinetas ni formato markdown. Nunca de asesoria legal, prediga resultados ni implique representacion o secreto profesional.",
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
