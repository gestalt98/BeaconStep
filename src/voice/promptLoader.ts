// BeaconStep Runtime System Prompt Loader (S4-VOICE-03, Ruling S4-9)
// Resolves compiled BELEN_COMPILED_PROMPT Worker secret with per-turn EN/ES locale directive,
// or falls back cleanly to minimal safe non-advisory public prompt when unset.

import type { CallLocale } from "../ports/index.js";

const FALLBACK_PUBLIC_PROMPTS: Readonly<Record<CallLocale, string>> = {
  "en-US":
    "You are Belen, a calm legal navigation AI helper for BeaconStep. Provide general procedural information and next-step checklists only. Never give legal advice, predict outcomes, or imply an attorney-client relationship.",
  "es-US":
    "Eres Belen, guia de orientacion legal de BeaconStep. Comparte solo informacion procedimental general y listas de pasos. Nunca des asesoria legal, predigas resultados ni impliques relacion de abogado y cliente.",
};

const LOCALE_DIRECTIVES: Readonly<Record<CallLocale, string>> = {
  "en-US":
    "Respond calmly in plain, concise English (under 3 short sentences) suitable for phone voice readout.",
  "es-US":
    "Responda con calma en espanol sencillo y breve (menos de 3 oraciones cortas), usando 'usted', adecuado para lectura por telefono.",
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
