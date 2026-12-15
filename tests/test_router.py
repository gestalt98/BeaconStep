"""Tests for policy-based Hybrid Mesh Router and credit-conservation fallback."""

import unittest

from legalai_mesh.config import MeshSettings
from legalai_mesh.pii_gateway import SessionTokenMap
from legalai_mesh.router import HybridMeshRouter, ProviderTier, WorkloadType


class HybridMeshRouterTests(unittest.TestCase):
    def test_live_voice_uses_local_mock_when_zero_cost_mock_enabled(self) -> None:
        captured_prompts = []

        def fake_executor(provider: ProviderTier, model_hint: str, prompt: str) -> str:
            captured_prompts.append((provider, model_hint, prompt))
            return "Plain-English summary for <CASE_ID_1>."

        router = HybridMeshRouter(
            settings=MeshSettings(mock_providers=True),
            executor=fake_executor,
        )
        decision = router.dispatch(
            workload=WorkloadType.LIVE_VOICE_TURN,
            raw_prompt="Explain minute order for SCR-554433",
            session_map=SessionTokenMap(),
        )

        self.assertEqual(decision.provider, ProviderTier.LOCAL_MOCK)
        self.assertEqual(decision.reason, "zero_cost_mock_mode")
        self.assertNotIn("SCR-554433", captured_prompts[0][2])
        self.assertIn("<CASE_ID_1>", captured_prompts[0][2])

    def test_credit_conservation_routes_cloud_work_to_partition_b(self) -> None:
        router = HybridMeshRouter(
            settings=MeshSettings(mock_providers=False, credit_conservation_threshold=0.85)
        )
        decision = router.dispatch(
            workload=WorkloadType.LIVE_VOICE_TURN,
            raw_prompt="Summarize next probation check-in",
            session_map=SessionTokenMap(),
            monthly_quota_ratio=0.90,
            partition_b_available=True,
        )

        self.assertEqual(decision.provider, ProviderTier.PARTITION_B_NODE)
        self.assertEqual(decision.reason, "credit_conservation_fallback")

    def test_memory_consolidation_always_targets_partition_b(self) -> None:
        router = HybridMeshRouter(settings=MeshSettings(mock_providers=False))
        policy = router.select_provider(WorkloadType.MEMORY_CONSOLIDATION)
        self.assertEqual(policy.primary_provider, ProviderTier.PARTITION_B_NODE)
        self.assertFalse(policy.cloud_eligible)


if __name__ == "__main__":
    unittest.main()
