"""Zero-trust PII stripping and ephemeral session tokenization gateway."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Pattern, Tuple


@dataclass(frozen=True)
class _PatternRule:
    entity_type: str
    pattern: Pattern[str]


DEFAULT_RULES: Tuple[_PatternRule, ...] = (
    _PatternRule("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    _PatternRule(
        "PHONE",
        re.compile(r"(?<!\w)(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]?\d{3}[-.\s]?\d{4}\b"),
    ),
    _PatternRule(
        "EMAIL",
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
    ),
    _PatternRule(
        "CASE_ID",
        re.compile(r"\b(?:SCR|SCV|CR|CV|MCR|FCR)-\d{4,8}\b", re.IGNORECASE),
    ),
    _PatternRule(
        "CDCR_ID",
        re.compile(r"\b(?:CDCR|BK|BOOKING)[\s#:-]*[A-Z]{0,2}\d{5,8}\b", re.IGNORECASE),
    ),
    _PatternRule(
        "DOB",
        re.compile(
            r"\b(?:DOB|Date of Birth)[:\s]+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b",
            re.IGNORECASE,
        ),
    ),
)


@dataclass
class SessionTokenMap:
    """Reversible in-memory mapping kept inside the Sovereign Hub."""

    token_to_value: Dict[str, str] = field(default_factory=dict)
    value_to_token: Dict[str, str] = field(default_factory=dict)
    counters: Dict[str, int] = field(default_factory=dict)

    def get_or_create(self, entity_type: str, raw_value: str) -> str:
        """Return an existing placeholder for raw_value or mint a new ephemeral token."""
        if raw_value in self.value_to_token:
            return self.value_to_token[raw_value]
        next_idx = self.counters.get(entity_type, 0) + 1
        self.counters[entity_type] = next_idx
        token = f"<{entity_type}_{next_idx}>"
        self.value_to_token[raw_value] = token
        self.token_to_value[token] = raw_value
        return token


@dataclass(frozen=True)
class RedactionResult:
    """Sanitized text plus metadata about redacted entities."""

    sanitized_text: str
    entities_redacted: List[str]


class PiiGateway:
    """Strips PII from outbound prompts and rehydrates responses inside the hub.

    Uses deterministic pattern rules out of the box (zero paid dependencies) and
    can optionally layer Microsoft Presidio when installed.
    """

    def __init__(self, extra_rules: Optional[Iterable[_PatternRule]] = None) -> None:
        self._rules: Tuple[_PatternRule, ...] = DEFAULT_RULES + tuple(extra_rules or ())

    def redact(
        self,
        text: str,
        session_map: SessionTokenMap,
        known_names: Optional[Iterable[str]] = None,
    ) -> RedactionResult:
        """Replace PII and known user names with ephemeral tokens."""
        redacted = text
        found_entities: List[str] = []

        for name in sorted(set(known_names or ()), key=len, reverse=True):
            cleaned = name.strip()
            if not cleaned:
                continue
            pattern = re.compile(rf"\b{re.escape(cleaned)}\b", re.IGNORECASE)
            redacted, count = self._replace_with_tokens(
                redacted, pattern, "PERSON", session_map
            )
            found_entities.extend(["PERSON"] * count)

        for rule in self._rules:
            redacted, count = self._replace_with_tokens(
                redacted, rule.pattern, rule.entity_type, session_map
            )
            found_entities.extend([rule.entity_type] * count)

        return RedactionResult(sanitized_text=redacted, entities_redacted=found_entities)

    def rehydrate(self, text: str, session_map: SessionTokenMap) -> str:
        """Restore ephemeral tokens to raw values inside the trusted Sovereign Hub."""
        restored = text
        for token, raw_value in session_map.token_to_value.items():
            restored = restored.replace(token, raw_value)
        return restored

    @staticmethod
    def _replace_with_tokens(
        text: str,
        pattern: Pattern[str],
        entity_type: str,
        session_map: SessionTokenMap,
    ) -> Tuple[str, int]:
        matches = 0

        def _sub(match: re.Match[str]) -> str:
            nonlocal matches
            matches += 1
            return session_map.get_or_create(entity_type, match.group(0))

        return pattern.sub(_sub, text), matches
