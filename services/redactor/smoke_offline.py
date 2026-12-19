"""Offline zero-egress container smoke benchmark for EN + ES Presidio redactor (S2-DEVOPS-05)."""

from __future__ import annotations

import json
import os
import time
from typing import Any, Dict, List

from services.redactor.app import PresidioSpacyEngine, RedactionServiceHandler, create_fastapi_app


def main() -> None:
    token = os.environ.get("REDACTOR_AUTH_TOKEN", "synthetic-smoke-token-0123456789abcdef")
    logs: List[Dict[str, Any]] = []

    t0 = time.perf_counter()
    engine = PresidioSpacyEngine()
    cold_init_ms = round((time.perf_counter() - t0) * 1000, 1)
    assert engine.ner_loaded is True, "EN + ES spaCy models failed to initialize offline"

    handler = RedactionServiceHandler(engine=engine, auth_token=token, logger=logs.append)

    status_unauth, _ = handler.handle_request("GET", "/healthz", {}, b"")
    assert status_unauth == 401, f"expected 401 on unauth healthz, got {status_unauth}"

    status_unauth_redact, _ = handler.handle_request(
        "POST",
        "/v1/redact",
        {},
        json.dumps({"text": "Maria Gomez 707-555-0199", "locale": "en-US"}).encode("utf-8"),
    )
    assert status_unauth_redact == 401, f"expected 401 on unauth redact, got {status_unauth_redact}"

    status_ok, body_ok = handler.handle_request("GET", "/healthz", {"X-Redactor-Token": token}, b"")
    assert status_ok == 200 and body_ok.get("ner_loaded") is True, (
        f"unexpected healthz response: {status_ok} {body_ok}"
    )

    app = create_fastapi_app(engine=engine, auth_token=token, logger=logs.append)
    assert app.openapi_url is None and app.docs_url is None and app.redoc_url is None, (
        "OpenAPI documentation endpoints must stay disabled"
    )

    t_en = time.perf_counter()
    s_en, r_en = handler.handle_request(
        "POST",
        "/v1/redact",
        {"X-Redactor-Token": token, "X-Correlation-Id": "smoke-en"},
        json.dumps(
            {
                "text": "Maria Gomez called from 707-555-0199 about case SCV-123456.",
                "locale": "en-US",
            }
        ).encode("utf-8"),
    )
    en_ms = round((time.perf_counter() - t_en) * 1000, 1)
    assert s_en == 200, f"EN redact failed: {s_en} {r_en}"
    assert "Maria Gomez" not in r_en["text"]
    assert "707-555-0199" not in r_en["text"]
    assert "SCV-123456" not in r_en["text"]

    t_es = time.perf_counter()
    s_es, r_es = handler.handle_request(
        "POST",
        "/v1/redact",
        {"X-Redactor-Token": token, "X-Correlation-Id": "smoke-es"},
        json.dumps(
            {
                "text": "Me llamo Carlos Rivera, mi correo es carlos.rivera@example.org y telefono 707-555-0144.",
                "locale": "es-US",
            }
        ).encode("utf-8"),
    )
    es_ms = round((time.perf_counter() - t_es) * 1000, 1)
    assert s_es == 200, f"ES redact failed: {s_es} {r_es}"
    assert "carlos.rivera@example.org" not in r_es["text"]
    assert "707-555-0144" not in r_es["text"]
    assert r_es["entity_count"] >= 2

    allowed_keys = {"cid", "status", "entity_count", "ms"}
    serialized_logs = json.dumps(logs)
    for entry in logs:
        assert set(entry.keys()) == allowed_keys, f"Unexpected log keys: {entry}"
    for forbidden in ("Maria Gomez", "Carlos Rivera", "707-555-0199", "707-555-0144", "SCV-123456", token):
        assert forbidden not in serialized_logs, f"Forbidden value leaked into redactor logs"

    print(
        json.dumps(
            {
                "status": "ok",
                "cold_init_ms": cold_init_ms,
                "en_redact_ms": en_ms,
                "es_redact_ms": es_ms,
                "en_entities": r_en["entity_count"],
                "es_entities": r_es["entity_count"],
                "log_records_verified": len(logs),
            }
        )
    )


if __name__ == "__main__":
    main()
