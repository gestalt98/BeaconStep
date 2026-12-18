// Strictly allowlisted PII-free structured turn logger (S1-PRIV-04)

import type { TurnLog } from "../ports/index.js";

const SAFE_CID_RE = /^[A-Za-z0-9._-]{1,64}$/;

function sanitizeCid(cid: unknown): string {
  if (typeof cid === "string" && SAFE_CID_RE.test(cid)) {
    return cid;
  }
  return "none";
}

function sanitizeMs(ms: unknown): number {
  if (typeof ms === "number" && Number.isFinite(ms) && ms >= 0) {
    return Math.round(ms * 100) / 100;
  }
  return 0;
}

export function sanitizeTurnLog(entry: TurnLog): TurnLog {
  // Explicitly extract ONLY the 4 allowlisted keys so runtime extra properties
  // (e.g. rawText, transcript, phone, ssn) can never leak into logs.
  return {
    cid: sanitizeCid(entry.cid),
    stage: entry.stage,
    status: entry.status,
    ms: sanitizeMs(entry.ms),
  };
}

export function createPiiFreeLogger(
  sink?: (jsonLine: string) => void,
): (entry: TurnLog) => void {
  const writeLine = sink ?? ((line: string) => {
    process.stdout.write(`${line}\n`);
  });

  return (entry: TurnLog): void => {
    const clean = sanitizeTurnLog(entry);
    writeLine(JSON.stringify(clean));
  };
}
