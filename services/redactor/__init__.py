"""BeaconStep dedicated Presidio + spaCy NER redaction service package."""

from services.redactor.app import (
    NerBackend,
    PresidioSpacyBackend,
    PresidioSpacyEngine,
    RedactionServiceHandler,
    create_fastapi_app,
)
from services.redactor.contracts import (
    AUTH_HEADER_NAME,
    CORRELATION_HEADER_NAME,
    REDACTION_SLA_MS,
    HealthResponse,
    ModelUnavailableError,
    RedactRequest,
    RedactResponse,
    RedactionEngine,
    RedactionProcessingError,
)
from services.redactor.patterns import (
    DETERMINISTIC_PATTERNS,
    ENTITY_TAXONOMY,
    EntitySpan,
    PatternSpec,
    find_deterministic_spans,
    merge_spans,
)

__all__ = [
    "AUTH_HEADER_NAME",
    "CORRELATION_HEADER_NAME",
    "DETERMINISTIC_PATTERNS",
    "ENTITY_TAXONOMY",
    "EntitySpan",
    "HealthResponse",
    "ModelUnavailableError",
    "NerBackend",
    "PatternSpec",
    "PresidioSpacyBackend",
    "PresidioSpacyEngine",
    "REDACTION_SLA_MS",
    "RedactRequest",
    "RedactResponse",
    "RedactionEngine",
    "RedactionProcessingError",
    "RedactionServiceHandler",
    "create_fastapi_app",
    "find_deterministic_spans",
    "merge_spans",
]
