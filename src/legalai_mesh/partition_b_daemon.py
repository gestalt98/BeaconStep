"""Partition B preemptive idle-cycle worker policy prototype."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable


@dataclass(frozen=True)
class IdleCyclePolicy:
    """Resource-isolation constraints for on-premises Partition B workers."""

    max_partition_a_gpu_load: float = 0.10
    stateless_ram_only: bool = True
    wipe_kv_cache_after_turn: bool = True


@dataclass(frozen=True)
class WorkerExecutionStatus:
    """Outcome of a Partition B worker execution attempt."""

    executed: bool
    preempted: bool
    kv_cache_wiped: bool
    reason: str


class PartitionBDaemon:
    """Guards Partition A priority by yielding immediately when firm load spikes."""

    def __init__(
        self,
        policy: IdleCyclePolicy = IdleCyclePolicy(),
        gpu_load_probe: Callable[[], float] = lambda: 0.0,
    ) -> None:
        self._policy = policy
        self._gpu_load_probe = gpu_load_probe

    def can_accept_work(self) -> bool:
        """Return True only when Partition A GPU utilization is strictly below threshold."""
        return self._gpu_load_probe() < self._policy.max_partition_a_gpu_load

    def run_stateless_job(self, job_fn: Callable[[], str]) -> WorkerExecutionStatus:
        """Run a RAM-only Partition B task and yield immediately if Partition A activates."""
        if not self.can_accept_work():
            return WorkerExecutionStatus(
                executed=False,
                preempted=True,
                kv_cache_wiped=True,
                reason="partition_a_active_preempted_before_start",
            )

        _ = job_fn()
        if not self.can_accept_work():
            return WorkerExecutionStatus(
                executed=False,
                preempted=True,
                kv_cache_wiped=self._policy.wipe_kv_cache_after_turn,
                reason="partition_a_active_preempted_mid_turn",
            )

        return WorkerExecutionStatus(
            executed=True,
            preempted=False,
            kv_cache_wiped=self._policy.wipe_kv_cache_after_turn,
            reason="completed_stateless_ram_only",
        )
