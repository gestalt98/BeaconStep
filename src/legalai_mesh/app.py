"""End-to-end Sovereign Hub turn handler and optional FastAPI entrypoint."""

from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional

from legalai_mesh.memory_vault import MemoryVault
from legalai_mesh.pii_gateway import PiiGateway, SessionTokenMap
from legalai_mesh.router import HybridMeshRouter, RouteDecision, WorkloadType
from legalai_mesh.upl_guard import UplAssessment, UplGuard


@dataclass(frozen=True)
class TurnResult:
    """Combined output of PII redaction, routing, UPL guardrails, and rehydration."""

    route_decision: RouteDecision
    inbound_assessment: UplAssessment
    outbound_assessment: UplAssessment
    final_user_response: str


class SovereignHubPipeline:
    """Coordinates inbound safety checks, PII redaction, routing, and memory storage."""

    def __init__(
        self,
        router: Optional[HybridMeshRouter] = None,
        pii_gateway: Optional[PiiGateway] = None,
        upl_guard: Optional[UplGuard] = None,
        memory_vault: Optional[MemoryVault] = None,
    ) -> None:
        self.pii = pii_gateway or PiiGateway()
        self.router = router or HybridMeshRouter(pii_gateway=self.pii)
        self.upl = upl_guard or UplGuard()
        self.memory = memory_vault or MemoryVault()

    def handle_turn(
        self,
        user_id: str,
        raw_prompt: str,
        workload: WorkloadType = WorkloadType.LIVE_VOICE_TURN,
        known_names: Optional[List[str]] = None,
        monthly_quota_ratio: float = 0.0,
    ) -> TurnResult:
        """Process one conversational or document turn safely."""
        inbound = self.upl.check_inbound_prompt(raw_prompt)
        session_map = SessionTokenMap()
        decision = self.router.dispatch(
            workload=workload,
            raw_prompt=raw_prompt,
            session_map=session_map,
            known_names=known_names,
            monthly_quota_ratio=monthly_quota_ratio,
        )
        outbound = self.upl.check_outbound_response(decision.response_text)
        final_text = self.pii.rehydrate(outbound.safe_text, session_map)
        self.memory.add_episodic(
            user_id=user_id,
            summary=f"[{workload.value}] sanitized_chars={len(decision.sanitized_prompt)}",
            emotional_state="crisis_flagged" if inbound.crisis_escalation_needed else "neutral",
        )
        return TurnResult(
            route_decision=decision,
            inbound_assessment=inbound,
            outbound_assessment=outbound,
            final_user_response=final_text,
        )


def create_fastapi_app():  # type: ignore[no-untyped-def]
    """Create a FastAPI app when the optional gateway extra is installed."""
    from fastapi import FastAPI

    pipeline = SovereignHubPipeline()
    app = FastAPI(title="LegalAI Civic Compute Mesh Hub", version="0.1.0")

    @app.get("/healthz")
    def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/v1/turn")
    def process_turn(payload: dict[str, str]) -> dict[str, object]:
        result = pipeline.handle_turn(
            user_id=payload.get("user_id", "anonymous"),
            raw_prompt=payload.get("prompt", ""),
        )
        return {
            "provider": result.route_decision.provider.value,
            "reason": result.route_decision.reason,
            "crisis_escalation_needed": result.inbound_assessment.crisis_escalation_needed,
            "response": result.final_user_response,
        }

    return app
