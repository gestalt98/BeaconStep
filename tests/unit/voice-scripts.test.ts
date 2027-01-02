import { describe, expect, it } from "vitest";
import type { CallLocale } from "../../src/ports/index.js";
import {
  buildTurnTwiml,
  formatBelenSsml,
  sanitizeSpokenText,
} from "../../src/adapters/telephony/twilio-adapter.js";
import {
  BELEN_ALLOWED_PACES,
  BELEN_PAUSE_RHYTHM,
  BELEN_PERSONA,
  DELETE_DATA_TRIGGERS,
  DTMF_MIRRORS,
  formatSpokenPhoneNumber,
  isValidBelenPace,
  matchesDeleteDataTrigger,
} from "../../src/voice/persona.js";
import {
  LEGAL_AID_INTAKE_NUMBERS,
  SCRIPTS,
  VERIFIED_INTAKE_ALLOWLIST,
  deleteDataConfirmation,
  deleteDataGuidance,
  intakeDirectory,
  reminderSms,
  safeFallback,
  scriptA,
  scriptB,
  scriptC,
  scriptD,
  scriptE,
  scripts,
  summarySms,
  welcomeSms,
  type ScriptKey,
} from "../../src/voice/scripts.js";

const LOCALES: readonly CallLocale[] = ["en-US", "es-US"];

const EXPECTED_SCRIPT_KEYS: readonly ScriptKey[] = [
  "opening",
  "returnCaller",
  "uplPivot",
  "optOutHandoff",
  "safeFallback",
  "deleteDataGuidance",
  "welcomeSms",
  "summarySms",
  "reminderSms",
];

describe("BeaconStep Bilingual Voice Scripts A-E (S1-VOICE-01)", () => {
  it("enforces 100% EN/ES key parity across the SCRIPTS catalog", () => {
    const keys = Object.keys(SCRIPTS).sort();
    expect(keys).toEqual([...EXPECTED_SCRIPT_KEYS].sort());

    for (const key of EXPECTED_SCRIPT_KEYS) {
      const entry = SCRIPTS[key];
      expect(Object.keys(entry).sort()).toEqual([...LOCALES].sort());
      for (const locale of LOCALES) {
        expect(typeof entry[locale]).toBe("string");
        expect(entry[locale].trim().length).toBeGreaterThan(20);
      }
      expect(entry["en-US"]).not.toEqual(entry["es-US"]);
    }
  });

  it("delivers all mandatory opening notices and 7 Recovery Journeys in Script A (en-US)", () => {
    const en = scriptA("en-US");
    expect(en).toBe(SCRIPTS.opening["en-US"]);
    expect(scripts.scriptA("en-US")).toBe(en);

    // 1. AI identity notice + Spanish toggle + 7 Recovery Journeys
    expect(en).toContain("my name is Belen");
    expect(en).toContain("AI digital assistant");
    expect(en).toContain("path to recovery");
    expect(en).toContain("Para español, diga 'español' o presione 2");
    expect(en).toContain("finding housing");
    expect(en).toContain("getting legal assistance");
    expect(en).toContain("finding food or a warm meal");
    expect(en).toContain("getting assistance from the County");
    expect(en).toContain("getting your ID back");
    expect(en).toContain("getting a free cell phone");
    expect(en).toContain("physical or mental health services");

    // 2. Recording OFF + non-ZDR caveat + PII warning + delete trigger
    expect(en).toContain("I do not record our calls");
    expect(en).toContain("no filter is perfect");
    expect(en).toContain("carrier logs still apply");
    expect(en).toContain("social security number or case number");
    expect(en).toContain("Say 'delete my data' anytime");

    // 3. Non-advisory / UPL boundary + direct voice prompt
    expect(en).toContain("not a person or an attorney and I cannot give legal advice");
    expect(en).toContain("you can just tell me what you need");
  });

  it("delivers all mandatory opening notices and 7 Recovery Journeys in Script B (es-US) and routes scriptA('es-US') to Script B", () => {
    const es = scriptB();
    expect(es).toBe(SCRIPTS.opening["es-US"]);
    expect(scriptA("es-US")).toBe(es);
    expect(scripts.scriptB()).toBe(es);

    // 1. AI identity notice + 7 Recovery Journeys (formal usted)
    expect(es).toContain("mi nombre es Belén");
    expect(es).toContain("asistente digital de inteligencia artificial");
    expect(es).toContain("camino de recuperación");
    expect(es).toContain("encontrar vivienda");
    expect(es).toContain("asistencia legal");
    expect(es).toContain("comida o una comida caliente");
    expect(es).toContain("asistencia del Condado");
    expect(es).toContain("recuperar su identificación");
    expect(es).toContain("teléfono celular gratuito");
    expect(es).toContain("salud física o mental");

    // 2. Recording OFF + non-ZDR caveat + PII warning + delete trigger
    expect(es).toContain("No grabo nuestras llamadas");
    expect(es).toContain("ningún filtro es perfecto");
    expect(es).toContain("registros del operador");
    expect(es).toContain("seguro social o número de caso");
    expect(es).toContain("Diga 'borrar mis datos' en cualquier momento");

    // 3. Non-advisory / UPL boundary + direct voice prompt
    expect(es).toContain("No soy una persona ni abogada y no puedo darle asesoría legal");
    expect(es).toContain("simplemente dígame qué necesita");
  });

  it("exposes Script C (return-caller opening) with bilingual parity via direct and namespace exports", () => {
    const en = scriptC("en-US");
    const es = scriptC("es-US");

    expect(scripts.scriptC("en-US")).toBe(en);
    expect(scripts.scriptC("es-US")).toBe(es);

    expect(en).toContain("not a person or an attorney");
    expect(en).toContain("cannot give legal advice");
    expect(en).toContain("not legally privileged");
    expect(en).toContain("press 9 for our written guide");
    expect(en).toContain("'delete my data'");
    expect(en).toMatch(/Tell me what you need today\.$/);

    expect(es).toContain("no una persona ni abogada");
    expect(es).toContain("no puedo darle asesoría legal");
    expect(es).toContain("no tiene secreto profesional legal");
    expect(es).toContain("presione 9 para nuestra guía escrita");
    expect(es).toContain("'borrar mis datos'");
    expect(es).toMatch(/Dígame qué necesita hoy\.$/);
  });

  it("exposes Script D (UPL boundary pivot) with EN/ES parity and Sonoma County referral options", () => {
    const en = scriptD("en-US");
    const es = scriptD("es-US");

    expect(scripts.scriptD("en-US")).toBe(en);
    expect(scripts.scriptD("es-US")).toBe(es);

    expect(en).toContain("cannot give legal advice");
    expect(en).toContain("real lawyer or public defender");
    expect(en).toContain("Sonoma County");

    expect(es).toContain("no puedo darle asesoría legal");
    expect(es).toContain("abogado real o defensor público");
    expect(es).toContain("condado de Sonoma");
  });

  it("enforces Script E opt-out wording, forbids 'end the recording', and uses verified Legal Aid numbers", () => {
    const en = scriptE("en-US");
    const es = scriptE("es-US");

    expect(scripts.scriptE("en-US")).toBe(en);
    expect(scripts.scriptE("es-US")).toBe(es);

    expect(en).toContain("BeaconStep has not recorded or saved this call.");
    expect(en.toLowerCase()).not.toContain("end the recording");
    expect(en).toContain("beaconstep.org/steps");
    expect(en).not.toContain("[insert verified intake number]");
    expect(en).toContain("(707) 542-1290");
    expect(en).toContain("(707) 843-4432");
    expect(en).toContain("(707) 340-5610");

    expect(es).toContain("BeaconStep no ha grabado ni guardado esta llamada.");
    expect(es.toLowerCase()).not.toContain("end the recording");
    expect(es.toLowerCase()).not.toContain("terminar la grabación");
    expect(es).toContain("beaconstep.org/steps");
    expect(es).not.toContain("[insert verified intake number]");
    expect(es).toContain("(707) 542-1290");
    expect(es).toContain("(707) 843-4432");
    expect(es).toContain("(707) 340-5610");
  });

  it("provides calm bilingual safeFallback, deleteDataGuidance, intakeDirectory, and single-segment GSM-7 <= 160-char SMS microcopy", () => {
    for (const locale of LOCALES) {
      expect(safeFallback(locale)).toBe(SCRIPTS.safeFallback[locale]);
      expect(scripts.safeFallback(locale)).toBe(SCRIPTS.safeFallback[locale]);
      expect(deleteDataGuidance(locale)).toBe(SCRIPTS.deleteDataGuidance[locale]);
      expect(deleteDataConfirmation(locale)).toBe(SCRIPTS.deleteDataGuidance[locale]);
      expect(scripts.deleteDataGuidance(locale)).toBe(SCRIPTS.deleteDataGuidance[locale]);
      expect(welcomeSms(locale)).toBe(SCRIPTS.welcomeSms[locale]);
      expect(summarySms(locale)).toBe(SCRIPTS.summarySms[locale]);
      expect(reminderSms(locale)).toBe(SCRIPTS.reminderSms[locale]);

      expect(safeFallback(locale)).toContain("beaconstep.org/steps");
      expect(safeFallback(locale)).toContain(LEGAL_AID_INTAKE_NUMBERS.main.display);
      expect(safeFallback(locale)).not.toContain("[insert verified intake number]");

      const smsMessages = [
        welcomeSms(locale),
        summarySms(locale),
        summarySms(locale, "abcd1234efgh5678"),
        reminderSms(locale),
      ];
      for (const msg of smsMessages) {
        expect(msg.length, `SMS exceeds 160 chars: ${msg}`).toBeLessThanOrEqual(160);
        expect(scripts.isGsm7Safe(msg), `SMS contains non-GSM-7 char: ${msg}`).toBe(true);
        expect(msg).toContain("https://beaconstep.org");
        expect(msg).toContain("STOP");
      }
      expect(summarySms(locale, "abcd1234efgh5678")).toContain("https://beaconstep.org/notes#c=abcd1234efgh5678");
      expect(reminderSms(locale)).toContain(LEGAL_AID_INTAKE_NUMBERS.main.display);
      expect(reminderSms(locale)).not.toContain("[insert verified intake number]");

      const dir = intakeDirectory(locale);
      expect(dir).toContain("7 0 7... 5 4 2... 1 2 9 0");
      expect(dir).toContain("7 0 7... 8 4 3... 4 4 3 2");
      expect(dir).toContain("7 0 7... 3 4 0... 5 6 1 0");
      expect(dir).not.toContain("\u2014");
      expect(dir).not.toContain("\u2013");
    }

    expect(welcomeSms("es-US")).toContain("Belén");
    expect(formatSpokenPhoneNumber("(707) 542-1290", "es-US")).toBe("7 0 7... 5 4 2... 1 2 9 0");
  });

  it("contains zero em-dashes, zero en-dashes, zero placeholders, and only allowlisted Legal Aid numbers", () => {
    const phonePattern = /\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g;

    for (const key of EXPECTED_SCRIPT_KEYS) {
      for (const locale of LOCALES) {
        const text = SCRIPTS[key][locale];
        expect(text).not.toContain("\u2014");
        expect(text).not.toContain("\u2013");
        expect(text).not.toContain("[insert verified intake number]");
        const matches = text.match(phonePattern) ?? [];
        for (const found of matches) {
          expect(VERIFIED_INTAKE_ALLOWLIST).toContain(found);
        }
      }
    }
  });
});

describe("Belen Persona Config & DTMF Mirrors (S1-VOICE-01)", () => {
  it("locks Belen pace strictly to 0.9 | 0.95 and configures pause rhythm", () => {
    expect(BELEN_PERSONA.name).toBe("Belen");
    expect(BELEN_PERSONA.nameEs).toBe("Belén");
    expect(BELEN_PERSONA.pronunciation).toBe("beh-LEHN");
    expect(BELEN_PERSONA.audioRecordingDefault).toBe(false);
    expect(BELEN_ALLOWED_PACES).toEqual([0.9, 0.95]);
    expect(BELEN_PERSONA.allowedPaces).toEqual([0.9, 0.95]);
    expect(BELEN_PAUSE_RHYTHM).toEqual({
      sentenceMs: 500,
      numbersMs: 800,
      disclaimerMs: 1000,
    });
    expect(BELEN_PERSONA.pauseRhythm).toEqual(BELEN_PAUSE_RHYTHM);

    expect(isValidBelenPace(0.9)).toBe(true);
    expect(isValidBelenPace(0.95)).toBe(true);
    expect(isValidBelenPace(1.0)).toBe(false);
    expect(isValidBelenPace(0.85)).toBe(false);
    expect(isValidBelenPace(1.2)).toBe(false);
    expect(isValidBelenPace(Number.NaN)).toBe(false);
  });

  it("defines all required DTMF mirrors (1, 2, 0, 8, 9)", () => {
    expect(Object.keys(DTMF_MIRRORS).sort()).toEqual(["0", "1", "2", "8", "9"]);
    expect(DTMF_MIRRORS["1"].action).toBe("select_english");
    expect(DTMF_MIRRORS["1"].locale).toBe("en-US");
    expect(DTMF_MIRRORS["2"].action).toBe("select_spanish");
    expect(DTMF_MIRRORS["2"].locale).toBe("es-US");
    expect(DTMF_MIRRORS["0"].action).toBe("human_handoff");
    expect(DTMF_MIRRORS["8"].action).toBe("repeat");
    expect(DTMF_MIRRORS["9"].action).toBe("opt_out_written_guide");
  });

  it("defines and matches bilingual delete-data trigger phrases", () => {
    expect(DELETE_DATA_TRIGGERS["en-US"]).toContain("delete my data");
    expect(DELETE_DATA_TRIGGERS["es-US"]).toContain("borrar mis datos");

    expect(matchesDeleteDataTrigger("Please delete my data right now")).toBe(true);
    expect(matchesDeleteDataTrigger("  DELETE   MY DATA ")).toBe(true);
    expect(matchesDeleteDataTrigger("Quiero borrar mis datos por favor")).toBe(true);
    expect(matchesDeleteDataTrigger("What time does court open?")).toBe(false);
    expect(matchesDeleteDataTrigger("")).toBe(false);
  });

  it("contains zero em-dashes and zero en-dashes in persona labels", () => {
    const serialized = JSON.stringify(BELEN_PERSONA);
    expect(serialized).not.toContain("\u2014");
    expect(serialized).not.toContain("\u2013");
  });

  it("sanitizes markdown and itemized lists into natural spoken prose and enables phone_call barge-in (S6-VOICE-01)", () => {
    const rawList = [
      "### Next Steps",
      "- Bring your **court paper**",
      "1. Arrive 15 minutes early",
      "* Visit [BeaconStep Steps](https://beaconstep.org/steps) or call 7 0 7... 5 4 2... 1 2 9 0",
    ].join("\n");

    const cleaned = sanitizeSpokenText(rawList);
    expect(cleaned).not.toContain("#");
    expect(cleaned).not.toContain("**");
    expect(cleaned).not.toContain("- ");
    expect(cleaned).not.toContain("1. ");
    expect(cleaned).not.toContain("](");
    expect(cleaned).toContain("Next Steps.");
    expect(cleaned).toContain("Bring your court paper.");
    expect(cleaned).toContain("Arrive 15 minutes early.");
    expect(cleaned).toContain("Visit BeaconStep Steps or call 7 0 7... 5 4 2... 1 2 9 0");

    const ssml = formatBelenSsml(rawList);
    expect(ssml).toContain('<break time="800ms"/>');
    expect(ssml).not.toContain("**");

    const twiml = buildTurnTwiml({
      text: "How can I help today?",
      locale: "en-US",
      actionUrl: "https://beaconstep.org/webhooks/turn",
    });
    expect(twiml).toContain('speechModel="phone_call"');
    expect(twiml).not.toContain('enhanced="true"');
    expect(twiml).toContain('bargeIn="true"');
    expect(twiml).toContain('speechTimeout="auto"');
  });
});
