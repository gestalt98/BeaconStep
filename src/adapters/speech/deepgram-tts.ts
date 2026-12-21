// BeaconStep Thin Deepgram TTS Adapter (S1-VOICE-04)
// Zero vendor SDK imports; enforces Belen pace lock (0.9 | 0.95) and barge-in abort.

import type { CallLocale, TtsAdapter } from "../../ports/index.js";
import { isValidBelenPace } from "../../voice/persona.js";
import { LOOKUP_ACKNOWLEDGMENTS, SPEECH_TUNING } from "./deepgram-stt.js";

export { LOOKUP_ACKNOWLEDGMENTS, SPEECH_TUNING };

export interface DeepgramTtsOptions {
  readonly apiKey: string;
  readonly mipOptOut?: boolean;
  readonly telemetryEnabled?: boolean;
  readonly voiceEn?: string;
  readonly voiceEs?: string;
  readonly baseUrl?: string;
  readonly bargeInDebounceMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export class DeepgramTtsAdapter implements TtsAdapter {
  public readonly bargeInDebounceMs: number;
  public readonly mipOptOut = true as const;
  public readonly telemetryEnabled = false as const;

  private readonly apiKey: string;
  private readonly voiceEn: string;
  private readonly voiceEs: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: DeepgramTtsOptions) {
    if (!options.apiKey || options.apiKey.trim().length === 0) {
      throw new Error("DeepgramTtsAdapter requires a non-empty apiKey.");
    }
    if (options.mipOptOut === false) {
      throw new Error(
        "DeepgramTtsAdapter requires mipOptOut=true (Deepgram Model Improvement Program opt-out).",
      );
    }
    if (options.telemetryEnabled === true) {
      throw new Error("DeepgramTtsAdapter requires telemetryEnabled=false.");
    }
    this.apiKey = options.apiKey;
    this.voiceEn = options.voiceEn ?? "aura-asteria-en";
    this.voiceEs = options.voiceEs ?? "aura-2-celeste-es";
    this.baseUrl = options.baseUrl ?? "https://api.deepgram.com/v1/speak";
    this.bargeInDebounceMs = options.bargeInDebounceMs ?? SPEECH_TUNING.bargeInDebounceMs;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async synthesize(
    text: string,
    locale: CallLocale,
    pace: 0.9 | 0.95,
    signal?: AbortSignal,
  ): Promise<Uint8Array> {
    if (!isValidBelenPace(pace)) {
      throw new RangeError(
        `Invalid Belen TTS pace "${String(pace)}": pace must be strictly 0.9 or 0.95.`,
      );
    }

    if (signal?.aborted) {
      throw new DOMException("TTS synthesis aborted by caller barge-in.", "AbortError");
    }

    const voiceModel = locale === "es-US" ? this.voiceEs : this.voiceEn;
    const url = new URL(this.baseUrl);
    url.searchParams.set("model", voiceModel);
    url.searchParams.set("encoding", "linear16");
    url.searchParams.set("sample_rate", "8000");
    url.searchParams.set("speed", String(pace));
    url.searchParams.set("mip_opt_out", "true");

    const fetchFn = this.fetchImpl;
    const response = await fetchFn(url.toString(), {
      method: "POST",
      headers: {
        Authorization: `Token ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
      signal,
    });

    if (!response.ok) {
      throw new Error(`Deepgram TTS failed with HTTP ${response.status}`);
    }

    const bytes = await response.arrayBuffer();
    return new Uint8Array(bytes);
  }
}
