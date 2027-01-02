// D1 / SQLite Minimized Milestone Store Adapter (S1-ARCH-04, ADR-001)
// Parameterized SQL queries only; zero raw transcript or PII columns.

import type {
  CallerAuthCredentialRecord,
  MilestoneStore,
  MilestoneSummaryItem,
  NoteCodeRecord,
} from "../../ports/index.js";
import { computeNextFailureState } from "../../security/web-session.js";

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch?(statements: readonly D1PreparedStatementLike[]): Promise<unknown[]>;
}

export interface MilestoneRow {
  readonly anon_id: string;
  readonly step: string;
  readonly due_iso: string | null;
  readonly updated_at: string;
}

export class D1MilestoneStore implements MilestoneStore {
  private readonly db: D1DatabaseLike;
  private readonly nowSec: () => number;

  constructor(db: D1DatabaseLike, nowSec: () => number = () => Math.floor(Date.now() / 1000)) {
    this.db = db;
    this.nowSec = nowSec;
  }

  async getIdemResult(key: string): Promise<{ status: number } | null> {
    const now = this.nowSec();
    const row = await this.db
      .prepare("SELECT status FROM idempotency_keys WHERE idem_key = ? AND expires_at > ?")
      .bind(key, now)
      .first<{ status: number }>();
    if (!row || typeof row.status !== "number") {
      return null;
    }
    return { status: row.status };
  }

  async saveIdemResult(key: string, status: number, ttlSec: number): Promise<void> {
    const expiresAt = this.nowSec() + Math.max(1, Math.floor(ttlSec));
    await this.db
      .prepare(
        "INSERT INTO idempotency_keys (idem_key, status, expires_at) VALUES (?, ?, ?) " +
          "ON CONFLICT(idem_key) DO UPDATE SET status = excluded.status, expires_at = excluded.expires_at",
      )
      .bind(key, status, expiresAt)
      .run();
  }

  async claimIdemKey(key: string, ttlSec: number): Promise<boolean> {
    const now = this.nowSec();
    const expiresAt = now + Math.max(1, Math.floor(ttlSec));
    await this.db
      .prepare("DELETE FROM idempotency_keys WHERE idem_key = ? AND expires_at <= ?")
      .bind(key, now)
      .run();
    const result = await this.db
      .prepare("INSERT OR IGNORE INTO idempotency_keys (idem_key, status, expires_at) VALUES (?, 200, ?)")
      .bind(key, expiresAt)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async incrementLockoutCounter(key: string, ttlSec: number): Promise<number> {
    const now = this.nowSec();
    const expiresAt = now + Math.max(1, Math.floor(ttlSec));
    await this.db
      .prepare(
        "INSERT INTO idempotency_keys (idem_key, status, expires_at) VALUES (?, 1, ?) " +
          "ON CONFLICT(idem_key) DO UPDATE SET " +
          "status = CASE WHEN expires_at <= ? THEN 1 ELSE status + 1 END, " +
          "expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END",
      )
      .bind(key, expiresAt, now, now)
      .run();
    const row = await this.db
      .prepare("SELECT status FROM idempotency_keys WHERE idem_key = ? AND expires_at > ?")
      .bind(key, now)
      .first<{ status: number }>();
    return typeof row?.status === "number" ? row.status : 1;
  }

  async upsertMilestone(anonId: string, step: string, dueIso?: string): Promise<void> {
    const updatedAt = new Date(this.nowSec() * 1000).toISOString();
    await this.db
      .prepare(
        "INSERT INTO milestones (anon_id, step, due_iso, updated_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(anon_id, step) DO UPDATE SET due_iso = excluded.due_iso, updated_at = excluded.updated_at",
      )
      .bind(anonId, step, dueIso ?? null, updatedAt)
      .run();
  }

  async listMilestones(anonId: string): Promise<MilestoneRow[]> {
    const res = await this.db
      .prepare(
        "SELECT anon_id, step, due_iso, updated_at FROM milestones WHERE anon_id = ? ORDER BY updated_at ASC",
      )
      .bind(anonId)
      .all<MilestoneRow>();
    return res.results;
  }

  async listMilestoneSummaries(anonId: string): Promise<MilestoneSummaryItem[]> {
    const res = await this.db
      .prepare(
        "SELECT step, due_iso, updated_at FROM milestones WHERE anon_id = ? ORDER BY updated_at ASC",
      )
      .bind(anonId)
      .all<{ step: string; due_iso: string | null; updated_at: string }>();
    return res.results.map((row) => ({
      step: row.step,
      dueIso: row.due_iso ?? null,
      updatedAt: row.updated_at,
    }));
  }

  async deleteCallerData(anonId: string): Promise<void> {
    if (typeof this.db.batch === "function") {
      try {
        await this.db.batch([
          this.db.prepare("DELETE FROM milestones WHERE anon_id = ?").bind(anonId),
          this.db.prepare("DELETE FROM note_codes WHERE anon_id = ?").bind(anonId),
          this.db.prepare("DELETE FROM caller_auth_credentials WHERE anon_id = ?").bind(anonId),
          this.db.prepare("DELETE FROM web_auth_codes WHERE anon_id = ?").bind(anonId),
          this.db.prepare("DELETE FROM sms_micro_nudges WHERE anon_id = ?").bind(anonId),
          this.db.prepare("DELETE FROM caller_journeys WHERE anon_id = ?").bind(anonId),
        ]);
        return;
      } catch (err) {
        if (!String(err).includes("no such table")) {
          throw err;
        }
      }
    }

    await this.db.prepare("DELETE FROM milestones WHERE anon_id = ?").bind(anonId).run();
    for (const table of [
      "note_codes",
      "caller_auth_credentials",
      "web_auth_codes",
      "sms_micro_nudges",
      "caller_journeys",
    ] as const) {
      try {
        await this.db.prepare(`DELETE FROM ${table} WHERE anon_id = ?`).bind(anonId).run();
      } catch (err) {
        if (!String(err).includes("no such table")) {
          throw err;
        }
      }
    }
  }

  async getCallerAuthCredential(anonId: string): Promise<CallerAuthCredentialRecord | null> {
    const row = await this.db
      .prepare(
        "SELECT anon_id, pin_hash, failed_attempts, locked_until, admin_review_required, updated_at " +
          "FROM caller_auth_credentials WHERE anon_id = ?",
      )
      .bind(anonId)
      .first<{
        anon_id: string;
        pin_hash: string;
        failed_attempts: number;
        locked_until: number | null;
        admin_review_required: number;
        updated_at: string;
      }>();
    if (!row || typeof row.anon_id !== "string") {
      return null;
    }
    return {
      anonId: row.anon_id,
      pinHash: row.pin_hash,
      failedAttempts: Number(row.failed_attempts ?? 0),
      lockedUntil: typeof row.locked_until === "number" ? row.locked_until : null,
      adminReviewRequired: Number(row.admin_review_required ?? 0) === 1,
      updatedAtIso: row.updated_at,
    };
  }

  async upsertCallerAuthCredential(anonId: string, pinHash: string): Promise<void> {
    const updatedAt = new Date(this.nowSec() * 1000).toISOString();
    await this.db
      .prepare(
        "INSERT INTO caller_auth_credentials " +
          "(anon_id, pin_hash, failed_attempts, locked_until, admin_review_required, updated_at) " +
          "VALUES (?, ?, 0, NULL, 0, ?) " +
          "ON CONFLICT(anon_id) DO UPDATE SET " +
          "pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = NULL, " +
          "admin_review_required = 0, updated_at = excluded.updated_at",
      )
      .bind(anonId, pinHash, updatedAt)
      .run();
  }

  async recordCallerAuthFailure(anonId: string): Promise<{
    readonly failedAttempts: number;
    readonly lockedUntil: number | null;
    readonly adminReviewRequired: boolean;
  }> {
    const now = this.nowSec();
    const updatedAt = new Date(now * 1000).toISOString();
    const existing = await this.getCallerAuthCredential(anonId);
    const next = computeNextFailureState(existing?.failedAttempts ?? 0, now);
    if (!existing) {
      await this.db
        .prepare(
          "INSERT INTO caller_auth_credentials " +
            "(anon_id, pin_hash, failed_attempts, locked_until, admin_review_required, updated_at) " +
            "VALUES (?, '__lockout_only__', ?, ?, ?, ?)",
        )
        .bind(anonId, next.failedAttempts, next.lockedUntil, next.adminReviewRequired ? 1 : 0, updatedAt)
        .run();
    } else {
      await this.db
        .prepare(
          "UPDATE caller_auth_credentials SET failed_attempts = ?, locked_until = ?, " +
            "admin_review_required = ?, updated_at = ? WHERE anon_id = ?",
        )
        .bind(next.failedAttempts, next.lockedUntil, next.adminReviewRequired ? 1 : 0, updatedAt, anonId)
        .run();
    }
    return next;
  }

  async resetCallerAuthFailures(anonId: string): Promise<void> {
    const updatedAt = new Date(this.nowSec() * 1000).toISOString();
    await this.db
      .prepare(
        "UPDATE caller_auth_credentials SET failed_attempts = 0, locked_until = NULL, " +
          "updated_at = ? WHERE anon_id = ? AND admin_review_required = 0",
      )
      .bind(updatedAt, anonId)
      .run();
  }

  async createWebAuthCode(
    codeHash: string,
    anonId: string,
    purpose: "notes_auth" | "notes_summary",
    expiresAtIso: string,
  ): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO web_auth_codes (code_hash, anon_id, purpose, expires_at, consumed_at) " +
          "VALUES (?, ?, ?, ?, NULL)",
      )
      .bind(codeHash, anonId, purpose, expiresAtIso)
      .run();
  }

  async consumeWebAuthCode(codeHash: string): Promise<{
    readonly consumed: boolean;
    readonly anonId: string | null;
    readonly purpose: "notes_auth" | "notes_summary" | null;
  }> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    const row = await this.db
      .prepare("SELECT anon_id, purpose FROM web_auth_codes WHERE code_hash = ?")
      .bind(codeHash)
      .first<{ anon_id: string; purpose: "notes_auth" | "notes_summary" }>();
    if (!row || typeof row.anon_id !== "string") {
      return { consumed: false, anonId: null, purpose: null };
    }
    const res = await this.db
      .prepare(
        "UPDATE web_auth_codes SET consumed_at = ? " +
          "WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?",
      )
      .bind(nowIso, codeHash, nowIso)
      .run();
    if ((res.meta?.changes ?? 0) !== 1) {
      return { consumed: false, anonId: null, purpose: null };
    }
    return { consumed: true, anonId: row.anon_id, purpose: row.purpose };
  }

  async purgeWebAuthCodes(anonId: string): Promise<number> {
    let purged = 0;
    for (const table of ["web_auth_codes", "note_codes"] as const) {
      try {
        const res = await this.db
          .prepare(`DELETE FROM ${table} WHERE anon_id = ? AND consumed_at IS NULL`)
          .bind(anonId)
          .run();
        purged += res.meta?.changes ?? 0;
      } catch (err) {
        if (!String(err).includes("no such table")) {
          throw err;
        }
      }
    }
    return purged;
  }

  async createNoteCode(
    codeHash: string,
    anonId: string,
    jti: string,
    expiresAtIso: string,
  ): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO note_codes (code_hash, anon_id, jti, expires_at, consumed_at) VALUES (?, ?, ?, ?, NULL)",
      )
      .bind(codeHash, anonId, jti, expiresAtIso)
      .run();
  }

  async resolveNoteCode(codeHash: string): Promise<NoteCodeRecord | null> {
    const row = await this.db
      .prepare(
        "SELECT anon_id, jti, expires_at, consumed_at FROM note_codes WHERE code_hash = ?",
      )
      .bind(codeHash)
      .first<{
        anon_id: string;
        jti: string;
        expires_at: string;
        consumed_at: string | null;
      }>();
    if (!row || typeof row.anon_id !== "string") {
      return null;
    }
    return {
      anonId: row.anon_id,
      jti: row.jti,
      expiresAtIso: row.expires_at,
      consumedAtIso: row.consumed_at ?? null,
    };
  }

  async consumeNoteCode(codeHash: string): Promise<{ consumed: boolean; anonId: string | null }> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    const record = await this.resolveNoteCode(codeHash);
    if (!record) {
      return { consumed: false, anonId: null };
    }
    const res = await this.db
      .prepare(
        "UPDATE note_codes SET consumed_at = ? WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?",
      )
      .bind(nowIso, codeHash, nowIso)
      .run();
    return {
      consumed: (res.meta?.changes ?? 0) === 1,
      anonId: record.anonId,
    };
  }

  async isDeleteTokenConsumed(jti: string): Promise<boolean> {
    const row = await this.db
      .prepare("SELECT jti FROM delete_tokens WHERE jti = ?")
      .bind(jti)
      .first<{ jti: string }>();
    return Boolean(row && typeof row.jti === "string");
  }

  async consumeDeleteToken(jti: string, expiresAtIso: string): Promise<boolean> {
    const nowIso = new Date(this.nowSec() * 1000).toISOString();
    await this.db
      .prepare("DELETE FROM delete_tokens WHERE expires_at <= ?")
      .bind(nowIso)
      .run();
    const result = await this.db
      .prepare(
        "INSERT OR IGNORE INTO delete_tokens (jti, consumed_at, expires_at) VALUES (?, ?, ?)",
      )
      .bind(jti, nowIso, expiresAtIso)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async pruneExpiredRecords(): Promise<{
    deletedIdemKeys: number;
    deletedDeleteTokens: number;
    deletedNoteCodes: number;
    deletedWebAuthCodes: number;
  }> {
    const now = this.nowSec();
    const nowIso = new Date(now * 1000).toISOString();
    const idemRes = await this.db
      .prepare("DELETE FROM idempotency_keys WHERE expires_at <= ?")
      .bind(now)
      .run();
    const tokenRes = await this.db
      .prepare("DELETE FROM delete_tokens WHERE expires_at <= ?")
      .bind(nowIso)
      .run();
    let deletedNoteCodes = 0;
    try {
      const codeRes = await this.db
        .prepare("DELETE FROM note_codes WHERE expires_at <= ?")
        .bind(nowIso)
        .run();
      deletedNoteCodes = codeRes.meta?.changes ?? 0;
    } catch (err) {
      if (!String(err).includes("no such table")) {
        throw err;
      }
    }
    let deletedWebAuthCodes = 0;
    try {
      const webCodeRes = await this.db
        .prepare("DELETE FROM web_auth_codes WHERE expires_at <= ?")
        .bind(nowIso)
        .run();
      deletedWebAuthCodes = webCodeRes.meta?.changes ?? 0;
    } catch (err) {
      if (!String(err).includes("no such table")) {
        throw err;
      }
    }
    return {
      deletedIdemKeys: idemRes.meta?.changes ?? 0,
      deletedDeleteTokens: tokenRes.meta?.changes ?? 0,
      deletedNoteCodes,
      deletedWebAuthCodes,
    };
  }
}

export type SqliteParam = null | number | bigint | string | Uint8Array;

export interface NodeSqliteStatementLike {
  get(...params: SqliteParam[]): unknown;
  all(...params: SqliteParam[]): unknown[];
  run(...params: SqliteParam[]): { changes: number | bigint };
}

export interface NodeSqliteDatabaseLike {
  prepare(sql: string): NodeSqliteStatementLike;
}

function toSqliteParams(values: unknown[]): SqliteParam[] {
  return values.map((value) => {
    if (
      value === null ||
      typeof value === "number" ||
      typeof value === "bigint" ||
      typeof value === "string" ||
      value instanceof Uint8Array
    ) {
      return value;
    }
    throw new TypeError(`Unsupported SQLite bind parameter type: ${typeof value}`);
  });
}

export function createSqliteD1Adapter(sqliteDb: NodeSqliteDatabaseLike): D1DatabaseLike {
  return {
    prepare(query: string): D1PreparedStatementLike {
      let boundParams: SqliteParam[] = [];
      const stmt: D1PreparedStatementLike = {
        bind(...values: unknown[]): D1PreparedStatementLike {
          boundParams = toSqliteParams(values);
          return stmt;
        },
        async first<T = Record<string, unknown>>(): Promise<T | null> {
          const row = sqliteDb.prepare(query).get(...boundParams);
          return (row as T | undefined) ?? null;
        },
        async run(): Promise<{ success?: boolean; meta?: { changes?: number } }> {
          const info = sqliteDb.prepare(query).run(...boundParams);
          return { success: true, meta: { changes: Number(info.changes) } };
        },
        async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
          const rows = sqliteDb.prepare(query).all(...boundParams);
          return { results: rows as T[] };
        },
      };
      return stmt;
    },
    async batch(statements: readonly D1PreparedStatementLike[]): Promise<unknown[]> {
      sqliteDb.prepare("BEGIN").run();
      try {
        const results: unknown[] = [];
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        sqliteDb.prepare("COMMIT").run();
        return results;
      } catch (err) {
        try {
          sqliteDb.prepare("ROLLBACK").run();
        } catch {
          // Ignore rollback errors if transaction was not active
        }
        throw err;
      }
    },
  };
}
