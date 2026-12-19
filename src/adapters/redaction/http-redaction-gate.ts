// Fail-closed HTTP RedactionGate adapter for the dedicated Presidio + spaCy service (S1-PRIV-02)

import type { CallLocale, RedactionGate, RedactionResult } from "../../ports/index.js";

export const MAX_REDACTION_SLA_MS = 400;
const DEFAULT_FAILURE_THRESHOLD = 3;
const DEFAULT_COOLDOWN_MS = 30_000;

export interface HttpRedactionGateOptions {
  readonly endpointUrl: string;
  readonly authToken: string;
  readonly fetchImpl?: typeof fetch;
  readonly failureThreshold?: number;
  readonly cooldownMs?: number;
  readonly now?: () => number;
}

export interface HttpRedactionGate extends RedactionGate {
  isOpen(): boolean;
  reset(): void;
}

interface RawRedactResponse {
  readonly text?: unknown;
  readonly entity_count?: unknown;
}

function resolveRedactEndpoint(endpointUrl: string): string | null {
  const trimmed = endpointUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    parsed.pathname = cleanPath.endsWith("/v1/redact") ? cleanPath : `${cleanPath}/v1/redact`;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isTimeoutFailure(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) {
    return true;
  }
  if (error instanceof Error) {
    return error.name === "TimeoutError" || error.name === "AbortError";
  }
  return false;
}

function parseValidRedactPayload(body: unknown): { text: string; entityCount: number } | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const candidate = body as RawRedactResponse;
  if (typeof candidate.text !== "string") {
    return null;
  }
  if (
    typeof candidate.entity_count !== "number" ||
    !Number.isInteger(candidate.entity_count) ||
    candidate.entity_count < 0
  ) {
    return null;
  }
  return { text: candidate.text, entityCount: candidate.entity_count };
}

export function createHttpRedactionGate(options: HttpRedactionGateOptions): HttpRedactionGate {
  const resolvedUrl = resolveRedactEndpoint(options.endpointUrl);
  const authToken = typeof options.authToken === "string" ? options.authToken.trim() : "";
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const failureThreshold = Math.max(1, Math.floor(options.failureThreshold ?? DEFAULT_FAILURE_THRESHOLD));
  const cooldownMs = Math.max(1, Math.floor(options.cooldownMs ?? DEFAULT_COOLDOWN_MS));
  const now = options.now ?? Date.now;

  let consecutiveFailures = 0;
  let openedAtMs: number | null = null;

  function isOpen(): boolean {
    if (openedAtMs === null) {
      return false;
    }
    return now() - openedAtMs < cooldownMs;
  }

  function recordSuccess(): void {
    consecutiveFailures = 0;
    openedAtMs = null;
  }

  function recordFailure(): void {
    consecutiveFailures += 1;
    if (consecutiveFailures >= failureThreshold) {
      openedAtMs = now();
    }
  }

  function reset(): void {
    consecutiveFailures = 0;
    openedAtMs = null;
  }

  async function redact(
    raw: string,
    timeoutMs: number,
    locale: CallLocale = "en-US",
  ): Promise<RedactionResult> {
    if (!resolvedUrl || !authToken || typeof fetchFn !== "function") {
      return { ok: false, reason: "error" };
    }
    if (isOpen()) {
      return { ok: false, reason: "error" };
    }
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      recordFailure();
      return { ok: false, reason: "timeout" };
    }

    const effectiveTimeoutMs = Math.min(timeoutMs, MAX_REDACTION_SLA_MS);
    const signal = AbortSignal.timeout(effectiveTimeoutMs);

    try {
      const response = await fetchFn(resolvedUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Redactor-Token": authToken,
        },
        body: JSON.stringify({ text: raw, locale }),
        signal,
      });

      if (response.status !== 200) {
        recordFailure();
        return { ok: false, reason: "error" };
      }

      const jsonBody: unknown = await response.json();
      const parsed = parseValidRedactPayload(jsonBody);
      if (!parsed) {
        recordFailure();
        return { ok: false, reason: "error" };
      }

      recordSuccess();
      return { ok: true, text: parsed.text, entityCount: parsed.entityCount };
    } catch (error: unknown) {
      recordFailure();
      if (isTimeoutFailure(error, signal)) {
        return { ok: false, reason: "timeout" };
      }
      return { ok: false, reason: "error" };
    }
  }

  return { redact, isOpen, reset };
}
