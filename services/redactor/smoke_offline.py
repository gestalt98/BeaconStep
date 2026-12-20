"""Offline zero-egress container smoke benchmark for EN + ES Presidio redactor (S2-DEVOPS-05)."""

from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, Dict, List, Optional, Tuple

from services.redactor.app import PresidioSpacyEngine, create_fastapi_app


async def _asgi_request(
    app: Any,
    method: str,
    path: str,
    headers: Optional[Dict[str, str]] = None,
    body: bytes = b"",
) -> Tuple[int, bytes]:
    raw_headers = [
        (k.lower().encode("latin-1"), v.encode("latin-1"))
        for k, v in (headers or {}).items()
    ]
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": raw_headers,
        "client": ("127.0.0.1", 0),
        "server": ("127.0.0.1", 8080),
    }

    body_sent = False

    async def receive() -> Dict[str, Any]:
        nonlocal body_sent
        if not body_sent:
            body_sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    status_code = 500
    chunks: List[bytes] = []

    async def send(message: Dict[str, Any]) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
        elif message["type"] == "http.response.body":
            chunks.append(bytes(message.get("body", b"")))

    await app(scope, receive, send)
    return status_code, b"".join(chunks)


def main() -> None:
    token = os.environ.get("REDACTOR_AUTH_TOKEN", "synthetic-smoke-token-0123456789abcdef")
    logs: List[Dict[str, Any]] = []

    t0 = time.perf_counter()
    engine = PresidioSpacyEngine()
    cold_init_ms = round((time.perf_counter() - t0) * 1000, 1)
    assert engine.ner_loaded is True, "EN + ES spaCy models failed to initialize offline"

    app = create_fastapi_app(engine=engine, auth_token=token, logger=logs.append)
    assert app.openapi_url is None and app.docs_url is None and app.redoc_url is None, (
        "OpenAPI documentation endpoints must stay disabled"
    )

    async def _run_asgi_checks() -> Dict[str, Any]:
        # 1. OpenAPI disabled (404)
        s_openapi, _ = await _asgi_request(app, "GET", "/openapi.json")
        assert s_openapi == 404, f"expected 404 on /openapi.json, got {s_openapi}"

        # 2. Unauthenticated /v1/health and /v1/redact return 401 via FastAPI ASGI
        s_unauth_health, _ = await _asgi_request(app, "GET", "/v1/health")
        assert s_unauth_health == 401, f"expected 401 on unauth /v1/health, got {s_unauth_health}"

        s_unauth_redact, b_unauth_redact = await _asgi_request(
            app,
            "POST",
            "/v1/redact",
            {"Content-Type": "application/json"},
            json.dumps({"text": "Maria Gomez 707-555-0199", "locale": "en-US"}).encode("utf-8"),
        )
        assert s_unauth_redact == 401, f"expected 401 on unauth /v1/redact, got {s_unauth_redact} {b_unauth_redact!r}"
        assert b"Maria Gomez" not in b_unauth_redact

        # 3. Authenticated /v1/health returns 200 {"status":"ok","ner_loaded":true}
        s_ok, b_ok = await _asgi_request(app, "GET", "/v1/health", {"X-Redactor-Token": token})
        body_ok = json.loads(b_ok.decode("utf-8"))
        assert s_ok == 200 and body_ok.get("ner_loaded") is True, f"unexpected /v1/health: {s_ok} {body_ok}"

        # 4. Authenticated EN + ES redaction via FastAPI ASGI
        t_en = time.perf_counter()
        s_en, b_en = await _asgi_request(
            app,
            "POST",
            "/v1/redact",
            {"Content-Type": "application/json", "X-Redactor-Token": token, "X-Correlation-Id": "smoke-en"},
            json.dumps(
                {
                    "text": "Maria Gomez called from 707-555-0199 about case SCV-123456.",
                    "locale": "en-US",
                }
            ).encode("utf-8"),
        )
        en_ms = round((time.perf_counter() - t_en) * 1000, 1)
        r_en = json.loads(b_en.decode("utf-8"))
        assert s_en == 200, f"EN redact failed: {s_en} {r_en}"
        assert "Maria Gomez" not in r_en["text"]
        assert "707-555-0199" not in r_en["text"]
        assert "SCV-123456" not in r_en["text"]

        t_es = time.perf_counter()
        s_es, b_es = await _asgi_request(
            app,
            "POST",
            "/v1/redact",
            {"Content-Type": "application/json", "X-Redactor-Token": token, "X-Correlation-Id": "smoke-es"},
            json.dumps(
                {
                    "text": "Me llamo Carlos Rivera, mi correo es carlos.rivera@example.org y telefono 707-555-0144.",
                    "locale": "es-US",
                }
            ).encode("utf-8"),
        )
        es_ms = round((time.perf_counter() - t_es) * 1000, 1)
        r_es = json.loads(b_es.decode("utf-8"))
        assert s_es == 200, f"ES redact failed: {s_es} {r_es}"
        assert "carlos.rivera@example.org" not in r_es["text"]
        assert "707-555-0144" not in r_es["text"]
        assert r_es["entity_count"] >= 2

        return {
            "en_redact_ms": en_ms,
            "es_redact_ms": es_ms,
            "en_entities": r_en["entity_count"],
            "es_entities": r_es["entity_count"],
        }

    metrics = asyncio.run(_run_asgi_checks())

    allowed_keys = {"cid", "status", "entity_count", "ms"}
    serialized_logs = json.dumps(logs)
    for entry in logs:
        assert set(entry.keys()) == allowed_keys, f"Unexpected log keys: {entry}"
    for forbidden in ("Maria Gomez", "Carlos Rivera", "707-555-0199", "707-555-0144", "SCV-123456", token):
        assert forbidden not in serialized_logs, "Forbidden value leaked into redactor logs"

    print(
        json.dumps(
            {
                "status": "ok",
                "asgi_verified": True,
                "cold_init_ms": cold_init_ms,
                **metrics,
                "log_records_verified": len(logs),
            }
        )
    )


if __name__ == "__main__":
    main()
