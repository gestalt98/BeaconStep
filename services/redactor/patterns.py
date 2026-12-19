"""Deterministic regex recognizers and entity taxonomy for BeaconStep RedactionGate."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List, Pattern, Sequence, Tuple

ENTITY_TAXONOMY: Tuple[str, ...] = (
    "PERSON_NAME",
    "OFFICER_NAME",
    "DOB",
    "SSN",
    "PHONE_NUMBER",
    "EMAIL_ADDRESS",
    "COURT_CASE_NUMBER",
    "GOV_ID_NUMBER",
    "FINANCIAL_ACCOUNT",
    "STREET_OR_SHELTER_ADDRESS",
)

_CAP_WORD = r"[A-Z\u00C0-\u00DD][a-z\u00E0-\u00FF]+"
_NAME_SEQ = rf"{_CAP_WORD}(?:\s+{_CAP_WORD}){{0,2}}"
_STREET_TOKEN = (
    r"(?!(?i:and|or|at|on|in|for|to|my|is|from|with)\b)"
    r"(?:[A-Za-z'.-]+|\d+(?:st|nd|rd|th))"
)


@dataclass(frozen=True)
class EntitySpan:
    """Detected PII span with half-open character offsets [start, end)."""

    start: int
    end: int
    entity_type: str
    score: float = 0.95


@dataclass(frozen=True)
class PatternSpec:
    """Compiled deterministic PII recognizer specification."""

    entity_type: str
    pattern: Pattern[str]
    span_group: int = 0
    score: float = 0.95


DETERMINISTIC_PATTERNS: Tuple[PatternSpec, ...] = (
    PatternSpec("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    PatternSpec(
        "SSN",
        re.compile(
            r"(?i:\b(?:SSN|social\s+security(?:\s+number)?|seguro\s+social)\s*[:#-]?\s*)"
            r"(\d{3}[-\s]?\d{2}[-\s]?\d{4}|\d{9})\b"
        ),
        span_group=1,
    ),
    PatternSpec("EMAIL_ADDRESS", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    PatternSpec(
        "PHONE_NUMBER",
        re.compile(
            r"(?:\+?1[-.\s]?)?"
            r"(?:\(\d{3}\)[-.\s]?\d{3}[-.\s]?\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b|\b707\d{7}\b)"
        ),
    ),
    PatternSpec(
        "DOB",
        re.compile(
            r"(?i:\b(?:DOB|D\.O\.B\.|date\s+of\s+birth|birth\s*date|birthday(?:\s+is)?|"
            r"born(?:\s+on)?|fecha\s+de\s+nacimiento|nacid[oa](?:\s+el)?)\s*[:#-]?\s*)"
            r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|"
            r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|"
            r"Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
            r"\s+\d{1,2},?\s+\d{2,4})\b"
        ),
        span_group=1,
    ),
    PatternSpec(
        "COURT_CASE_NUMBER",
        re.compile(r"\b(?:SCR|MCV|SCV|SPR|SFL|MCR|TRF|CR|CV|FL|JV|PR)[-\s]?\d{4,8}(?:-\d{1,5})?\b"),
    ),
    PatternSpec(
        "COURT_CASE_NUMBER",
        re.compile(
            r"(?i:\b(?:case|docket|expediente|caso)\s*(?:number|no\.?|num\.?|#)\s*[:#-]?\s*)"
            r"((?=[A-Za-z0-9/-]*\d)[A-Za-z0-9][A-Za-z0-9/-]{3,18})\b"
        ),
        span_group=1,
    ),
    PatternSpec(
        "GOV_ID_NUMBER",
        re.compile(r"(?i:\bCDCR\s*(?:number|no\.?|#|ID)?\s*[:#-]?\s*)([A-Za-z]{1,2}\d{4,6})\b"),
        span_group=1,
    ),
    PatternSpec(
        "GOV_ID_NUMBER",
        re.compile(
            r"(?i:\b(?:booking|inmate|jail|JID|CII)\s*(?:number|no\.?|#|ID)?\s*[:#-]?\s*)"
            r"((?=[A-Za-z0-9-]*\d)[A-Za-z0-9-]{4,16})\b"
        ),
        span_group=1,
    ),
    PatternSpec(
        "GOV_ID_NUMBER",
        re.compile(
            r"(?i:\b(?:DL|driver'?s?\s+licen[cs]e|state\s+ID|gov(?:ernment)?\s+ID|"
            r"passport|A-?number|licencia)\s*(?:number|no\.?|#)?\s*[:#-]?\s*)"
            r"([A-Za-z]?\d{6,9})\b"
        ),
        span_group=1,
    ),
    PatternSpec(
        "FINANCIAL_ACCOUNT",
        re.compile(r"\b(?:\d{4}[-\s]?){3}\d{3,4}\b|\b\d{4}[-\s]\d{6}[-\s]\d{5}\b"),
    ),
    PatternSpec(
        "FINANCIAL_ACCOUNT",
        re.compile(
            r"(?i:\b(?:routing|ABA|account|acct|checking|savings|bank|"
            r"cuenta(?:\s+bancaria)?)\s*(?:number|no\.?|#)?\s*[:#-]?\s*)(\d{6,17})\b"
        ),
        span_group=1,
    ),
    PatternSpec(
        "STREET_OR_SHELTER_ADDRESS",
        re.compile(
            r"(?i)\b(?:Sam(?:uel\s+L\.?)?\s+Jones\s+Hall|Los\s+Guilicos\s+Village|"
            r"Mickey\s+Zane\s+Place|Catholic\s+Charities\s+Family\s+Support\s+Center|"
            r"Family\s+Support\s+Center|Sloan\s+House|Mary\s+Isaak\s+Center|"
            r"Redwood\s+Gospel\s+Mission|Sonoma\s+Overnight\s+Support)\b"
        ),
    ),
    PatternSpec(
        "STREET_OR_SHELTER_ADDRESS",
        re.compile(
            rf"\b\d{{1,6}}\s+(?:[NSEW]\.?\s+)?(?:{_STREET_TOKEN}\s+){{1,4}}"
            r"(?i:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|"
            r"Lane|Ln\.?|Court|Ct\.?|Way|Place|Pl\.?|Circle|Cir\.?|Terrace|Ter\.?|"
            r"Parkway|Pkwy\.?|Highway|Hwy\.?|Trail|Trl\.?)"
            r"(?:\s*,?\s*(?i:Apt|Apartment|Unit|Suite|Ste|Room|Rm|Lot|Space|#)\.?\s*[A-Za-z0-9-]+)?\b"
        ),
    ),
    PatternSpec("STREET_OR_SHELTER_ADDRESS", re.compile(r"(?i)\bP\.?\s*O\.?\s*Box\s+\d+\b")),
    PatternSpec(
        "OFFICER_NAME",
        re.compile(
            rf"(?i:\b(?:probation|parole)\s+(?:officer|agent)|"
            rf"oficial\s+de\s+libertad\s+condicional)\s+({_NAME_SEQ})\b"
        ),
        span_group=1,
    ),
    PatternSpec("OFFICER_NAME", re.compile(rf"\b(?:PO|P\.O\.|Officer|Oficial)\s+(?!Box\b)({_NAME_SEQ})\b"), span_group=1),
    PatternSpec("PERSON_NAME", re.compile(rf"\b(?:Mr|Mrs|Ms|Mx|Dr|Sr|Sra|Srta)\.?\s+({_NAME_SEQ})\b"), span_group=1),
    PatternSpec(
        "PERSON_NAME",
        re.compile(
            rf"(?i:\b(?:my\s+name\s+is|name\s+is|this\s+is|i\s+am|i'm|call\s+me|"
            rf"me\s+llamo|mi\s+nombre\s+es|soy)\s+)({_NAME_SEQ})\b"
        ),
        span_group=1,
    ),
)


def find_deterministic_spans(text: str) -> List[EntitySpan]:
    """Run all deterministic regex recognizers against raw text."""
    spans: List[EntitySpan] = []
    for spec in DETERMINISTIC_PATTERNS:
        for match in spec.pattern.finditer(text):
            start, end = match.span(spec.span_group)
            if end > start:
                spans.append(EntitySpan(start=start, end=end, entity_type=spec.entity_type, score=spec.score))
    return spans


def merge_spans(spans: Sequence[EntitySpan]) -> List[EntitySpan]:
    """Merge overlapping spans conservatively so zero partial PII leaks."""
    if not spans:
        return []
    ordered = sorted(spans, key=lambda s: (s.start, -(s.end - s.start), -s.score))
    merged: List[EntitySpan] = [ordered[0]]
    for current in ordered[1:]:
        prev = merged[-1]
        if current.start < prev.end:
            merged[-1] = EntitySpan(
                start=prev.start,
                end=max(prev.end, current.end),
                entity_type=prev.entity_type if (prev.end - prev.start) >= (current.end - current.start) else current.entity_type,
                score=max(prev.score, current.score),
            )
        else:
            merged.append(current)
    return merged
