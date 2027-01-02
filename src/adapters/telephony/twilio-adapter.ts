// BeaconStep Thin Twilio / SIP / Local-DID Telephony Adapter (S1-VOICE-03, Rulings 6 & 11)
// Zero vendor SDK imports (uses standard Fetch API and node:crypto only).
// Recording is strictly forced OFF; carrierMode is manual config swap ONLY.

import type { CallLocale, TelephonyAdapter } from "../../ports/index.js";
import { verifyTwilioSignature } from "../../security/webhook-auth.js";
import { BELEN_PAUSE_RHYTHM, DTMF_MIRRORS, type DtmfAction } from "../../voice/persona.js";
import { intakeDirectory, scriptE } from "../../voice/scripts.js";

export const DEFAULT_PREWARM_TIMEOUT_MS = 30_000;

export type CarrierMode = "local_did" | "sip_trunk" | "twilio_trial";

export type WebhookSignatureVerifier = (params: {
  authToken: string;
  signatureHeader: string | null;
  url: string;
  formParams: Record<string, string>;
}) => boolean;

export interface TwilioAdapterOptions {
  readonly accountSid: string;
  readonly authToken: string;
  readonly fromNumber: string;
  readonly carrierMode?: CarrierMode;
  readonly sipFallbackUri?: string;
  readonly localDidTarget?: string;
  readonly apiBaseUrl?: string;
  readonly webhookBaseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly verifySignature?: WebhookSignatureVerifier;
}

export interface InboundTwimlOptions {
  readonly greeting: string;
  readonly locale: CallLocale;
  readonly actionUrl: string;
  readonly numDigits?: number;
  readonly timeoutSec?: number;
}

export interface TurnTwimlOptions {
  readonly text: string;
  readonly locale: CallLocale;
  readonly actionUrl?: string;
  readonly hangup?: boolean;
  readonly isDisclosure?: boolean;
  readonly numDigits?: number;
  readonly timeoutSec?: number;
  readonly speechTimeout?: string;
  readonly hints?: readonly string[];
}

export const DEFAULT_SPEECH_HINTS: readonly string[] = [
  "yes",
  "sí",
  "no",
  "agree",
  "acepto",
  "español",
  "Spanish",
  "delete my data",
  "borrar mis datos",
  "repeat",
  "repetir",
  "help",
  "ayuda",
  "text me that number",
  "send me that number",
  "envíeme ese número",
  "mándeme ese número",
] as const;

export function sanitizeSpokenText(raw: string): string {
  const normalizedLines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[-_*]{3,}$/.test(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, "")
        .replace(/^(?:[-*•+]|(?:\d+[.)]))\s+/, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`~]+/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((line) => line.length > 0);

  if (normalizedLines.length === 0) {
    return "";
  }

  return normalizedLines
    .map((line, index) => {
      if (index === normalizedLines.length - 1) {
        return line;
      }
      return /[.?!:]$/.test(line) ? line : `${line}.`;
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatBelenSsml(text: string, isDisclosure = false): string {
  // Sanitize markdown/lists to natural prose, escape XML, then inject Belen 0.90x SSML pace and pause rhythm.
  const escaped = escapeXml(sanitizeSpokenText(text));
  const withDigitPauses = escaped.replaceAll(
    "... ",
    `<break time="${BELEN_PAUSE_RHYTHM.numbersMs}ms"/> `,
  );
  const withSentencePauses = withDigitPauses.replace(
    /([.?!])\s+(?=[A-ZÁÉÍÓÚÑ¿¡0-9])/g,
    `$1 <break time="${BELEN_PAUSE_RHYTHM.sentenceMs}ms"/> `,
  );
  const trailingBreak = isDisclosure
    ? `<break time="${BELEN_PAUSE_RHYTHM.disclaimerMs}ms"/>`
    : "";
  return `<prosody rate="90%">${withSentencePauses}${trailingBreak}</prosody>`;
}

export function buildTurnTwiml(options: TurnTwimlOptions): string {
  const sayLang: CallLocale = options.locale === "es-US" ? "es-US" : "en-US";
  const voice = sayLang === "es-US" ? "Polly.Lupe-Neural" : "Polly.Joanna-Neural";
  const ssmlBody = formatBelenSsml(options.text, options.isDisclosure === true);

  // Audio recording is strictly OFF: zero <Record> tags and zero record attributes.
  if (options.hangup || !options.actionUrl) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Response>",
      `  <Say voice="${voice}" language="${sayLang}">${ssmlBody}</Say>`,
      "  <Hangup/>",
      "</Response>",
    ].join("\n");
  }

  const actionUrl = escapeXml(options.actionUrl);
  const timeoutSec = options.timeoutSec ?? 6;
  const numDigits = options.numDigits ?? 1;
  const speechTimeout = escapeXml(options.speechTimeout ?? "auto");
  const hintsAttr = escapeXml((options.hints ?? DEFAULT_SPEECH_HINTS).join(", "));

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Gather input="dtmf speech" action="${actionUrl}" method="POST" numDigits="${numDigits}" timeout="${timeoutSec}" speechTimeout="${speechTimeout}" speechModel="phone_call" bargeIn="true" language="${sayLang}" hints="${hintsAttr}">`,
    `    <Say voice="${voice}" language="${sayLang}">${ssmlBody}</Say>`,
    "  </Gather>",
    `  <Redirect method="POST">${actionUrl}</Redirect>`,
    "</Response>",
  ].join("\n");
}

export function buildPressZeroDirectoryTwiml(options: {
  readonly locale: CallLocale;
  readonly actionUrl: string;
  readonly smsEnabled?: boolean;
}): string {
  const smsCue = options.smsEnabled
    ? options.locale === "es-US"
      ? " Presione 7 para recibir el número por mensaje de texto."
      : " Press 7 to have that number texted to you."
    : "";
  const repeatPrompt =
    options.locale === "es-US"
      ? `Presione 8 para escuchar estos números de nuevo,${smsCue} o presione 9 para nuestra guía escrita en beaconstep.org/steps.`
      : `Press 8 to hear these numbers again,${smsCue} or press 9 for our written guide at beaconstep.org/steps.`;
  return buildTurnTwiml({
    text: `${intakeDirectory(options.locale)} ${repeatPrompt}`,
    locale: options.locale,
    actionUrl: options.actionUrl,
    timeoutSec: 8,
  });
}

export function buildWarmHandoffTwiml(options: {
  readonly targetE164: string;
  readonly locale: CallLocale;
  readonly actionUrl: string;
  readonly timeoutSec?: number;
}): string {
  const sayLang: CallLocale = options.locale === "es-US" ? "es-US" : "en-US";
  const voice = sayLang === "es-US" ? "Polly.Lupe-Neural" : "Polly.Joanna-Neural";
  const timeoutSec = options.timeoutSec ?? 18;
  const disclosure =
    sayLang === "es-US"
      ? "Un momento mientras intento conectarle con un coordinador del piloto de BeaconStep. No es abogado ni puede dar asesoría legal. Si nadie contesta, le leeré los números gratuitos de Legal Aid of Sonoma County."
      : "One moment while I try to connect you with a BeaconStep pilot coordinator. They are not a lawyer and cannot give legal advice. If no one answers, I will read the free Legal Aid of Sonoma County phone numbers.";
  const actionUrl = escapeXml(options.actionUrl);
  const target = escapeXml(options.targetE164.trim());
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Say voice="${voice}" language="${sayLang}">${formatBelenSsml(disclosure, true)}</Say>`,
    `  <Dial timeout="${timeoutSec}" record="do-not-record" action="${actionUrl}" method="POST">`,
    `    <Number>${target}</Number>`,
    "  </Dial>",
    "</Response>",
  ].join("\n");
}

export type PinGatherMode = "closed_pilot" | "retry" | "prompt";

export function buildPinGatherTwiml(options: {
  readonly actionUrl: string;
  readonly locale?: CallLocale;
  readonly isRetry?: boolean;
  readonly mode?: PinGatherMode;
}): string {
  const sayLang: CallLocale = options.locale === "es-US" ? "es-US" : "en-US";
  const voice = sayLang === "es-US" ? "Polly.Lupe-Neural" : "Polly.Joanna-Neural";
  const resolvedMode: PinGatherMode = options.mode ?? (options.isRetry ? "retry" : "prompt");
  const actionUrl = escapeXml(options.actionUrl);

  // Omit numDigits so Twilio accepts arbitrary-length PINs and submits on '#' (or timeout) with zero '#' bleed-through.
  // DTMF-only gather captures zero caller voice prior to PIN acceptance and disclosure (Ruling S9-1).
  if (resolvedMode === "closed_pilot") {
    const enIntro =
      "I am currently in a closed pilot and can only interact with you if you have a PIN. If you have a PIN, please enter it now followed by pound.";
    const esIntro =
      "Actualmente estoy en un piloto cerrado y solo puedo interactuar con usted si tiene un PIN. Si tiene un PIN, por favor ingréselo ahora seguido de numeral.";
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Response>",
      `  <Gather input="dtmf" finishOnKey="#" timeout="10" action="${actionUrl}" method="POST">`,
      `    <Say voice="Polly.Joanna-Neural" language="en-US">${formatBelenSsml(enIntro)}</Say>`,
      `    <Say voice="Polly.Lupe-Neural" language="es-US">${formatBelenSsml(esIntro)}</Say>`,
      "  </Gather>",
      `  <Redirect method="POST">${actionUrl}</Redirect>`,
      "</Response>",
    ].join("\n");
  }

  const prompt =
    resolvedMode === "retry"
      ? sayLang === "es-US"
        ? "No se reconoció ese PIN. Por favor intente ingresar su PIN de nuevo seguido de numeral."
        : "That PIN was not recognized. Please try entering your PIN again followed by pound."
      : sayLang === "es-US"
        ? "Por favor ingrese su PIN seguido de numeral."
        : "Please enter your PIN followed by pound.";

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Gather input="dtmf" finishOnKey="#" timeout="10" action="${actionUrl}" method="POST">`,
    `    <Say voice="${voice}" language="${sayLang}">${formatBelenSsml(prompt)}</Say>`,
    "  </Gather>",
    `  <Redirect method="POST">${actionUrl}</Redirect>`,
    "</Response>",
  ].join("\n");
}

export function buildPinRejectedHangupTwiml(locale: CallLocale = "en-US"): string {
  const text =
    locale === "es-US"
      ? "Lo siento, no pude verificar su PIN. Adiós."
      : "Sorry, I could not verify your PIN. Goodbye.";
  return buildTurnTwiml({ text, locale, hangup: true });
}

export interface StaticIvrTwimlOptions {
  readonly actionUrl: string;
  readonly digit?: string | null;
  readonly locale?: CallLocale;
  readonly prefixText?: string;
}

export interface DtmfRouteResult {
  readonly digit: string;
  readonly action: DtmfAction | "unmatched";
  readonly locale: CallLocale;
  readonly sendSmsGuide: boolean;
}

export interface PrewarmRedactorOptions {
  readonly healthzUrl: string;
  readonly authToken: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
  readonly waitUntil?: (p: Promise<unknown>) => void;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const defaultVerifyTwilioSignature: WebhookSignatureVerifier = verifyTwilioSignature;

export function routeDtmfInput(
  digit: string | undefined | null,
  currentLocale: CallLocale,
): DtmfRouteResult {
  const normalized = (digit ?? "").trim();
  if (
    normalized === "1" ||
    normalized === "2" ||
    normalized === "0" ||
    normalized === "8" ||
    normalized === "9"
  ) {
    const mirror = DTMF_MIRRORS[normalized];
    return {
      digit: normalized,
      action: mirror.action,
      locale: mirror.locale ?? currentLocale,
      sendSmsGuide: normalized === "9",
    };
  }

  return {
    digit: normalized,
    action: "unmatched",
    locale: currentLocale,
    sendSmsGuide: false,
  };
}

export function buildInboundTwiml(options: InboundTwimlOptions): string {
  const sayLang = options.locale === "es-US" ? "es-US" : "en-US";
  const voice = sayLang === "es-US" ? "Polly.Lupe-Neural" : "Polly.Joanna-Neural";
  const timeoutSec = options.timeoutSec ?? 6;
  const numDigits = options.numDigits ?? 1;
  const actionUrl = escapeXml(options.actionUrl);
  const greeting = escapeXml(options.greeting);

  // Audio recording is explicitly forced OFF: zero <Record> verb and zero record attribute.
  // Trailing <Redirect> ensures silence re-enters TurnHandler's bounded 2-retry loop.
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Gather input="dtmf speech" action="${actionUrl}" method="POST" numDigits="${numDigits}" timeout="${timeoutSec}" speechTimeout="auto" speechModel="phone_call" bargeIn="true" language="${sayLang}">`,
    `    <Say voice="${voice}" language="${sayLang}">${greeting}</Say>`,
    "  </Gather>",
    `  <Redirect method="POST">${actionUrl}</Redirect>`,
    "</Response>",
  ].join("\n");
}

export function buildStaticIvrTwiml(options: StaticIvrTwimlOptions): string {
  const actionUrl = escapeXml(options.actionUrl);
  const digit = (options.digit ?? "").trim();
  const locale: CallLocale =
    digit === "2" ? "es-US" : digit === "1" ? "en-US" : (options.locale ?? "en-US");
  const voice = locale === "es-US" ? "Polly.Lupe-Neural" : "Polly.Joanna-Neural";

  // Zero AI/LLM dependency and audio recording strictly OFF (zero <Record> tags).
  if (digit === "0") {
    const dir = escapeXml(intakeDirectory(locale));
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Response>",
      `  <Say voice="${voice}" language="${locale}">${dir}</Say>`,
      "  <Hangup/>",
      "</Response>",
    ].join("\n");
  }

  if (digit === "9") {
    const handoff = escapeXml(scriptE(locale));
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Response>",
      `  <Say voice="${voice}" language="${locale}">${handoff}</Say>`,
      "  <Hangup/>",
      "</Response>",
    ].join("\n");
  }

  if (digit === "1" || digit === "2") {
    const guidance =
      locale === "es-US"
        ? "BeaconStep comparte información legal general y listas de trámites, no asesoría legal. No grabamos esta llamada. Presione 0 para escuchar los números de Legal Aid of Sonoma County, o presione 9 para el enlace a nuestra guía escrita en beaconstep.org/steps."
        : "BeaconStep shares general legal information and paperwork checklists, not legal advice. We are not recording this call. Press 0 to hear Legal Aid of Sonoma County intake numbers, or press 9 for our written guide at beaconstep.org/steps.";
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Response>",
      `  <Gather input="dtmf" action="${actionUrl}" method="POST" numDigits="1" timeout="8">`,
      `    <Say voice="${voice}" language="${locale}">${escapeXml(guidance)}</Say>`,
      "  </Gather>",
      `  <Redirect method="POST">${actionUrl}</Redirect>`,
      "</Response>",
    ].join("\n");
  }

  const enMenu =
    "Welcome to BeaconStep. We are not recording this call, and we do not give legal advice. Press 1 for English, press 0 for Legal Aid of Sonoma County intake numbers, or press 9 for our written guide at beaconstep.org/steps.";
  const esMenu =
    "Bienvenido a BeaconStep. No grabamos esta llamada y no damos asesoría legal. Presione 2 para español, presione 0 para los números de Legal Aid of Sonoma County, o presione 9 para la guía escrita en beaconstep.org/steps.";

  const prefixSay =
    options.prefixText && options.prefixText.trim().length > 0
      ? `    <Say voice="${voice}" language="${locale}">${escapeXml(options.prefixText.trim())}</Say>`
      : null;

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Gather input="dtmf" action="${actionUrl}" method="POST" numDigits="1" timeout="8">`,
    ...(prefixSay ? [prefixSay] : []),
    `    <Say voice="Polly.Joanna-Neural" language="en-US">${escapeXml(enMenu)}</Say>`,
    `    <Say voice="Polly.Lupe-Neural" language="es-US">${escapeXml(esMenu)}</Say>`,
    "  </Gather>",
    `  <Redirect method="POST">${actionUrl}</Redirect>`,
    "</Response>",
  ].join("\n");
}

export function prewarmRedactor(options: PrewarmRedactorOptions): Promise<boolean> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PREWARM_TIMEOUT_MS;

  const pingPromise = (async (): Promise<boolean> => {
    try {
      const response = await fetchFn(options.healthzUrl, {
        method: "GET",
        headers: {
          "X-Redactor-Token": options.authToken,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      return response.ok;
    } catch {
      // Never block or drop the inbound Script A/B greeting if cold-start pre-warm fails.
      return false;
    }
  })();

  if (options.waitUntil) {
    options.waitUntil(pingPromise);
  }

  return pingPromise;
}

export class TwilioAdapter implements TelephonyAdapter {
  public readonly recordingEnabled = false as const;
  public readonly carrierMode: CarrierMode;

  private readonly accountSid: string;
  private readonly authToken: string;
  private readonly fromNumber: string;
  private readonly sipFallbackUri?: string;
  private readonly localDidTarget?: string;
  private readonly apiBaseUrl: string;
  private readonly webhookBaseUrl?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly verifySignatureFn: WebhookSignatureVerifier;
  private readonly sentIdemKeys = new Set<string>();

  constructor(options: TwilioAdapterOptions) {
    this.accountSid = options.accountSid;
    this.authToken = options.authToken;
    this.fromNumber = options.fromNumber;
    this.carrierMode = options.carrierMode ?? "twilio_trial";
    this.sipFallbackUri = options.sipFallbackUri;
    this.localDidTarget = options.localDidTarget;
    this.apiBaseUrl = (options.apiBaseUrl ?? "https://api.twilio.com/2010-04-01").replace(
      /\/+$/,
      "",
    );
    this.webhookBaseUrl = options.webhookBaseUrl;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.verifySignatureFn = options.verifySignature ?? defaultVerifyTwilioSignature;
  }

  async verifyWebhook(req: Request): Promise<boolean> {
    const signatureHeader = req.headers.get("x-twilio-signature");
    if (!signatureHeader) {
      return false;
    }

    const cloned = req.clone();
    const rawBody = await cloned.text();
    const params = new URLSearchParams(rawBody);
    const formParams: Record<string, string> = {};
    for (const [key, value] of params.entries()) {
      formParams[key] = value;
    }

    const url = this.webhookBaseUrl
      ? new URL(new URL(req.url).pathname + new URL(req.url).search, this.webhookBaseUrl).toString()
      : req.url;

    return this.verifySignatureFn({
      authToken: this.authToken,
      signatureHeader,
      url,
      formParams,
    });
  }

  buildInboundTwiml(options: InboundTwimlOptions): string {
    return buildInboundTwiml(options);
  }

  routeDtmfInput(digit: string | undefined | null, currentLocale: CallLocale): DtmfRouteResult {
    return routeDtmfInput(digit, currentLocale);
  }

  prewarmRedactor(options: PrewarmRedactorOptions): Promise<boolean> {
    return prewarmRedactor({
      ...options,
      fetchImpl: options.fetchImpl ?? this.fetchImpl,
    });
  }

  async sendSms(to: string, body: string, idemKey: string): Promise<void> {
    await this.sendSmsWithStatus(to, body, idemKey);
  }

  async sendSmsWithStatus(
    to: string,
    body: string,
    idemKey: string,
  ): Promise<"sent" | "landline_skipped" | "duplicate"> {
    if (this.sentIdemKeys.has(idemKey)) {
      return "duplicate";
    }

    const endpoint = `${this.apiBaseUrl}/Accounts/${encodeURIComponent(this.accountSid)}/Messages.json`;
    const form = new URLSearchParams({
      From: this.fromNumber,
      To: to,
      Body: body,
    });

    const fetchFn = this.fetchImpl;
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`, "utf8").toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": idemKey,
      },
      body: form.toString(),
    });

    if (!response.ok) {
      // Twilio error 21614 = "To number is not a valid mobile number" (landline caller); handle non-fatally.
      let twilioCode: number | null = null;
      try {
        const errJson = (await response.json()) as { code?: unknown };
        if (typeof errJson?.code === "number") {
          twilioCode = errJson.code;
        }
      } catch {
        twilioCode = null;
      }
      if (twilioCode === 21614) {
        this.sentIdemKeys.add(idemKey);
        return "landline_skipped";
      }
      throw new Error(`Twilio SMS dispatch failed with HTTP ${response.status}`);
    }

    this.sentIdemKeys.add(idemKey);
    return "sent";
  }

  async transferWarm(callSid: string, target: string, brief: string): Promise<void> {
    const resolvedTarget = this.resolveHandoffTarget(target);
    const dialInner =
      this.carrierMode === "sip_trunk" && resolvedTarget.startsWith("sip:")
        ? `<Sip>${escapeXml(resolvedTarget)}</Sip>`
        : `<Number>${escapeXml(resolvedTarget)}</Number>`;

    const twiml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Response>",
      `  <Say>${escapeXml(brief)}</Say>`,
      `  <Dial record="do-not-record">${dialInner}</Dial>`,
      "</Response>",
    ].join("\n");

    const endpoint = `${this.apiBaseUrl}/Accounts/${encodeURIComponent(this.accountSid)}/Calls/${encodeURIComponent(callSid)}.json`;
    const form = new URLSearchParams({ Twiml: twiml });

    const fetchFn = this.fetchImpl;
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`, "utf8").toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    if (!response.ok) {
      throw new Error(`Twilio warm transfer failed with HTTP ${response.status}`);
    }
  }

  private resolveHandoffTarget(explicitTarget: string): string {
    if (explicitTarget.trim().length > 0) {
      return explicitTarget.trim();
    }
    if (this.carrierMode === "sip_trunk" && this.sipFallbackUri) {
      return this.sipFallbackUri;
    }
    if (this.carrierMode === "local_did" && this.localDidTarget) {
      return this.localDidTarget;
    }
    return this.fromNumber;
  }
}
