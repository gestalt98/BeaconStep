// BeaconStep Thin Twilio / SIP / Local-DID Telephony Adapter (S1-VOICE-03, Rulings 6 & 11)
// Zero vendor SDK imports (uses standard Fetch API and node:crypto only).
// Recording is strictly forced OFF; carrierMode is manual config swap ONLY.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { CallLocale, TelephonyAdapter } from "../../ports/index.js";
import { DTMF_MIRRORS, type DtmfAction } from "../../voice/persona.js";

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

function defaultVerifyTwilioSignature(params: {
  authToken: string;
  signatureHeader: string | null;
  url: string;
  formParams: Record<string, string>;
}): boolean {
  const { authToken, signatureHeader, url, formParams } = params;
  if (!authToken || !signatureHeader) {
    return false;
  }

  const sortedKeys = Object.keys(formParams).sort();
  let payload = url;
  for (const key of sortedKeys) {
    payload += key + (formParams[key] ?? "");
  }

  const expected = createHmac("sha1", authToken).update(payload, "utf8").digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(signatureHeader, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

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
  const timeoutSec = options.timeoutSec ?? 6;
  const numDigits = options.numDigits ?? 1;
  const actionUrl = escapeXml(options.actionUrl);
  const greeting = escapeXml(options.greeting);

  // Audio recording is explicitly forced OFF: zero <Record> verb and zero record attribute.
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Gather input="dtmf speech" action="${actionUrl}" method="POST" numDigits="${numDigits}" timeout="${timeoutSec}" language="${sayLang}">`,
    `    <Say language="${sayLang}">${greeting}</Say>`,
    "  </Gather>",
    "</Response>",
  ].join("\n");
}

export function prewarmRedactor(options: PrewarmRedactorOptions): Promise<boolean> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 1500;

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
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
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
    if (this.sentIdemKeys.has(idemKey)) {
      return;
    }

    const endpoint = `${this.apiBaseUrl}/Accounts/${encodeURIComponent(this.accountSid)}/Messages.json`;
    const form = new URLSearchParams({
      From: this.fromNumber,
      To: to,
      Body: body,
    });

    const response = await this.fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`, "utf8").toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": idemKey,
      },
      body: form.toString(),
    });

    if (!response.ok) {
      throw new Error(`Twilio SMS dispatch failed with HTTP ${response.status}`);
    }

    this.sentIdemKeys.add(idemKey);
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

    const response = await this.fetchImpl(endpoint, {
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
