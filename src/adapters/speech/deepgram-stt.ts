// BeaconStep Thin Deepgram STT Adapter (S1-VOICE-04)
// Zero vendor SDK imports; enforces Model Improvement Program opt-out at startup.

import type { CallLocale, RetentionTier, SttAdapter } from "../../ports/index.js";

export const SPEECH_TUNING = {
  endpointingMs: 450,
  bargeInDebounceMs: 250,
} as const;

export const LOOKUP_ACKNOWLEDGMENTS: Readonly<Record<CallLocale, string>> = {
  "en-US": "One moment while I check those general steps for you.",
  "es-US": "Un momento mientras reviso esos pasos generales para usted.",
} as const;

export interface DeepgramSttOptions {
  readonly apiKey: string;
  readonly mipOptOut: boolean;
  readonly telemetryEnabled?: boolean;
  readonly model?: string;
  readonly endpointingMs?: number;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
}

interface DeepgramResponseShape {
  readonly results?: {
    readonly channels?: ReadonlyArray<{
      readonly alternatives?: ReadonlyArray<{
        readonly transcript?: string;
      }>;
    }>;
  };
}

export class DeepgramSttAdapter implements SttAdapter {
  public readonly retention: RetentionTier = "redacted_non_zdr";
  public readonly mipOptOut = true as const;
  public readonly telemetryEnabled = false as const;
  public readonly endpointingMs: number;

  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: DeepgramSttOptions) {
    if (options.mipOptOut !== true) {
      throw new Error(
        "DeepgramSttAdapter startup blocked: mipOptOut must be explicitly true (Model Improvement Program opt-out required).",
      );
    }
    if (options.telemetryEnabled === true) {
      throw new Error("DeepgramSttAdapter startup blocked: telemetryEnabled must be false.");
    }
    if (!options.apiKey || options.apiKey.trim().length === 0) {
      throw new Error("DeepgramSttAdapter requires a non-empty apiKey.");
    }

    this.apiKey = options.apiKey;
    this.model = options.model ?? "nova-2";
    this.endpointingMs = options.endpointingMs ?? SPEECH_TUNING.endpointingMs;
    this.baseUrl = options.baseUrl ?? "https://api.deepgram.com/v1/listen";
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async transcribe(pcm: Uint8Array, locale: CallLocale, timeoutMs: number): Promise<string> {
    const url = new URL(this.baseUrl);
    url.searchParams.set("model", this.model);
    url.searchParams.set("language", locale);
    url.searchParams.set("smart_format", "true");
    url.searchParams.set("endpointing", String(this.endpointingMs));
    url.searchParams.set("mip_opt_out", "true");
    url.searchParams.set("encoding", "linear16");
    url.searchParams.set("sample_rate", "8000");

    const fetchFn = this.fetchImpl;
    const response = await fetchFn(url.toString(), {
      method: "POST",
      headers: {
        Authorization: `Token ${this.apiKey}`,
        "Content-Type": "audio/raw",
      },
      body: new Uint8Array(pcm),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Deepgram STT failed with HTTP ${response.status}`);
    }

    const payload = (await response.json()) as DeepgramResponseShape;
    const transcript = payload.results?.channels?.[0]?.alternatives?.[0]?.transcript;
    return typeof transcript === "string" ? transcript.trim() : "";
  }
}
