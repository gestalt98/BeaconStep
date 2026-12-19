// BeaconStep Belen Voice Persona Configuration (S1-VOICE-01)
// Zero vendor SDK imports permitted in this module.

import type { CallLocale } from "../ports/index.js";

export type BelenPace = 0.9 | 0.95;

export const BELEN_ALLOWED_PACES = [0.9, 0.95] as const satisfies readonly BelenPace[];

export interface BelenPauseRhythm {
  readonly sentenceMs: 500;
  readonly numbersMs: 800;
  readonly disclaimerMs: 1000;
}

export const BELEN_PAUSE_RHYTHM: BelenPauseRhythm = {
  sentenceMs: 500,
  numbersMs: 800,
  disclaimerMs: 1000,
} as const;

export type DtmfDigit = "1" | "2" | "0" | "8" | "9";

export type DtmfAction =
  | "select_english"
  | "select_spanish"
  | "human_handoff"
  | "repeat"
  | "opt_out_written_guide";

export interface DtmfMirrorEntry {
  readonly digit: DtmfDigit;
  readonly action: DtmfAction;
  readonly labelEn: string;
  readonly labelEs: string;
  readonly locale?: CallLocale;
}

export const DTMF_MIRRORS: Readonly<Record<DtmfDigit, DtmfMirrorEntry>> = {
  "1": {
    digit: "1",
    action: "select_english",
    labelEn: "English",
    labelEs: "Inglés",
    locale: "en-US",
  },
  "2": {
    digit: "2",
    action: "select_spanish",
    labelEn: "Spanish",
    labelEs: "Español",
    locale: "es-US",
  },
  "0": {
    digit: "0",
    action: "human_handoff",
    labelEn: "Human handoff or help",
    labelEs: "Apoyo humano o ayuda",
  },
  "8": {
    digit: "8",
    action: "repeat",
    labelEn: "Repeat last message",
    labelEs: "Repetir el último mensaje",
  },
  "9": {
    digit: "9",
    action: "opt_out_written_guide",
    labelEn: "Opt out to written guide",
    labelEs: "Salir a la guía escrita",
  },
} as const;

export const DELETE_DATA_TRIGGERS: Readonly<Record<CallLocale, readonly string[]>> = {
  "en-US": ["delete my data"],
  "es-US": ["borrar mis datos"],
} as const;

export interface BelenPersonaConfig {
  readonly name: "Belen";
  readonly nameEs: "Belén";
  readonly pronunciation: "beh-LEHN";
  readonly supportedLocales: readonly CallLocale[];
  readonly defaultLocale: CallLocale;
  readonly defaultPace: BelenPace;
  readonly allowedPaces: readonly [0.9, 0.95];
  readonly pauseRhythm: BelenPauseRhythm;
  readonly audioRecordingDefault: false;
  readonly maxRetries: 2;
  readonly dtmfMirrors: Readonly<Record<DtmfDigit, DtmfMirrorEntry>>;
  readonly deleteDataTriggers: Readonly<Record<CallLocale, readonly string[]>>;
}

export const BELEN_PERSONA: BelenPersonaConfig = {
  name: "Belen",
  nameEs: "Belén",
  pronunciation: "beh-LEHN",
  supportedLocales: ["en-US", "es-US"] as const,
  defaultLocale: "en-US",
  defaultPace: 0.9,
  allowedPaces: BELEN_ALLOWED_PACES,
  pauseRhythm: BELEN_PAUSE_RHYTHM,
  audioRecordingDefault: false,
  maxRetries: 2,
  dtmfMirrors: DTMF_MIRRORS,
  deleteDataTriggers: DELETE_DATA_TRIGGERS,
} as const;

export function isValidBelenPace(n: number): n is BelenPace {
  return n === 0.9 || n === 0.95;
}

export function matchesDeleteDataTrigger(utterance: string): boolean {
  const normalized = utterance.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalized.length === 0) {
    return false;
  }
  for (const triggers of Object.values(DELETE_DATA_TRIGGERS)) {
    for (const phrase of triggers) {
      if (normalized.includes(phrase)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Format a 10-digit US phone number for calm EN/ES TTS readout honoring
 * BELEN_PAUSE_RHYTHM.numbersMs (800 ms) so Spanish TTS never reads area codes
 * or exchanges as hundreds/thousands.
 */
export function formatSpokenPhoneNumber(display: string, _locale: CallLocale = "en-US"): string {
  const digits = display.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10) {
    return display;
  }
  const area = ten.slice(0, 3).split("").join(" ");
  const prefix = ten.slice(3, 6).split("").join(" ");
  const line = ten.slice(6, 10).split("").join(" ");
  return `${area}... ${prefix}... ${line}`;
}
