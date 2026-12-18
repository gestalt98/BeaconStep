// BeaconStep Deterministic In-Memory Speech Stub ($0 Offline CI, S1-VOICE-04)
// Implements both SttAdapter (retention: "local") and TtsAdapter with barge-in support.

import type { CallLocale, RetentionTier, SttAdapter, TtsAdapter } from "../../ports/index.js";
import { isValidBelenPace } from "../../voice/persona.js";
import { LOOKUP_ACKNOWLEDGMENTS, SPEECH_TUNING } from "./deepgram-stt.js";

export { LOOKUP_ACKNOWLEDGMENTS, SPEECH_TUNING };

export interface LocalSpeechStubOptions {
  readonly fixedTranscript?: string;
  readonly simulatedDelayMs?: number;
}

export class LocalSpeechStub implements SttAdapter, TtsAdapter {
  public readonly retention: RetentionTier = "local";
  public readonly endpointingMs = SPEECH_TUNING.endpointingMs;
  public readonly bargeInDebounceMs = SPEECH_TUNING.bargeInDebounceMs;

  private readonly fixedTranscript?: string;
  private readonly simulatedDelayMs: number;
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  constructor(options: LocalSpeechStubOptions = {}) {
    this.fixedTranscript = options.fixedTranscript;
    this.simulatedDelayMs = options.simulatedDelayMs ?? 0;
  }

  async transcribe(pcm: Uint8Array, _locale: CallLocale, timeoutMs: number): Promise<string> {
    if (timeoutMs <= 0) {
      throw new DOMException("STT transcription timed out.", "TimeoutError");
    }

    if (this.simulatedDelayMs > 0) {
      if (this.simulatedDelayMs > timeoutMs) {
        await this.delayWithAbort(timeoutMs);
        throw new DOMException("STT transcription timed out.", "TimeoutError");
      }
      await this.delayWithAbort(this.simulatedDelayMs);
    }

    if (this.fixedTranscript !== undefined) {
      return this.fixedTranscript;
    }

    return this.decoder.decode(pcm).trim();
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

    if (this.simulatedDelayMs > 0) {
      await this.delayWithAbort(this.simulatedDelayMs, signal);
    }

    return this.encoder.encode(`[${locale}@${pace}] ${text}`);
  }

  private delayWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("TTS synthesis aborted by caller barge-in.", "AbortError"));
        return;
      }

      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);

      const onAbort = (): void => {
        clearTimeout(timer);
        reject(new DOMException("TTS synthesis aborted by caller barge-in.", "AbortError"));
      };

      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
}
