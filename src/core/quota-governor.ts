// Free-tier QuotaGovernor (S1-LEAD-02, Ruling 1)
// Enforces 50% warning, 80% compact static mode warning, and 95% hard stop.

export type QuotaAlertLevel = "normal" | "warning_50" | "compact_80" | "hard_stop_95";

export interface QuotaAlertEvent {
  readonly service: string;
  readonly level: QuotaAlertLevel;
  readonly used: number;
  readonly limit: number;
  readonly pct: number;
}

export class QuotaExceededError extends Error {
  readonly service: string;
  readonly pct: number;

  constructor(service: string, pct: number) {
    super(`Quota hard stop reached for ${service} (${pct.toFixed(1)}% >= 95%)`);
    this.name = "QuotaExceededError";
    this.service = service;
    this.pct = pct;
  }
}

export interface QuotaGovernorOptions {
  readonly service: string;
  readonly dailyLimit: number;
  readonly warningPct?: number;
  readonly compactPct?: number;
  readonly hardStopPct?: number;
  readonly initialUsed?: number;
  readonly onAlert?: (event: QuotaAlertEvent) => void;
}

export interface QuotaGovernor {
  readonly service: string;
  getUsed(): number;
  getPct(): number;
  getLevel(): QuotaAlertLevel;
  isCompactMode(): boolean;
  consume(units?: number): QuotaAlertLevel;
  reset(): void;
}

export function createQuotaGovernor(options: QuotaGovernorOptions): QuotaGovernor {
  if (!Number.isFinite(options.dailyLimit) || options.dailyLimit <= 0) {
    throw new Error("QuotaGovernor requires a positive finite dailyLimit");
  }
  const warningPct = options.warningPct ?? 50;
  const compactPct = options.compactPct ?? 80;
  const hardStopPct = options.hardStopPct ?? 95;

  let used = Math.max(0, options.initialUsed ?? 0);
  let lastNotifiedLevel: QuotaAlertLevel = "normal";

  function computeLevel(pct: number): QuotaAlertLevel {
    if (pct >= hardStopPct) {
      return "hard_stop_95";
    }
    if (pct >= compactPct) {
      return "compact_80";
    }
    if (pct >= warningPct) {
      return "warning_50";
    }
    return "normal";
  }

  return {
    service: options.service,

    getUsed(): number {
      return used;
    },

    getPct(): number {
      return (used / options.dailyLimit) * 100;
    },

    getLevel(): QuotaAlertLevel {
      return computeLevel((used / options.dailyLimit) * 100);
    },

    isCompactMode(): boolean {
      return (used / options.dailyLimit) * 100 >= compactPct;
    },

    consume(units = 1): QuotaAlertLevel {
      if (!Number.isFinite(units) || units <= 0) {
        throw new Error("Quota units must be positive");
      }
      const currentPct = (used / options.dailyLimit) * 100;
      if (currentPct >= hardStopPct) {
        options.onAlert?.({
          service: options.service,
          level: "hard_stop_95",
          used,
          limit: options.dailyLimit,
          pct: currentPct,
        });
        throw new QuotaExceededError(options.service, currentPct);
      }

      const nextUsed = used + units;
      const nextPct = (nextUsed / options.dailyLimit) * 100;
      if (nextPct >= hardStopPct) {
        used = nextUsed;
        lastNotifiedLevel = "hard_stop_95";
        options.onAlert?.({
          service: options.service,
          level: "hard_stop_95",
          used,
          limit: options.dailyLimit,
          pct: nextPct,
        });
        throw new QuotaExceededError(options.service, nextPct);
      }

      used = nextUsed;
      const level = computeLevel(nextPct);
      if (level !== "normal" && level !== lastNotifiedLevel) {
        lastNotifiedLevel = level;
        options.onAlert?.({
          service: options.service,
          level,
          used,
          limit: options.dailyLimit,
          pct: nextPct,
        });
      }
      return level;
    },

    reset(): void {
      used = 0;
      lastNotifiedLevel = "normal";
    },
  };
}
