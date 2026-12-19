"""Python Protocol parity for the BeaconStep RedactionGate service (S1-ARCH-02).

Maps 1:1 with TypeScript RedactionGate in src/ports/index.ts:
JSON field `entity_count` maps explicitly to TypeScript `entityCount`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol, runtime_checkable

RetentionTier = Literal["local", "zdr", "redacted_non_zdr"]

REDACTION_SLA_MS = 400
AUTH_HEADER_NAME = "X-Redactor-Token"
CORRELATION_HEADER_NAME = "X-Correlation-Id"


class ModelUnavailableError(RuntimeError):
    """Raised when spaCy NER or Presidio cannot run; must fail closed with HTTP 500."""


class RedactionProcessingError(RuntimeError):
    """Raised on low-confidence or unexpected redaction failure; must fail closed."""


@dataclass(frozen=True)
class RedactRequest:
    """Inbound payload for POST /v1/redact."""

    text: str
    locale: Literal["en-US", "es-US"] = "en-US"


@dataclass(frozen=True)
class RedactResponse:
    """Outbound payload for POST /v1/redact (never echoes raw PII)."""

    text: str
    entity_count: int


@dataclass(frozen=True)
class HealthResponse:
    """Outbound payload for GET /healthz (PII-free readiness probe)."""

    status: Literal["ok", "degraded"]
    ner_loaded: bool


@runtime_checkable
class RedactionEngine(Protocol):
    """Narrow protocol implemented by the dedicated Presidio + spaCy NER engine."""

    @property
    def ner_loaded(self) -> bool:
        """Return True only when the configured spaCy NER pipeline is loaded."""
        ...

    def redact(self, raw_text: str, locale: Literal["en-US", "es-US"] = "en-US") -> RedactResponse:
        """Strip PII into [TOKEN_n] placeholders or raise on model/runtime failure."""
        ...
