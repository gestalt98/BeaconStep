"""Tests for UPL guardrails, MemoryVault, Partition B daemon, and pipeline."""

import unittest

from legalai_mesh.app import SovereignHubPipeline
from legalai_mesh.memory_vault import MemoryVault
from legalai_mesh.partition_b_daemon import IdleCyclePolicy, PartitionBDaemon
from legalai_mesh.upl_guard import UPL_DISCLOSURE, UplGuard


class UplMemoryAndDaemonTests(unittest.TestCase):
    def test_upl_guard_blocks_legal_advice_and_appends_disclosure(self) -> None:
        guard = UplGuard()
        blocked = guard.check_outbound_response("As your attorney, you should plead guilty.")
        self.assertFalse(blocked.allowed)
        self.assertIn("representation_claim", blocked.violations)
        self.assertIn("plea_directive", blocked.violations)
        self.assertIn(UPL_DISCLOSURE, blocked.safe_text)

        allowed = guard.check_outbound_response("A minute order summarizes what happened in court.")
        self.assertTrue(allowed.allowed)
        self.assertIn(UPL_DISCLOSURE, allowed.safe_text)

    def test_memory_vault_persists_episodic_and_semantic_records(self) -> None:
        vault = MemoryVault(":memory:")
        try:
            vault.add_episodic("user-1", "Checked in about court date", emotional_state="anxious")
            vault.upsert_fact("user-1", "vital_docs", "state_id", "dmv_appointment_pending")
            vault.upsert_fact("user-1", "vital_docs", "state_id", "completed")

            episodic = vault.list_episodic("user-1")
            facts = vault.list_facts("user-1", category="vital_docs")

            self.assertEqual(len(episodic), 1)
            self.assertEqual(episodic[0].emotional_state, "anxious")
            self.assertEqual(len(facts), 1)
            self.assertEqual(facts[0].value, "completed")
        finally:
            vault.close()

    def test_partition_b_preempts_when_partition_a_gpu_active(self) -> None:
        busy_daemon = PartitionBDaemon(
            policy=IdleCyclePolicy(max_partition_a_gpu_load=0.10),
            gpu_load_probe=lambda: 0.45,
        )
        busy_status = busy_daemon.run_stateless_job(lambda: "should-not-run")
        self.assertFalse(busy_status.executed)
        self.assertTrue(busy_status.preempted)
        self.assertTrue(busy_status.kv_cache_wiped)

        idle_daemon = PartitionBDaemon(
            policy=IdleCyclePolicy(max_partition_a_gpu_load=0.10),
            gpu_load_probe=lambda: 0.02,
        )
        idle_status = idle_daemon.run_stateless_job(lambda: "ok")
        self.assertTrue(idle_status.executed)
        self.assertFalse(idle_status.preempted)
        self.assertTrue(idle_status.kv_cache_wiped)

    def test_end_to_end_pipeline_rehydrates_and_flags_crisis(self) -> None:
        pipeline = SovereignHubPipeline()
        try:
            result = pipeline.handle_turn(
                user_id="pilot-01",
                raw_prompt="I missed court for SCR-202601 and need help.",
            )
            self.assertTrue(result.inbound_assessment.crisis_escalation_needed)
            self.assertNotIn("SCR-202601", result.route_decision.sanitized_prompt)
            self.assertIn(UPL_DISCLOSURE, result.final_user_response)
        finally:
            pipeline.memory.close()


if __name__ == "__main__":
    unittest.main()
