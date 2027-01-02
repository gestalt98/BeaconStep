// BeaconStep Core Adapter Ports & Shared Types (ADR-001, S1-ARCH-01)
// Zero vendor SDK imports permitted in this module.

export type RetentionTier = "local" | "zdr" | "redacted_non_zdr";

export type CallLocale = "en-US" | "es-US";

export type TurnStage = "consent" | "upl_gate" | "redaction" | "llm";

export type TurnStatus = "opt_out" | "handoff" | "fail_closed" | "ok" | "timeout";

export interface TurnLog {
  readonly cid: string;
  readonly stage: TurnStage;
  readonly status: TurnStatus;
  readonly ms: number;
}

export interface TelephonyAdapter {
  verifyWebhook(req: Request): Promise<boolean>;
  sendSms(to: string, body: string, idemKey: string): Promise<void>;
  transferWarm(callSid: string, target: string, brief: string): Promise<void>;
}

export interface SttAdapter {
  readonly retention: RetentionTier;
  transcribe(pcm: Uint8Array, locale: CallLocale, timeoutMs: number): Promise<string>;
}

export interface TtsAdapter {
  synthesize(
    text: string,
    locale: CallLocale,
    pace: 0.9 | 0.95,
    signal?: AbortSignal,
  ): Promise<Uint8Array>;
}

export type RedactionResult =
  | { readonly ok: true; readonly text: string; readonly entityCount: number }
  | { readonly ok: false; readonly reason: "timeout" | "error" };

export interface RedactionGate {
  redact(raw: string, timeoutMs: number, locale?: CallLocale): Promise<RedactionResult>;
}

export interface LlmAdapter {
  readonly retention: RetentionTier;
  generate(redactedPrompt: string, locale: CallLocale, timeoutMs: number): Promise<string>;
}

export interface DeleteCapabilityPayload {
  readonly anonId: string;
  readonly exp: number;
  readonly jti: string;
}

export interface MilestoneSummaryItem {
  readonly step: string;
  readonly dueIso: string | null;
  readonly updatedAt: string;
}

export interface NoteCodeRecord {
  readonly anonId: string;
  readonly jti: string;
  readonly expiresAtIso: string;
  readonly consumedAtIso: string | null;
}

export interface CallerAuthCredentialRecord {
  readonly anonId: string;
  readonly pinHash: string;
  readonly failedAttempts: number;
  readonly lockedUntil: number | null;
  readonly adminReviewRequired: boolean;
  readonly updatedAtIso: string;
}

export interface WebAuthCodeRecord {
  readonly anonId: string;
  readonly purpose: "notes_auth" | "notes_summary";
  readonly expiresAtIso: string;
  readonly consumedAtIso: string | null;
}

export interface MilestoneStore {
  getIdemResult(key: string): Promise<{ status: number } | null>;
  saveIdemResult(key: string, status: number, ttlSec: number): Promise<void>;
  upsertMilestone(anonId: string, step: string, dueIso?: string): Promise<void>;
  listMilestoneSummaries?(anonId: string): Promise<MilestoneSummaryItem[]>;
  deleteCallerData(anonId: string): Promise<void>;
  consumeDeleteToken?(jti: string, expiresAtIso: string): Promise<boolean>;
  isDeleteTokenConsumed?(jti: string): Promise<boolean>;
  createNoteCode?(codeHash: string, anonId: string, jti: string, expiresAtIso: string): Promise<void>;
  resolveNoteCode?(codeHash: string): Promise<NoteCodeRecord | null>;
  consumeNoteCode?(codeHash: string): Promise<{ consumed: boolean; anonId: string | null }>;
  getCallerAuthCredential?(anonId: string): Promise<CallerAuthCredentialRecord | null>;
  upsertCallerAuthCredential?(anonId: string, pinHash: string): Promise<void>;
  recordCallerAuthFailure?(anonId: string): Promise<{
    readonly failedAttempts: number;
    readonly lockedUntil: number | null;
    readonly adminReviewRequired: boolean;
  }>;
  resetCallerAuthFailures?(anonId: string): Promise<void>;
  createWebAuthCode?(
    codeHash: string,
    anonId: string,
    purpose: "notes_auth" | "notes_summary",
    expiresAtIso: string,
  ): Promise<void>;
  consumeWebAuthCode?(codeHash: string): Promise<{
    readonly consumed: boolean;
    readonly anonId: string | null;
    readonly purpose: "notes_auth" | "notes_summary" | null;
  }>;
  purgeWebAuthCodes?(anonId: string): Promise<number>;
  pruneExpiredRecords?(): Promise<{
    deletedIdemKeys: number;
    deletedDeleteTokens: number;
    deletedNoteCodes?: number;
    deletedWebAuthCodes?: number;
  }>;
}

export interface QuotaStore {
  getUsage(service: string, bucketUtcDate: string): Promise<number>;
  incrementUsage(service: string, bucketUtcDate: string, units: number): Promise<number>;
  pruneExpiredBuckets?(retainFromUtcDate: string): Promise<number>;
}

export type RecoveryJourneyKey =
  | "food"
  | "county_assistance"
  | "id_recovery"
  | "free_cell_phone"
  | "medi_cal"
  | "mental_health"
  | "housing"
  | "legal_aid"
  | "court";

export type RecoveryJourneyStatus =
  | "active"
  | "referral_sent"
  | "awaiting_followup"
  | "barrier_plan_b"
  | "completed"
  | "paused";

export interface CallerJourneyRecord {
  readonly anonId: string;
  readonly journeyKey: RecoveryJourneyKey;
  readonly currentStep: number;
  readonly status: RecoveryJourneyStatus;
  readonly barrierCount: number;
  readonly smsSlot: number | null;
  readonly locale: CallLocale;
  readonly followupOptIn: boolean;
  readonly nextFollowupAt: string | null;
  readonly updatedAt: string;
  readonly createdAt: string;
}

export interface JourneyStore {
  upsertJourneyState(params: {
    readonly anonId: string;
    readonly journeyKey: RecoveryJourneyKey;
    readonly currentStep?: number;
    readonly status?: RecoveryJourneyStatus;
    readonly locale?: CallLocale;
    readonly incrementBarrier?: boolean;
    readonly followupOptIn?: boolean;
    readonly nextFollowupAt?: string | null;
  }): Promise<CallerJourneyRecord>;
  listActiveJourneys(anonId: string): Promise<CallerJourneyRecord[]>;
  listAllJourneys?(anonId: string): Promise<CallerJourneyRecord[]>;
  deleteCallerJourneys(anonId: string): Promise<void>;
}
