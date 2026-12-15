"""Unauthorized Practice of Law (UPL) and crisis-escalation guardrails."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List, Pattern, Tuple

UPL_DISCLOSURE = (
    "Note: I provide plain-English legal information and reentry organization, "
    "not legal advice or legal representation. Please verify case-specific decisions "
    "with your public defender or legal aid attorney."
)

_UPL_VIOLATION_PATTERNS: Tuple[Tuple[str, Pattern[str]], ...] = (
    (
        "representation_claim",
        re.compile(r"\b(?:i am your lawyer|as your attorney|i will represent you)\b", re.IGNORECASE),
    ),
    (
        "plea_directive",
        re.compile(r"\byou should plead (?:guilty|not guilty|no contest)\b", re.IGNORECASE),
    ),
    (
        "legal_strategy_directive",
        re.compile(r"\byou must (?:file a motion|waive your rights|reject the plea)\b", re.IGNORECASE),
    ),
)

_CRISIS_PATTERNS: Tuple[Pattern[str], ...] = (
    re.compile(r"\b(?:suicide|kill myself|end my life|self[- ]harm|overdose)\b", re.IGNORECASE),
    re.compile(r"\b(?:missed court|bench warrant|police are outside)\b", re.IGNORECASE),
)


@dataclass(frozen=True)
class UplAssessment:
    """Result of UPL and safety checks on inbound or outbound text."""

    allowed: bool
    violations: List[str]
    crisis_escalation_needed: bool
    safe_text: str


class UplGuard:
    """Enforces educational-only legal boundaries and crisis escalation."""

    def check_outbound_response(self, response_text: str, append_disclosure: bool = True) -> UplAssessment:
        """Verify model output does not cross UPL boundaries and attach disclosure."""
        violations = [
            label for label, pattern in _UPL_VIOLATION_PATTERNS if pattern.search(response_text)
        ]
        crisis_needed = any(pattern.search(response_text) for pattern in _CRISIS_PATTERNS)

        if violations:
            safe_text = (
                "I cannot advise you on legal strategy, pleas, or represent you in court. "
                "I can translate court terms into plain English and help you prepare "
                "questions for your public defender or Legal Aid attorney."
            )
            return UplAssessment(
                allowed=False,
                violations=violations,
                crisis_escalation_needed=crisis_needed,
                safe_text=f"{safe_text}\n\n{UPL_DISCLOSURE}",
            )

        final_text = response_text
        if append_disclosure and UPL_DISCLOSURE not in final_text:
            final_text = f"{final_text}\n\n{UPL_DISCLOSURE}"

        return UplAssessment(
            allowed=True,
            violations=[],
            crisis_escalation_needed=crisis_needed,
            safe_text=final_text,
        )

    def check_inbound_prompt(self, user_text: str) -> UplAssessment:
        """Detect urgent crisis or missed-court signals in user speech/text."""
        crisis_needed = any(pattern.search(user_text) for pattern in _CRISIS_PATTERNS)
        return UplAssessment(
            allowed=True,
            violations=[],
            crisis_escalation_needed=crisis_needed,
            safe_text=user_text,
        )
