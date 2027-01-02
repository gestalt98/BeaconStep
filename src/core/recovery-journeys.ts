// BeaconStep Recovery Journeys v1 Engine (S9-JOURNEY-01, #271)
// Option B Hybrid: deterministic EN/ES multi-journey safety matcher + allowlisted LLM tag parser/stripper.
// Zero vendor SDK imports; strictly non-PII Zone 2 enums and User-Held Contact Pattern.

import {
  isValidRecoveryJourneyKey,
  isValidRecoveryJourneyStatus,
} from "../adapters/store/d1-journey-store.js";
import type {
  CallLocale,
  CallerJourneyRecord,
  RecoveryJourneyKey,
  RecoveryJourneyStatus,
} from "../ports/index.js";

export const JOURNEY_PRIMARY_RESOURCE_ID: Readonly<Record<RecoveryJourneyKey, string>> = {
  mental_health: "sonoma-mental-health-behavioral-access",
  food: "sonoma-food-redwood-empire",
  housing: "sonoma-housing-catholic-charities-caritas",
  id_recovery: "sonoma-id-ca-dmv",
  free_cell_phone: "sonoma-phone-ca-lifeline",
  medi_cal: "sonoma-medical-human-services",
  county_assistance: "sonoma-county-211",
  legal_aid: "sonoma-legal-aid-main",
  court: "sonoma-court-self-help",
};

export const JOURNEY_PLAN_B_RESOURCE_ID: Readonly<Record<RecoveryJourneyKey, string>> = {
  mental_health: "sonoma-crisis-nami-warmline",
  food: "sonoma-food-redwood-gospel-meals",
  housing: "sonoma-housing-cots-mary-isaak",
  id_recovery: "sonoma-housing-catholic-charities-caritas",
  free_cell_phone: "sonoma-county-211",
  medi_cal: "sonoma-medical-human-services",
  county_assistance: "sonoma-medical-human-services",
  legal_aid: "sonoma-legal-public-defender",
  court: "sonoma-legal-aid-main",
};

const JOURNEY_LABELS: Readonly<
  Record<RecoveryJourneyKey, Readonly<Record<CallLocale, string>>>
> = {
  food: { "en-US": "food or a warm meal", "es-US": "comida o una comida caliente" },
  county_assistance: { "en-US": "county assistance", "es-US": "asistencia del Condado" },
  id_recovery: { "en-US": "getting your ID back", "es-US": "recuperar su identificación" },
  free_cell_phone: { "en-US": "getting a free cell phone", "es-US": "conseguir un celular gratuito" },
  medi_cal: { "en-US": "Medi-Cal signup", "es-US": "inscripción en Medi-Cal" },
  mental_health: { "en-US": "mental health support", "es-US": "apoyo de salud mental" },
  housing: { "en-US": "finding housing", "es-US": "encontrar vivienda" },
  legal_aid: { "en-US": "legal assistance", "es-US": "asistencia legal" },
  court: { "en-US": "court information", "es-US": "información de la corte" },
};

const JOURNEY_PRIORITY_ORDER: readonly RecoveryJourneyKey[] = [
  "mental_health",
  "food",
  "housing",
  "id_recovery",
  "free_cell_phone",
  "medi_cal",
  "county_assistance",
  "legal_aid",
  "court",
];

/**
 * Deterministic EN/ES multi-journey detector (Layer 1 safety net for Option B Hybrid).
 * Returns all matched RecoveryJourneyKeys in survival-priority order.
 */
export function detectRecoveryJourneysFromText(text: string): RecoveryJourneyKey[] {
  const lower = text.toLowerCase();
  if (!lower.trim()) {
    return [];
  }
  const found = new Set<RecoveryJourneyKey>();

  if (/\b(?:988|911|crisis|suicid|mental\s*health|behavioral\s*health|counseling|therap|salud\s*mental|emergenc|peligro)\b/i.test(lower)) {
    found.add("mental_health");
  }
  if (/\b(?:food|hungry|grocer|warm\s*meal|hot\s*meal|meal|pantry|eat|comida|alimento|hambre|despensa|comer)\b/i.test(lower)) {
    found.add("food");
  }
  if (/\b(?:evict|housing|shelter|homeless|rent|landlord|place\s+to\s+stay|place\s+to\s+sleep|desalojo|vivienda|refugio|albergue|donde\s+dormir)\b/i.test(lower)) {
    found.add("housing");
  }
  if (/\b(?:dmv|id\s*card|my\s+id|lost\s+(?:my\s+)?id|driver'?s?\s+license|birth\s+certificate|dl\s*937|identificaci[oó]n|licencia|acta\s+de\s+nacimiento)\b/i.test(lower)) {
    found.add("id_recovery");
  }
  if (/\b(?:lifeline|free\s+(?:cell\s*)?phone|cell\s*phone|tel[eé]fono\s+gratuito|celular\s+gratuito|necesito\s+(?:un\s+)?celular)\b/i.test(lower)) {
    found.add("free_cell_phone");
  }
  if (/\b(?:medi-?cal|health\s+insurance|doctor|clinic|physical\s+health|seguro\s+m[eé]dico|cl[ií]nica|m[eé]dico)\b/i.test(lower)) {
    found.add("medi_cal");
  }
  if (/\b(?:case\s*worker|county\s+assistance|county\s+benefits|calfresh|snap|human\s+services|211|trabajador\s+social|asistencia\s+del\s+condado|beneficios\s+del\s+condado)\b/i.test(lower)) {
    found.add("county_assistance");
  }
  if (/\b(?:legal\s+aid|legal\s+assistance|lawyer|attorney|public\s+defender|abogado|asistencia\s+legal|defensor\s+p[uú]blico)\b/i.test(lower)) {
    found.add("legal_aid");
  }
  if (/\b(?:court|judge|hearing|arraign|citation|corte|juez|audiencia|citaci[oó]n)\b/i.test(lower)) {
    found.add("court");
  }

  return JOURNEY_PRIORITY_ORDER.filter((key) => found.has(key));
}

export interface ParsedJourneyReply {
  readonly spokenReply: string;
  readonly journeys: readonly RecoveryJourneyKey[];
  readonly statusUpdates: ReadonlyArray<{
    readonly journeyKey: RecoveryJourneyKey;
    readonly status: RecoveryJourneyStatus;
  }>;
}

const JOURNEY_TAG_RE = /\[\s*JOURNEYS\s*:\s*([^\]]*)\]/gi;
const STATUS_TAG_RE = /\[\s*STATUS\s*:\s*([^\]]*)\]/gi;

/**
 * Option B Hybrid tag parser & stripper.
 * Validates all LLM-emitted [JOURNEYS:...] and [STATUS:...] tags against strict allowlists
 * and strips every tag unconditionally before TTS readout so callers never hear raw tags.
 */
export function parseAndStripJourneyTags(rawReply: string): ParsedJourneyReply {
  const journeySet = new Set<RecoveryJourneyKey>();
  const statusMap = new Map<RecoveryJourneyKey, RecoveryJourneyStatus>();

  for (const match of rawReply.matchAll(JOURNEY_TAG_RE)) {
    const items = (match[1] ?? "").split(/[,\s]+/);
    for (const rawItem of items) {
      const candidate = rawItem.trim().toLowerCase();
      if (isValidRecoveryJourneyKey(candidate)) {
        journeySet.add(candidate);
      }
    }
  }

  for (const match of rawReply.matchAll(STATUS_TAG_RE)) {
    const pairs = (match[1] ?? "").split(/[,\s]+/);
    for (const pair of pairs) {
      const [rawKey, rawStatus] = pair.split("=");
      const key = (rawKey ?? "").trim().toLowerCase();
      const status = (rawStatus ?? "").trim().toLowerCase();
      if (isValidRecoveryJourneyKey(key) && isValidRecoveryJourneyStatus(status)) {
        statusMap.set(key, status);
      }
    }
  }

  const spokenReply = rawReply
    .replace(JOURNEY_TAG_RE, "")
    .replace(STATUS_TAG_RE, "")
    .replace(/\s+/g, " ")
    .trim();

  const journeys = JOURNEY_PRIORITY_ORDER.filter((k) => journeySet.has(k));
  const statusUpdates = [...statusMap.entries()].map(([journeyKey, status]) => ({
    journeyKey,
    status,
  }));

  return { spokenReply, journeys, statusUpdates };
}

export function mergeDetectedJourneys(
  fromTags: readonly RecoveryJourneyKey[],
  fromText: readonly RecoveryJourneyKey[],
): RecoveryJourneyKey[] {
  const combined = new Set<RecoveryJourneyKey>([...fromTags, ...fromText]);
  return JOURNEY_PRIORITY_ORDER.filter((k) => combined.has(k));
}

export function resolveJourneyResourceId(
  journeyKey: RecoveryJourneyKey,
  speech: string,
): string {
  if (journeyKey === "mental_health") {
    if (/\b911\b/i.test(speech)) return "sonoma-crisis-911";
    if (/\b(?:988|suicid|crisis)\b/i.test(speech)) return "sonoma-crisis-988";
  }
  if (journeyKey === "food" && /\b(?:warm\s*meal|hot\s*meal|dining|lunch|dinner|breakfast|comida\s*caliente|almuerzo|cena|desayuno)\b/i.test(speech)) {
    return "sonoma-food-redwood-gospel-meals";
  }
  return JOURNEY_PRIMARY_RESOURCE_ID[journeyKey];
}

export function formatActiveJourneysPromptContext(
  journeys: readonly CallerJourneyRecord[],
  locale: CallLocale,
): string {
  const taggingRule =
    "At the very end of your reply, if the caller requested or updated any recovery journeys, " +
    "append [JOURNEYS:key1,key2] and/or [STATUS:key=completed|barrier_plan_b|paused] using ONLY keys " +
    "food, county_assistance, id_recovery, free_cell_phone, medi_cal, mental_health, housing, legal_aid, court.";

  if (journeys.length === 0) {
    return taggingRule;
  }

  const summary = journeys
    .map((j) => `${j.journeyKey} (step ${j.currentStep}, ${j.status})`)
    .join(", ");

  const prefix =
    locale === "es-US"
      ? `Jornadas de recuperacion activas de esta persona: ${summary}. Pregunte brevemente como le fue si es relevante.`
      : `Active recovery journeys for this returning caller: ${summary}. Gently check how those steps went if relevant.`;

  return `${prefix}\n${taggingRule}`;
}

export function formatReturnCallerJourneyGreeting(
  baseScriptC: string,
  journeys: readonly CallerJourneyRecord[],
  locale: CallLocale,
): string {
  if (journeys.length === 0) {
    return baseScriptC;
  }
  const labels = journeys.slice(0, 3).map((j) => JOURNEY_LABELS[j.journeyKey][locale]);
  const joined =
    labels.length === 1
      ? labels[0]!
      : locale === "es-US"
        ? `${labels.slice(0, -1).join(", ")} y ${labels[labels.length - 1]}`
        : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;

  const hasBarrier = journeys.some((j) => j.status === "barrier_plan_b");
  const followUp =
    locale === "es-US"
      ? hasBarrier
        ? `Vi que tuvo un obstáculo con ${joined}. No hay ningún problema. Cuénteme qué pasó y buscaremos otra opción.`
        : `La última vez vimos ${joined}. ¿Cómo le fue con eso, o en qué le gustaría trabajar hoy?`
      : hasBarrier
        ? `I saw you ran into a snag with ${joined}. No problem at all. Tell me what happened and we will find another way around it.`
        : `Last time we looked at ${joined}. How did that go, or what would you like to work on today?`;

  return `${baseScriptC} ${followUp}`;
}
