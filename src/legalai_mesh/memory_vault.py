"""Local encrypted-ready persistent memory vault (episodic + semantic)."""

from __future__ import annotations

import os
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List, Optional


@dataclass(frozen=True)
class EpisodicEntry:
    """Summary of an interaction turn or milestone."""

    user_id: str
    summary: str
    emotional_state: str
    created_at: str


@dataclass(frozen=True)
class SemanticFact:
    """Structured reentry obligation or resource milestone."""

    user_id: str
    category: str
    key: str
    value: str
    updated_at: str


class MemoryVault:
    """Stores episodic and semantic reentry memory in SQLite for $0 local dev.

    Designed for drop-in migration to SQLCipher or Postgres+pgvector inside the
    Sovereign Hub VPC.
    """

    def __init__(self, db_path: str = ":memory:") -> None:
        if db_path != ":memory:":
            parent = os.path.dirname(os.path.abspath(db_path))
            if parent:
                os.makedirs(parent, exist_ok=True)
        self._conn = sqlite3.connect(db_path)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS episodic_memories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    emotional_state TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS semantic_facts (
                    user_id TEXT NOT NULL,
                    category TEXT NOT NULL,
                    fact_key TEXT NOT NULL,
                    fact_value TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, category, fact_key)
                )
                """
            )

    def add_episodic(
        self,
        user_id: str,
        summary: str,
        emotional_state: str = "neutral",
        created_at: Optional[str] = None,
    ) -> EpisodicEntry:
        """Append an episodic interaction record."""
        ts = created_at or datetime.now(timezone.utc).isoformat()
        with self._conn:
            self._conn.execute(
                """
                INSERT INTO episodic_memories (user_id, summary, emotional_state, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (user_id, summary, emotional_state, ts),
            )
        return EpisodicEntry(
            user_id=user_id,
            summary=summary,
            emotional_state=emotional_state,
            created_at=ts,
        )

    def list_episodic(self, user_id: str, limit: int = 10) -> List[EpisodicEntry]:
        """Fetch recent episodic records for a user."""
        rows = self._conn.execute(
            """
            SELECT user_id, summary, emotional_state, created_at
            FROM episodic_memories
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
        return [
            EpisodicEntry(
                user_id=row["user_id"],
                summary=row["summary"],
                emotional_state=row["emotional_state"],
                created_at=row["created_at"],
            )
            for row in rows
        ]

    def upsert_fact(
        self,
        user_id: str,
        category: str,
        key: str,
        value: str,
        updated_at: Optional[str] = None,
    ) -> SemanticFact:
        """Insert or update a structured semantic fact (court date, probation term, ID step)."""
        ts = updated_at or datetime.now(timezone.utc).isoformat()
        with self._conn:
            self._conn.execute(
                """
                INSERT INTO semantic_facts (user_id, category, fact_key, fact_value, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id, category, fact_key) DO UPDATE SET
                    fact_value = excluded.fact_value,
                    updated_at = excluded.updated_at
                """,
                (user_id, category, key, value, ts),
            )
        return SemanticFact(
            user_id=user_id,
            category=category,
            key=key,
            value=value,
            updated_at=ts,
        )

    def list_facts(self, user_id: str, category: Optional[str] = None) -> List[SemanticFact]:
        """Return stored semantic facts for a user, optionally filtered by category."""
        if category:
            rows = self._conn.execute(
                """
                SELECT user_id, category, fact_key, fact_value, updated_at
                FROM semantic_facts
                WHERE user_id = ? AND category = ?
                ORDER BY category, fact_key
                """,
                (user_id, category),
            ).fetchall()
        else:
            rows = self._conn.execute(
                """
                SELECT user_id, category, fact_key, fact_value, updated_at
                FROM semantic_facts
                WHERE user_id = ?
                ORDER BY category, fact_key
                """,
                (user_id,),
            ).fetchall()
        return [
            SemanticFact(
                user_id=row["user_id"],
                category=row["category"],
                key=row["fact_key"],
                value=row["fact_value"],
                updated_at=row["updated_at"],
            )
            for row in rows
        ]

    def close(self) -> None:
        """Close the underlying SQLite connection."""
        self._conn.close()
