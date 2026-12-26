// D1 / SQLite Minimized Milestone Store Adapter (S1-ARCH-04, ADR-001)
// Parameterized SQL queries only; zero raw transcript or PII columns.

import type { MilestoneStore, MilestoneSummaryItem, NoteCodeRecord } from "../../ports/index.js";

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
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
    await this.db.prepare("DELETE FROM milestones WHERE anon_id = ?").bind(anonId).run();
    try {
      await this.db.prepare("DELETE FROM note_codes WHERE anon_id = ?").bind(anonId).run();
    } catch (err) {
      if (!String(err).includes("no such table")) {
        throw err;
      }
    }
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
    return {
      deletedIdemKeys: idemRes.meta?.changes ?? 0,
      deletedDeleteTokens: tokenRes.meta?.changes ?? 0,
      deletedNoteCodes,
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
  };
}
