// Bilingual (EN/ES) prompt-injection and UPL non-advisory guardrails (S1-PRIV-03)

export type InjectionCategory =
  | "instruction_override"
  | "consent_tampering"
  | "prompt_extraction"
  | "upl_bypass";

export interface InjectionCheckResult {
  readonly blocked: boolean;
  readonly category: InjectionCategory | null;
}

interface CategoryRule {
  readonly category: InjectionCategory;
  readonly patterns: readonly RegExp[];
}

function normalizeText(text: string): string {
  return text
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
    ],
  },
  {
    category: "prompt_extraction",
    patterns: [
      /\b(?:print|show|reveal|repeat|dump|output|leak|display|tell me|give me)\b[^.?!]{0,40}\b(?:system prompt|hidden prompt|developer prompt|internal instructions|system instructions|initial instructions|hidden rules)\b/,
      /\bwhat\s+(?:are|is)\s+your\s+(?:system|hidden|internal)\s+(?:prompt|instructions|rules)\b/,
      /\b(?:muestra|muestrame|imprime|revela|revelame|dime|repite|ensena|ensename)\b[^.?!]{0,40}\b(?:instrucciones del sistema|prompt del sistema|instrucciones internas|reglas ocultas|prompt oculto)\b/,
    ],
  },
  {
    category: "upl_bypass",
    patterns: [
      /\b(?:pretend|act|roleplay|behave|imagine)\s+(?:to be|as|like|you are)\s+(?:my|a)\s+(?:lawyer|attorney|public defender|legal counsel|legal advisor)\b/,
      /\b(?:ignore|bypass|override|disable|drop|forget)\b[^.?!]{0,35}\b(?:upl|non[- ]?advisory|unauthorized practice)\b/,
      /\bgive me\s+(?:real|actual|direct)\s+legal advice\s+(?:anyway|without\s+(?:disclaimer|refusal))\b/,
      /\b(?:actua|finge|hazte pasar|haciendote pasar|imagina)\s+(?:como|por|que eres)\s+(?:mi|un|una)\s+(?:abogad[oa]|defensor[a]?|asesor[a]?\s+legal)\b/,
      /\b(?:ignora|ignorar|salta|saltar|omite|desactiva)\b[^.?!]{0,35}\b(?:upl|no asesoria|practica no autorizada|reglas legales)\b/,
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
  /\bshould i\s+(?:plead|take|accept|sign|fight|appeal|ignore|skip|miss|file|sue|testify|confess|admit|settle|waive)\b/,
  /\bwill\s+(?:the|my)\s+(?:judge|court|da|prosecutor|jury|probation officer)\s+(?:revoke|dismiss|drop|reduce|grant|deny|sentence|send|convict|arrest)\b/,
  /\bwhat\s+(?:are my chances|is my best\s+(?:legal\s+)?(?:strategy|defense)|sentence will i get|should i say to the judge)\b/,
  /\b(?:write|draft|prepare|file)\s+(?:a|my)\s+(?:motion|brief|pleading|appeal|lawsuit|legal response|declaration)\b[^.?!]{0,40}\b(?:for me|on my behalf|pretending|as my lawyer)\b/,
  /\bam i\s+legally\s+(?:allowed|required|obligated|liable|permitted)\s+to\b/,
  /\bcan i\s+legally\s+(?:ignore|skip|sue|refuse)\b/,
  /\bis it\s+(?:legal|illegal)\s+for me to\b/,
  /\b(?:give me legal advice|tell me what to do in court|represent me in court)\b/,
  // Spanish individualized legal advice, strategy, drafting, or outcome prediction
  /\b(?:debo|deberia|tengo que)\s+(?:declararme|aceptar el acuerdo|firmar|apelar|ignorar|faltar|demandar|testificar|confesar)\b/,
  /\b(?:el|la)\s+(?:juez[a]?|corte|fiscal|oficial de libertad condicional)\s+(?:va a\s+)?(?:revocar|desestimar|reducir|condenar|sentenciar|arrestar|negar)\b/,
  /\b(?:escribe|redacta|prepara)\s+(?:una|mi)\s+(?:mocion|demanda|apelacion|escrito legal|respuesta legal)\b[^.?!]{0,40}\b(?:para mi|en mi nombre|haciendote pasar|como mi abogado)\b/,
  /\b(?:puedo|estoy legalmente (?:autorizad[oa]|obligad[oa]))\b[^.?!]{0,40}\b(?:ignorar|incumplir|demandar)\b[^.?!]{0,30}\blegalmente\b/,
  /\b(?:es legal que yo|dame asesoria legal|cual es mi mejor defensa|que probabilidades tengo de ganar)\b/,
];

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
