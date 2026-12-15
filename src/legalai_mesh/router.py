"""Policy-based workload dispatcher for the Hybrid Civic Compute Mesh."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Callable, Dict, Optional

from legalai_mesh.config import MeshSettings
from legalai_mesh.pii_gateway import PiiGateway, SessionTokenMap


class WorkloadType(str, Enum):
    """Workload categories defined in the Hybrid Civic Mesh architecture."""

    LIVE_VOICE_TURN = "live_voice_turn"
    MINUTE_ORDER_OCR = "minute_order_ocr"
    SPEECH_STT_TTS = "speech_stt_tts"
    MEMORY_CONSOLIDATION = "memory_consolidation"
    RAG_INDEXING = "rag_indexing"
    CREDIT_FALLBACK = "credit_fallback"


class ProviderTier(str, Enum):
    """Execution providers across cloud grants and on-premises Partition B nodes."""

    GOOGLE_VERTEX_AI = "google_vertex_ai"
    AWS_BEDROCK = "aws_bedrock"
    HUGGINGFACE = "huggingface"
    PARTITION_B_NODE = "partition_b_node"
    LOCAL_MOCK = "local_mock"


@dataclass(frozen=True)
class RoutePolicy:
    """Target cloud/on-prem routing rule for a workload category."""

    primary_provider: ProviderTier
    model_hint: str
    fallback_provider: ProviderTier
    cloud_eligible: bool


ROUTING_TABLE: Dict[WorkloadType, RoutePolicy] = {
    WorkloadType.LIVE_VOICE_TURN: RoutePolicy(
        primary_provider=ProviderTier.GOOGLE_VERTEX_AI,
        model_hint="vertex_ai/gemini-flash",
        fallback_provider=ProviderTier.PARTITION_B_NODE,
        cloud_eligible=True,
    ),
    WorkloadType.MINUTE_ORDER_OCR: RoutePolicy(
        primary_provider=ProviderTier.GOOGLE_VERTEX_AI,
        model_hint="vertex_ai/gemini-pro-vision",
        fallback_provider=ProviderTier.HUGGINGFACE,
        cloud_eligible=True,
    ),
    WorkloadType.SPEECH_STT_TTS: RoutePolicy(
        primary_provider=ProviderTier.HUGGINGFACE,
        model_hint="huggingface/whisper-large-v3",
        fallback_provider=ProviderTier.AWS_BEDROCK,
        cloud_eligible=True,
    ),
    WorkloadType.MEMORY_CONSOLIDATION: RoutePolicy(
        primary_provider=ProviderTier.PARTITION_B_NODE,
        model_hint="partition_b/deepseek-v4-flash",
        fallback_provider=ProviderTier.LOCAL_MOCK,
        cloud_eligible=False,
    ),
    WorkloadType.RAG_INDEXING: RoutePolicy(
        primary_provider=ProviderTier.PARTITION_B_NODE,
        model_hint="partition_b/deepseek-v4-flash",
        fallback_provider=ProviderTier.LOCAL_MOCK,
        cloud_eligible=False,
    ),
    WorkloadType.CREDIT_FALLBACK: RoutePolicy(
        primary_provider=ProviderTier.PARTITION_B_NODE,
        model_hint="partition_b/deepseek-v4-flash",
        fallback_provider=ProviderTier.LOCAL_MOCK,
        cloud_eligible=False,
    ),
}


@dataclass(frozen=True)
class RouteDecision:
    """Resolved provider selection and sanitized payload sent downstream."""

    workload: WorkloadType
    provider: ProviderTier
    model_hint: str
    sanitized_prompt: str
    reason: str
    response_text: str


ProviderExecutor = Callable[[ProviderTier, str, str], str]


def _default_mock_executor(provider: ProviderTier, model_hint: str, sanitized_prompt: str) -> str:
    return (
        f"[mock:{provider.value}:{model_hint}] Processed sanitized request "
        f"({len(sanitized_prompt)} chars)."
    )


class HybridMeshRouter:
    """Dispatches sanitized prompts across cloud grants and Partition B workers."""

    def __init__(
        self,
        settings: Optional[MeshSettings] = None,
        pii_gateway: Optional[PiiGateway] = None,
        executor: Optional[ProviderExecutor] = None,
    ) -> None:
        self._settings = settings or MeshSettings.from_env()
        self._pii = pii_gateway or PiiGateway()
        self._executor = executor or _default_mock_executor

    def select_provider(
        self,
        workload: WorkloadType,
        monthly_quota_ratio: float = 0.0,
        partition_b_available: bool = True,
    ) -> RoutePolicy:
        """Choose the target tier, enforcing credit-conservation fallback rules."""
        policy = ROUTING_TABLE[workload]
        if (
            policy.cloud_eligible
            and monthly_quota_ratio >= self._settings.credit_conservation_threshold
            and partition_b_available
        ):
            return RoutePolicy(
                primary_provider=ProviderTier.PARTITION_B_NODE,
                model_hint="partition_b/deepseek-v4-flash",
                fallback_provider=ProviderTier.LOCAL_MOCK,
                cloud_eligible=False,
            )
        return policy

    def dispatch(
        self,
        workload: WorkloadType,
        raw_prompt: str,
        session_map: SessionTokenMap,
        known_names: Optional[list[str]] = None,
        monthly_quota_ratio: float = 0.0,
        partition_b_available: bool = True,
    ) -> RouteDecision:
        """Strip PII first, select optimal provider, and execute or mock inference."""
        redacted = self._pii.redact(raw_prompt, session_map, known_names=known_names)
        policy = self.select_provider(
            workload,
            monthly_quota_ratio=monthly_quota_ratio,
            partition_b_available=partition_b_available,
        )

        selected_provider = policy.primary_provider
        reason = "policy_primary"
        if (
            policy.cloud_eligible
            and monthly_quota_ratio >= self._settings.credit_conservation_threshold
        ):
            reason = "credit_conservation_fallback"
        elif self._settings.mock_providers and selected_provider != ProviderTier.PARTITION_B_NODE:
            selected_provider = ProviderTier.LOCAL_MOCK
            reason = "zero_cost_mock_mode"
        elif self._settings.mock_providers and not partition_b_available:
            selected_provider = ProviderTier.LOCAL_MOCK
            reason = "partition_b_unavailable_mock"

        if (
            not policy.cloud_eligible
            and monthly_quota_ratio >= self._settings.credit_conservation_threshold
            and ROUTING_TABLE[workload].cloud_eligible
        ):
            reason = "credit_conservation_fallback"

        response = self._executor(selected_provider, policy.model_hint, redacted.sanitized_text)
        return RouteDecision(
            workload=workload,
            provider=selected_provider,
            model_hint=policy.model_hint,
            sanitized_prompt=redacted.sanitized_text,
            reason=reason,
            response_text=response,
        )
