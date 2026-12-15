"""Runtime configuration for the Hybrid Civic Compute Mesh."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class MeshSettings:
    """Zero-capital-friendly configuration loaded from environment variables."""

    mock_providers: bool = True
    memory_db_path: str = "./tmp/memory_vault.sqlite3"
    credit_conservation_threshold: float = 0.85
    partition_b_endpoint: str = "http://127.0.0.1:11434"
    partition_b_idle_gpu_threshold: float = 0.10
    vertex_ai_project: str = ""
    aws_region: str = "us-west-2"

    @classmethod
    def from_env(cls) -> "MeshSettings":
        """Build settings from environment variables with safe local defaults."""
        mock_raw = os.getenv("LEGALAI_MOCK_PROVIDERS", "true").strip().lower()
        return cls(
            mock_providers=mock_raw in {"1", "true", "yes", "on"},
            memory_db_path=os.getenv("LEGALAI_MEMORY_DB_PATH", "./tmp/memory_vault.sqlite3"),
            credit_conservation_threshold=float(
                os.getenv("LEGALAI_CREDIT_CONSERVATION_THRESHOLD", "0.85")
            ),
            partition_b_endpoint=os.getenv("PARTITION_B_ENDPOINT", "http://127.0.0.1:11434"),
            partition_b_idle_gpu_threshold=float(
                os.getenv("PARTITION_B_IDLE_GPU_THRESHOLD", "0.10")
            ),
            vertex_ai_project=os.getenv("VERTEX_AI_PROJECT", ""),
            aws_region=os.getenv("AWS_REGION", "us-west-2"),
        )
