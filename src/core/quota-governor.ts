// Free-tier QuotaGovernor (S1-LEAD-02 Ruling 1, S3-ARCH-02 ADR-001 Addendum v3)
// Enforces 50% warning, 80% compact static mode warning, and 95% hard stop.

import type { QuotaStore } from "../ports/index.js";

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

export interface AsyncQuotaGovernor {
  readonly service: string;
  getUsed(): Promise<number>;
  getPct(): Promise<number>;
  getLevel(): Promise<QuotaAlertLevel>;
  isCompactMode(): Promise<boolean>;
  consume(units?: number): Promise<QuotaAlertLevel>;
}

export type AnyQuotaGovernor = QuotaGovernor | AsyncQuotaGovernor;

export interface PersistentQuotaGovernorOptions {
  readonly service: string;
  readonly dailyLimit: number;
  readonly store: QuotaStore;
  readonly warningPct?: number;
  readonly compactPct?: number;
  readonly hardStopPct?: number;
  readonly nowDate?: () => Date;
  readonly onAlert?: (event: QuotaAlertEvent) => void;
}

export function formatUtcBucketDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function createPersistentQuotaGovernor(
  options: PersistentQuotaGovernorOptions,
): AsyncQuotaGovernor {
  if (!Number.isFinite(options.dailyLimit) || options.dailyLimit <= 0) {
    throw new Error("QuotaGovernor requires a positive finite dailyLimit");
  }
  const warningPct = options.warningPct ?? 50;
  const compactPct = options.compactPct ?? 80;
  const hardStopPct = options.hardStopPct ?? 95;
  const nowDate = options.nowDate ?? (() => new Date());

  let lastNotifiedBucket = "";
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

  function currentBucket(): string {
    return formatUtcBucketDate(nowDate());
  }

  return {
    service: options.service,

    async getUsed(): Promise<number> {
      return options.store.getUsage(options.service, currentBucket());
    },

    async getPct(): Promise<number> {
      const used = await options.store.getUsage(options.service, currentBucket());
      return (used / options.dailyLimit) * 100;
    },

    async getLevel(): Promise<QuotaAlertLevel> {
      const used = await options.store.getUsage(options.service, currentBucket());
      return computeLevel((used / options.dailyLimit) * 100);
    },

    async isCompactMode(): Promise<boolean> {
      const used = await options.store.getUsage(options.service, currentBucket());
      return (used / options.dailyLimit) * 100 >= compactPct;
    },

    async consume(units = 1): Promise<QuotaAlertLevel> {
      if (!Number.isInteger(units) || units <= 0) {
        throw new Error("Quota units must be a positive integer");
      }
      const bucket = currentBucket();
      if (bucket !== lastNotifiedBucket) {
        lastNotifiedBucket = bucket;
        lastNotifiedLevel = "normal";
      }

      const currentUsed = await options.store.getUsage(options.service, bucket);
      const currentPct = (currentUsed / options.dailyLimit) * 100;
      if (currentPct >= hardStopPct) {
        lastNotifiedLevel = "hard_stop_95";
        options.onAlert?.({
          service: options.service,
          level: "hard_stop_95",
          used: currentUsed,
          limit: options.dailyLimit,
          pct: currentPct,
        });
        throw new QuotaExceededError(options.service, currentPct);
      }

      const nextUsed = await options.store.incrementUsage(options.service, bucket, units);
      const nextPct = (nextUsed / options.dailyLimit) * 100;
      if (nextPct >= hardStopPct) {
        lastNotifiedLevel = "hard_stop_95";
        options.onAlert?.({
          service: options.service,
          level: "hard_stop_95",
          used: nextUsed,
          limit: options.dailyLimit,
          pct: nextPct,
        });
        throw new QuotaExceededError(options.service, nextPct);
      }

      const level = computeLevel(nextPct);
      if (level !== "normal" && level !== lastNotifiedLevel) {
        lastNotifiedLevel = level;
        options.onAlert?.({
          service: options.service,
          level,
          used: nextUsed,
          limit: options.dailyLimit,
          pct: nextPct,
        });
      }
      return level;
    },
  };
}
