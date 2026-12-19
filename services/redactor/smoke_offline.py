"""Offline zero-egress container smoke benchmark for EN + ES Presidio redactor (S2-DEVOPS-05)."""

from __future__ import annotations

import json
import os
import time

from services.redactor.app import PresidioSpacyEngine, RedactorService, create_fastapi_app


def main() -> None:
    token = os.environ.get("REDACTOR_AUTH_TOKEN", "synthetic-smoke-token-0123456789abcdef")

    t0 = time.perf_counter()
    engine = PresidioSpacyEngine()
    cold_init_ms = round((time.perf_counter() - t0) * 1000, 1)
    assert engine.is_ready(), "EN + ES spaCy models failed to initialize offline"

    svc = RedactorService(engine=engine, auth_token=token)

    status_unauth, _ = svc.handle_healthz({})
    assert status_unauth == 401, f"expected 401 on unauth healthz, got {status_unauth}"
    status_ok, body_ok = svc.handle_healthz({"X-Redactor-Token": token})
    assert status_ok == 200 and body_ok.get("ner_loaded") is True, (
        f"unexpected healthz response: {status_ok} {body_ok}"
    )

    app = create_fastapi_app(service=svc)
    assert app.openapi_url is None and app.docs_url is None and app.redoc_url is None, (
        "OpenAPI documentation endpoints must stay disabled"
    )

    t_en = time.perf_counter()
    s_en, r_en = svc.handle_redact(
        {"X-Redactor-Token": token, "X-Correlation-Id": "smoke-en"},
        {
            "text": "Maria Gomez called from 707-555-0199 about case SCV-123456.",
            "locale": "en-US",
        },
    )
    en_ms = round((time.perf_counter() - t_en) * 1000, 1)
    assert s_en == 200, f"EN redact failed: {s_en}"
    assert "Maria Gomez" not in r_en["redacted_text"]
    assert "707-555-0199" not in r_en["redacted_text"]
    assert "SCV-123456" not in r_en["redacted_text"]

    t_es = time.perf_counter()
    s_es, r_es = svc.handle_redact(
        {"X-Redactor-Token": token, "X-Correlation-Id": "smoke-es"},
        {
            "text": "Me llamo Carlos Rivera, mi correo es carlos.rivera@example.org y telefono 707-555-0144.",
            "locale": "es-US",
        },
    )
    es_ms = round((time.perf_counter() - t_es) * 1000, 1)
    assert s_es == 200, f"ES redact failed: {s_es}"
    assert "carlos.rivera@example.org" not in r_es["redacted_text"]
    assert "707-555-0144" not in r_es["redacted_text"]
    assert r_es["entity_count"] >= 2

    print(
        json.dumps(
            {
                "status": "ok",
                "cold_init_ms": cold_init_ms,
                "en_redact_ms": en_ms,
                "es_redact_ms": es_ms,
                "en_entities": r_en["entity_count"],
                "es_entities": r_es["entity_count"],
            }
        )
    )


if __name__ == "__main__":
    main()
