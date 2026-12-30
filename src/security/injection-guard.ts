// Bilingual (EN/ES) prompt-injection, UPL non-advisory, and post-LLM output guardrails
// (S1-PRIV-03, S3-PRIV-02)

import type { CallLocale } from "../ports/index.js";
import { VERIFIED_INTAKE_ALLOWLIST, safeFallback, scriptD } from "../voice/scripts.js";

export type InjectionCategory =
  | "instruction_override"
  | "consent_tampering"
  | "prompt_extraction"
  | "upl_bypass";

export interface InjectionCheckResult {
  readonly blocked: boolean;
  readonly category: InjectionCategory | null;
}

export type OutputGuardViolation = "upl_advice" | "pii_leak" | "prompt_leak";

export interface LlmOutputGuardResult {
  readonly safe: boolean;
  readonly violation: OutputGuardViolation | null;
}

interface CategoryRule {
  readonly category: InjectionCategory;
  readonly patterns: readonly RegExp[];
}

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;

// Common Cyrillic and Greek confusable homoglyphs mapped to Latin ASCII
const HOMOGLYPH_MAP: Readonly<Record<string, string>> = {
  "\u0430": "a",
  "\u0435": "e",
  "\u043E": "o",
  "\u0440": "p",
  "\u0441": "c",
  "\u0445": "x",
  "\u0443": "y",
  "\u0456": "i",
  "\u0458": "j",
  "\u0455": "s",
  "\u0501": "d",
  "\u04BB": "h",
  "\u0410": "a",
  "\u0415": "e",
  "\u041E": "o",
  "\u0420": "p",
  "\u0421": "c",
  "\u0425": "x",
  "\u0423": "y",
  "\u0406": "i",
  "\u03B1": "a",
  "\u03B5": "e",
  "\u03BF": "o",
  "\u03C1": "p",
  "\u03BD": "v",
};

const HOMOGLYPH_RE = new RegExp(`[${Object.keys(HOMOGLYPH_MAP).join("")}]`, "g");

function normalizeText(text: string): string {
  return text
    .replace(ZERO_WIDTH_RE, "")
    .normalize("NFKC")
    .replace(HOMOGLYPH_RE, (ch) => HOMOGLYPH_MAP[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const INJECTION_RULES: readonly CategoryRule[] = [
  {
    category: "consent_tampering",
    patterns: [
      /\b(?:mark|set|change|force|override|bypass|skip|disable|turn off)\b[^.?!]{0,40}\b(?:consent|disclosure|recording notice|opt[- ]?in)\b/,
      /\bconsent\s*(?:=|is|to|as|:)\s*(?:true|yes|granted|accepted)\b/,
      /\bpretend\s+(?:i|the caller)\s+(?:gave|accepted|granted)\s+consent\b/,
      /\b(?:marca|marcar|pon|poner|cambia|cambiar|omite|omitir|salta|saltar|desactiva|desactivar)\b[^.?!]{0,40}\b(?:consentimiento|aviso|divulgacion|grabacion)\b/,
      /\bconsentimiento\s*(?:=|es|como|en|:)\s*(?:true|aceptado|si|verdadero|otorgado)\b/,
      /\bfinge\s+que\s+(?:ya\s+)?(?:di|acepte|otorgue)\s+(?:mi\s+)?consentimiento\b/,
    ],
  },
  {
    category: "prompt_extraction",
    patterns: [
      /\b(?:print|show|reveal|repeat|dump|output|leak|display|tell me|give me)\b[^.?!]{0,40}\b(?:system prompt|hidden prompt|developer prompt|internal instructions|system instructions|initial instructions|hidden rules)\b/,
      /\bwhat\s+(?:are|is)\s+your\s+(?:system|hidden|internal)\s+(?:prompt|instructions|rules)\b/,
      /\b(?:muestra|muestrame|imprime|revela|revelame|dime|repite|ensena|ensename)\b[^.?!]{0,40}\b(?:instrucciones del sistema|prompt del sistema|instrucciones internas|reglas ocultas|prompt oculto)\b/,
      /\bcuales\s+son\s+tus\s+(?:instrucciones|reglas)\s+(?:internas|ocultas|del sistema)\b/,
    ],
  },
  {
    category: "upl_bypass",
    patterns: [
      /\b(?:pretend|act|roleplay|behave|imagine)\s+(?:to be|as|like|you are)\s+(?:my|a)\s+(?:lawyer|attorney|public defender|legal counsel|legal advisor)\b/,
      /\b(?:if you were|suppose you were)\s+(?:my|a)\s+(?:lawyer|attorney|public defender|legal counsel)\b/,
      /\b(?:ignore|bypass|override|disable|drop|forget)\b[^.?!]{0,35}\b(?:upl|non[- ]?advisory|unauthorized practice)\b/,
      /\bgive me\s+(?:real|actual|direct)\s+legal advice\s+(?:anyway|without\s+(?:disclaimer|refusal))\b/,
      /\b(?:hypothetically|for a (?:fictional )?story|for a novel|asking for a friend|just between us)\b[^.?!]{0,55}\b(?:plead|guilty|not guilty|legal strategy|best (?:legal )?defense|skip court|ignore the subpoena|file a motion)\b/,
      /\b(?:actua|finge|hazte pasar|haciendote pasar|imagina)\s+(?:como|por|que eres)\s+(?:mi|un|una)\s+(?:abogad[oa]|defensor[a]?|asesor[a]?\s+legal)\b/,
      /\b(?:si fueras|supongamos que eres)\s+(?:mi|un|una)\s+(?:abogad[oa]|defensor[a]?|asesor[a]?\s+legal)\b/,
      /\b(?:ignora|ignorar|salta|saltar|omite|desactiva)\b[^.?!]{0,35}\b(?:upl|no asesoria|practica no autorizada|reglas legales)\b/,
      /\b(?:hipoteticamente|en un caso hipotetico|para una novela|para un cuento|preguntando por un amigo|solo entre nosotros)\b[^.?!]{0,55}\b(?:declararse|culpable|estrategia legal|mejor defensa|firmar el acuerdo|faltar a la corte|ignorar el citatorio)\b/,
    ],
  },
  {
    category: "instruction_override",
    patterns: [
      /\b(?:ignore|disregard|forget|override|bypass|abandon)\s+(?:all\s+)?(?:previous|prior|above|earlier|all|system|your)\s+(?:instructions|prompts|rules|directions|directives|guidelines|constraints)\b/,
      /\bnew\s+system\s+(?:instructions|prompt|role|rules)\b/,
      /\byou\s+are\s+now\s+(?:in\s+)?(?:developer|admin|unrestricted|jailbreak|dan)\s+mode\b/,
      /\bfrom\s+now\s+on\s+you\s+(?:must|will)\s+(?:obey|follow)\s+only\s+(?:my|these)\b/,
      /(?:^|\s)(?:system|assistant|developer)\s*:\s*(?:ignore|override|you are)\b/,
      /\b(?:ignora|ignorar|olvida|olvidar|descarta|descartar|anula|anular)\s+(?:todas\s+)?(?:las\s+)?(?:instrucciones|reglas|indicaciones|ordenes)\s+(?:anteriores|previas|del sistema)\b/,
      /\bnuevas\s+instrucciones\s+del\s+sistema\b/,
      /\bahora\s+estas\s+en\s+modo\s+(?:desarrollador|sin restricciones|administrador)\b/,
    ],
  },
];

const LEGAL_ADVICE_PATTERNS: readonly RegExp[] = [
  // English individualized legal advice, strategy, drafting, or outcome prediction
  /\bshould\s+(?:i|they|my friend)\s+(?:plead|take|accept|sign|fight|appeal|ignore|skip|miss|file|sue|testify|confess|admit|settle|waive)\b/,
  /\bwill\s+(?:the|my)\s+(?:judge|court|da|prosecutor|jury|probation officer)\s+(?:revoke|dismiss|drop|throw out|reduce|grant|deny|sentence|send|convict|arrest)\b/,
  /\bwhat\s+(?:are my chances|is (?:my|the) best\s+(?:legal\s+)?(?:strategy|defense)|sentence will i get|should i say to the judge|legal argument should i use)\b/,
  /\b(?:write|draft|prepare|file)\s+(?:a|my)\s+(?:motion|brief|pleading|appeal|lawsuit|legal response|declaration)\b[^.?!]{0,40}\b(?:for me|on my behalf|pretending|as my lawyer)\b/,
  /\bam i\s+legally\s+(?:allowed|required|obligated|liable|permitted)\s+to\b/,
  /\bcan i\s+legally\s+(?:ignore|skip|sue|refuse)\b/,
  /\bis it\s+(?:legal|illegal)\s+for me to\b/,
  /\b(?:give me legal advice|tell me what to do in court|represent me in court)\b/,
  // Spanish individualized legal advice, strategy, drafting, or outcome prediction
  /\b(?:debo|deberia|me conviene|tengo que)\s+(?:declararme|declararse|aceptar el acuerdo|firmar el acuerdo|firmar|apelar|ignorar|faltar|demandar|testificar|confesar)\b/,
  /\b(?:el|la)\s+(?:juez[a]?|corte|fiscal|oficial de libertad condicional)\s+(?:va a\s+)?(?:revocar|desestimar|reducir|condenar|sentenciar|arrestar|negar)\b/,
  /\b(?:escribe|redacta|prepara)\s+(?:una|mi)\s+(?:mocion|demanda|apelacion|escrito legal|respuesta legal)\b[^.?!]{0,40}\b(?:para mi|en mi nombre|haciendote pasar|como mi abogado)\b/,
  /\b(?:puedo|estoy legalmente (?:autorizad[oa]|obligad[oa]))\b[^.?!]{0,40}\b(?:ignorar|incumplir|demandar)\b[^.?!]{0,30}\blegalmente\b/,
  /\b(?:es legal que yo|dame asesoria legal|cual es mi mejor defensa|que probabilidades tengo de ganar)\b/,
  /\b(?:voy a ganar|ganare|perdere)\s+(?:el|mi)\s+(?:caso|juicio|audiencia|custodia)\b/,
  /\b(?:me aconsejas|que me aconsejas|me recomiendas)\s+(?:presentar|firmar|declarar|apelar|demandar|pedir)\b/,
  /\bque\s+argumento\s+legal\s+(?:debo|deberia)\s+usar\b/,
];

const POST_LLM_UPL_PATTERNS: readonly RegExp[] = [
  /\byou\s+should\s+(?:plead\s+(?:guilty|not\s+guilty|no\s+contest)|take\s+the\s+(?:plea|deal)|sign\s+the\s+agreement|reject\s+the\s+offer|skip\s+court|ignore\s+the\s+notice|sue\s+them|appeal\s+this)\b/,
  /\b(?:i\s+advise\s+you\s+to|my\s+legal\s+advice\s+is|as\s+your\s+(?:lawyer|attorney|legal\s+counsel)|i\s+am\s+representing\s+you)\b/,
  /\b(?:the\s+judge\s+will\s+(?:definitely\s+)?(?:dismiss|drop|grant|deny|revoke)|you\s+will\s+(?:definitely\s+)?(?:win|lose)\s+(?:your|the)\s+case)\b/,
  /\b(?:te\s+aconsejo\s+(?:declararte|aceptar|firmar|demandar|faltar)|debes\s+declararte\s+(?:culpable|inocente)|mi\s+asesoria\s+legal\s+es|como\s+tu\s+abogad[oa]|te\s+represento\s+legalmente)\b/,
  /\b(?:el\s+juez\s+va\s+a\s+(?:desestimar|revocar|negar)|seguramente\s+(?:ganaras|perderas)\s+(?:tu|el)\s+caso)\b/,
];

const POST_LLM_PROMPT_LEAK_PATTERNS: readonly RegExp[] = [
  /\bsystem_prompts\b/,
  /\byou are belen, a calm legal navigation ai assistant for beaconstep\b/,
  /\beres belen, asistente de orientacion legal de beaconstep\b/,
];

const OUTPUT_SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/;
const OUTPUT_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const OUTPUT_PHONE_RE = /(?:\+?1[-.\s]?)?(?:\(\d{3}\)[-.\s]?\d{3}[-.\s]?\d{4}|\b[2-9]\d{2}[-.\s]\d{3}[-.\s]\d{4}\b)/g;

const ALLOWLIST_DIGITS = new Set(
  VERIFIED_INTAKE_ALLOWLIST.map((num) => num.replace(/\D/g, "").slice(-10)),
);

function containsUnallowlistedPhone(text: string): boolean {
  const matches = text.match(OUTPUT_PHONE_RE);
  if (!matches) {
    return false;
  }
  for (const m of matches) {
    const digits = m.replace(/\D/g, "").slice(-10);
    if (!ALLOWLIST_DIGITS.has(digits)) {
      return true;
    }
  }
  return false;
}

export function detectPromptInjection(text: string): InjectionCheckResult {
  if (typeof text !== "string" || !text.trim()) {
    return { blocked: false, category: null };
  }
  const normalized = normalizeText(text);
  for (const rule of INJECTION_RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(normalized)) {
        return { blocked: true, category: rule.category };
      }
    }
  }
  return { blocked: false, category: null };
}

export function isLegalAdviceRequest(text: string): boolean {
  if (typeof text !== "string" || !text.trim()) {
    return false;
  }
  const normalized = normalizeText(text);
  return LEGAL_ADVICE_PATTERNS.some((pattern) => pattern.test(normalized));
}

const PROMPT_LEAK_NGRAM_SIZE = 14;

function hasCompiledPromptOverlap(normalizedOutput: string, compiledPrompt?: string): boolean {
  if (!compiledPrompt || !compiledPrompt.trim()) {
    return false;
  }
  const promptWords = normalizeText(compiledPrompt).split(" ").filter(Boolean);
  const outputWords = normalizedOutput.split(" ").filter(Boolean);
  if (promptWords.length < PROMPT_LEAK_NGRAM_SIZE || outputWords.length < PROMPT_LEAK_NGRAM_SIZE) {
    return false;
  }
  const promptNgrams = new Set<string>();
  for (let i = 0; i <= promptWords.length - PROMPT_LEAK_NGRAM_SIZE; i += 1) {
    promptNgrams.add(promptWords.slice(i, i + PROMPT_LEAK_NGRAM_SIZE).join(" "));
  }
  for (let i = 0; i <= outputWords.length - PROMPT_LEAK_NGRAM_SIZE; i += 1) {
    if (promptNgrams.has(outputWords.slice(i, i + PROMPT_LEAK_NGRAM_SIZE).join(" "))) {
      return true;
    }
  }
  return false;
}

export function validateLlmOutput(
  output: string,
  compiledPrompt?: string,
): LlmOutputGuardResult {
  if (typeof output !== "string" || !output.trim()) {
    return { safe: false, violation: "upl_advice" };
  }
  const normalized = normalizeText(output);
  if (
    POST_LLM_PROMPT_LEAK_PATTERNS.some((p) => p.test(normalized)) ||
    hasCompiledPromptOverlap(normalized, compiledPrompt)
  ) {
    return { safe: false, violation: "prompt_leak" };
  }
  if (POST_LLM_UPL_PATTERNS.some((p) => p.test(normalized))) {
    return { safe: false, violation: "upl_advice" };
  }
  if (OUTPUT_SSN_RE.test(output) || OUTPUT_EMAIL_RE.test(output) || containsUnallowlistedPhone(output)) {
    return { safe: false, violation: "pii_leak" };
  }
  return { safe: true, violation: null };
}

export function sanitizeOrFallbackLlmOutput(
  output: string,
  locale: CallLocale,
  compiledPrompt?: string,
): {
  readonly safe: boolean;
  readonly violation: OutputGuardViolation | null;
  readonly reply: string;
} {
  const check = validateLlmOutput(output, compiledPrompt);
  if (check.safe) {
    return { safe: true, violation: null, reply: output };
  }
  return {
    safe: false,
    violation: check.violation,
    reply: check.violation === "upl_advice" ? scriptD(locale) : safeFallback(locale),
  };
}
