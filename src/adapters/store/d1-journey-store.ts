// BeaconStep Cloudflare D1 Recovery Journeys Store (S9-DB-01, #270)
// Zone 2 coarse enum navigation state ONLY: zero PII, zero free-text narratives,
// and zero health-provider IDs linked to anon_id (User-Held Contact Pattern).
// Zero vendor SDK imports; runs inside Cloudflare Workers Free + SQLite tests.

import type {
  CallLocale,
  CallerJourneyRecord,
  JourneyStore,
  RecoveryJourneyKey,
  RecoveryJourneyStatus,
} from "../../ports/index.js";
import type { D1DatabaseLike } from "./d1-milestone-store.js";

export const VALID_RECOVERY_JOURNEY_KEYS: readonly RecoveryJourneyKey[] = [
  "food",
  "county_assistance",
  "id_recovery",
  "free_cell_phone",
  "medi_cal",
  "mental_health",
  "housing",
  "legal_aid",
  "court",
] as const;

export const VALID_RECOVERY_JOURNEY_STATUSES: readonly RecoveryJourneyStatus[] = [
  "active",
  "referral_sent",
  "awaiting_followup",
  "barrier_plan_b",
  "completed",
  "paused",
] as const;

const JOURNEY_KEY_SET: ReadonlySet<string> = new Set(VALID_RECOVERY_JOURNEY_KEYS);
const JOURNEY_STATUS_SET: ReadonlySet<string> = new Set(VALID_RECOVERY_JOURNEY_STATUSES);

export function isValidRecoveryJourneyKey(raw: string): raw is RecoveryJourneyKey {
  return JOURNEY_KEY_SET.has(raw);
}

export function isValidRecoveryJourneyStatus(raw: string): raw is RecoveryJourneyStatus {
  return JOURNEY_STATUS_SET.has(raw);
}

interface RawJourneyRow {
  anon_id: string;
  journey_key: string;
  current_step: number;
  status: string;
  barrier_count: number;
  sms_slot: number | null;
  locale: string;
  followup_opt_in: number;
  next_followup_at: string | null;
  updated_at: string;
  created_at: string;
}

function mapRow(row: RawJourneyRow): CallerJourneyRecord | null {
  if (
    typeof row.anon_id !== "string" ||
    !isValidRecoveryJourneyKey(row.journey_key) ||
    !isValidRecoveryJourneyStatus(row.status)
  ) {
    return null;
  }
  const locale: CallLocale = row.locale === "es-US" ? "es-US" : "en-US";
  return {
    anonId: row.anon_id,
    journeyKey: row.journey_key,
    currentStep: Math.max(1, Number(row.current_step ?? 1)),
    status: row.status,
    barrierCount: Math.max(0, Number(row.barrier_count ?? 0)),
    smsSlot: typeof row.sms_slot === "number" ? row.sms_slot : null,
    locale,
    followupOptIn: Number(row.followup_opt_in ?? 0) === 1,
    nextFollowupAt: typeof row.next_followup_at === "string" ? row.next_followup_at : null,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

export class D1JourneyStore implements JourneyStore {
  constructor(
    private readonly db: D1DatabaseLike,
    private readonly nowSec: () => number = () => Math.floor(Date.now() / 1000),
  ) {}

  async upsertJourneyState(params: {
    readonly anonId: string;
    readonly journeyKey: RecoveryJourneyKey;
    readonly currentStep?: number;
    readonly status?: RecoveryJourneyStatus;
    readonly locale?: CallLocale;
    readonly incrementBarrier?: boolean;
    readonly followupOptIn?: boolean;
    readonly nextFollowupAt?: string | null;
  }): Promise<CallerJourneyRecord> {
    if (!params.anonId || params.anonId.trim().length < 8) {
      throw new Error("Invalid anonId for caller_journeys");
    }
    if (!isValidRecoveryJourneyKey(params.journeyKey)) {
      throw new Error(`Invalid journey_key: ${String(params.journeyKey)}`);
    }
    const status: RecoveryJourneyStatus = params.status ?? "active";
    if (!isValidRecoveryJourneyStatus(status)) {
      throw new Error(`Invalid journey status: ${String(status)}`);
    }
    const step = Math.max(1, Math.floor(params.currentStep ?? 1));
    const locale: CallLocale = params.locale === "es-US" ? "es-US" : "en-US";
    const nowIso = new Date(this.nowSec() * 1000).toISOString();

    const existing = await this.db
      .prepare(
        "SELECT anon_id, journey_key, current_step, status, barrier_count, sms_slot, locale, " +
          "followup_opt_in, next_followup_at, updated_at, created_at " +
          "FROM caller_journeys WHERE anon_id = ? AND journey_key = ?",
      )
      .bind(params.anonId, params.journeyKey)
      .first<RawJourneyRow>();

    if (existing) {
      const nextBarrier = params.incrementBarrier
        ? Math.max(0, Number(existing.barrier_count ?? 0)) + 1
        : Math.max(0, Number(existing.barrier_count ?? 0));
      const nextOptIn =
        params.followupOptIn !== undefined
          ? params.followupOptIn
            ? 1
            : 0
          : Number(existing.followup_opt_in ?? 0);
      const nextFollowup =
        params.nextFollowupAt !== undefined ? params.nextFollowupAt : existing.next_followup_at;

      await this.db
        .prepare(
          "UPDATE caller_journeys SET current_step = ?, status = ?, barrier_count = ?, locale = ?, " +
            "followup_opt_in = ?, next_followup_at = ?, updated_at = ? " +
            "WHERE anon_id = ? AND journey_key = ?",
        )
        .bind(
          step,
          status,
          nextBarrier,
          locale,
          nextOptIn,
          nextFollowup,
          nowIso,
          params.anonId,
          params.journeyKey,
        )
        .run();

      return {
        anonId: params.anonId,
        journeyKey: params.journeyKey,
        currentStep: step,
        status,
        barrierCount: nextBarrier,
        smsSlot: typeof existing.sms_slot === "number" ? existing.sms_slot : null,
        locale,
        followupOptIn: nextOptIn === 1,
        nextFollowupAt: typeof nextFollowup === "string" ? nextFollowup : null,
        updatedAt: nowIso,
        createdAt: existing.created_at,
      };
    }

    const usedSlotsRes = await this.db
      .prepare("SELECT sms_slot FROM caller_journeys WHERE anon_id = ? AND sms_slot IS NOT NULL")
      .bind(params.anonId)
      .all<{ sms_slot: number }>();
    const usedSlots = new Set(usedSlotsRes.results.map((r) => Number(r.sms_slot)));
    let assignedSlot: number | null = null;
    for (let slot = 1; slot <= 9; slot += 1) {
      if (!usedSlots.has(slot)) {
        assignedSlot = slot;
        break;
      }
    }

    const initialBarrier = params.incrementBarrier ? 1 : 0;
    const initialOptIn = params.followupOptIn ? 1 : 0;
    const initialFollowup = params.nextFollowupAt ?? null;

    await this.db
      .prepare(
        "INSERT INTO caller_journeys " +
          "(anon_id, journey_key, current_step, status, barrier_count, sms_slot, locale, " +
          "followup_opt_in, next_followup_at, updated_at, created_at) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        params.anonId,
        params.journeyKey,
        step,
        status,
        initialBarrier,
        assignedSlot,
        locale,
        initialOptIn,
        initialFollowup,
        nowIso,
        nowIso,
      )
      .run();

    return {
      anonId: params.anonId,
      journeyKey: params.journeyKey,
      currentStep: step,
      status,
      barrierCount: initialBarrier,
      smsSlot: assignedSlot,
      locale,
      followupOptIn: initialOptIn === 1,
      nextFollowupAt: initialFollowup,
      updatedAt: nowIso,
      createdAt: nowIso,
    };
  }

  async listActiveJourneys(anonId: string): Promise<CallerJourneyRecord[]> {
    const res = await this.db
      .prepare(
        "SELECT anon_id, journey_key, current_step, status, barrier_count, sms_slot, locale, " +
          "followup_opt_in, next_followup_at, updated_at, created_at " +
          "FROM caller_journeys WHERE anon_id = ? AND status != 'completed' " +
          "ORDER BY COALESCE(sms_slot, 99) ASC, updated_at DESC",
      )
      .bind(anonId)
      .all<RawJourneyRow>();
    const out: CallerJourneyRecord[] = [];
    for (const row of res.results) {
      const mapped = mapRow(row);
      if (mapped) {
        out.push(mapped);
      }
    }
    return out;
  }

  async listAllJourneys(anonId: string): Promise<CallerJourneyRecord[]> {
    const res = await this.db
      .prepare(
        "SELECT anon_id, journey_key, current_step, status, barrier_count, sms_slot, locale, " +
          "followup_opt_in, next_followup_at, updated_at, created_at " +
          "FROM caller_journeys WHERE anon_id = ? " +
          "ORDER BY COALESCE(sms_slot, 99) ASC, updated_at DESC",
      )
      .bind(anonId)
      .all<RawJourneyRow>();
    const out: CallerJourneyRecord[] = [];
    for (const row of res.results) {
      const mapped = mapRow(row);
      if (mapped) {
        out.push(mapped);
      }
    }
    return out;
  }

  async deleteCallerJourneys(anonId: string): Promise<void> {
    await this.db
      .prepare("DELETE FROM caller_journeys WHERE anon_id = ?")
      .bind(anonId)
      .run();
  }
}
