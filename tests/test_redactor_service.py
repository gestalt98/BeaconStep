"""Offline unit test suite for BeaconStep dedicated Presidio + spaCy redaction service."""

from __future__ import annotations

import json
import re
import unittest
from typing import Any, Dict, List, Literal, Sequence

from services.redactor.app import (
    NerBackend,
    PresidioSpacyEngine,
    RedactionServiceHandler,
)
from services.redactor.contracts import (
    AUTH_HEADER_NAME,
    CORRELATION_HEADER_NAME,
    ModelUnavailableError,
    RedactionEngine,
)
from services.redactor.patterns import EntitySpan

TEST_AUTH_TOKEN = "synthetic-redactor-secret-token-001"


class StubNerBackend:
    """Deterministic offline NER backend for testing without external packages."""

    def __init__(
        self,
        *,
        loaded: bool = True,
        known_names: Sequence[str] = (),
        raise_error: bool = False,
        score: float = 0.92,
    ) -> None:
        self._loaded = loaded
        self._known_names = tuple(known_names)
        self._raise_error = raise_error
        self._score = score

    @property
    def is_loaded(self) -> bool:
        return self._loaded

    def detect(self, text: str, locale: Literal["en-US", "es-US"] = "en-US") -> Sequence[EntitySpan]:
        if not self._loaded:
            raise ModelUnavailableError("stub model not loaded")
        if self._raise_error:
            raise RuntimeError("synthetic ner failure")
        spans: List[EntitySpan] = []
        for name in self._known_names:
            for match in re.finditer(re.escape(name), text):
                spans.append(EntitySpan(start=match.start(), end=match.end(), entity_type="PERSON", score=self._score))
        return spans


class RedactorServiceTests(unittest.TestCase):
    """Verify entity coverage, auth, fail-closed model gates, 400 hygiene, and PII-free logs."""

    def setUp(self) -> None:
        self.logs: List[Dict[str, Any]] = []
        self.ner = StubNerBackend(
            loaded=True,
            known_names=("Jordan Rivera", "Camila Reyes", "Mateo Solis"),
        )
        self.engine = PresidioSpacyEngine(ner_backend=self.ner)
        self.handler = RedactionServiceHandler(
            engine=self.engine,
            auth_token=TEST_AUTH_TOKEN,
            logger=self.logs.append,
        )

    def _post_redact(
        self,
        body: bytes,
        *,
        token: str = TEST_AUTH_TOKEN,
        cid: str = "cid-test-001",
    ) -> tuple[int, Dict[str, Any]]:
        headers: Dict[str, str] = {}
        if token is not None:
            headers[AUTH_HEADER_NAME] = token
        if cid is not None:
            headers[CORRELATION_HEADER_NAME] = cid
        return self.handler.handle_request("POST", "/v1/redact", headers, body)

    def test_protocol_conformance(self) -> None:
        self.assertIsInstance(self.ner, NerBackend)
        self.assertIsInstance(self.engine, RedactionEngine)
        self.assertTrue(self.engine.ner_loaded)

    def test_redacts_all_expanded_entity_types_with_synthetic_fixtures(self) -> None:
        synthetic_pii = [
            "Jordan Rivera",
            "Mateo Solis",
            "04/15/1988",
            "900-12-3456",
            "(707) 555-0199",
            "707-555-0142",
            "7075550188",
            "+1 415-555-0133",
            "jordan.rivera@example.test",
            "SCR-123456",
            "MCV-654321",
            "SCV-987654",
            "CR-2026-00412",
            "AB1234",
            "2026-00412",
            "D1234567",
            "121000358",
            "004455667788",
            "4532-0151-1283-0366",
            "Sam Jones Hall",
            "Los Guilicos Village",
            "4020 Finley Ave",
            "1234 Mendocino Ave, Apt 4B",
            "P.O. Box 4512",
            "Martinez",
            "Elena Ruiz",
            "Marcus Vance",
            "Sofia Delgado",
        ]
        raw_text = (
            "My name is Jordan Rivera and Mateo Solis is my cousin. "
            "DOB: 04/15/1988, SSN 900-12-3456. "
            "Reach me at (707) 555-0199, 707-555-0142, 7075550188, or +1 415-555-0133, "
            "or email jordan.rivera@example.test. "
            "Dockets SCR-123456, MCV-654321, SCV-987654, and Case #CR-2026-00412. "
            "IDs: CDCR #AB1234, Booking #2026-00412, DL #D1234567. "
            "Bank routing 121000358, account 004455667788, card 4532-0151-1283-0366. "
            "Staying at Sam Jones Hall near Los Guilicos Village, formerly 4020 Finley Ave "
            "and 1234 Mendocino Ave, Apt 4B, mail at P.O. Box 4512. "
            "Reporting to PO Martinez, Officer Elena Ruiz, probation officer Marcus Vance, "
            "and parole officer Sofia Delgado."
        )
        body = json.dumps({"text": raw_text, "locale": "en-US"}).encode("utf-8")
        status, payload = self._post_redact(body, cid="cid-full-sweep")

        self.assertEqual(status, 200)
        redacted = payload["text"]
        self.assertGreaterEqual(payload["entity_count"], len(synthetic_pii))
        self.assertIn("[TOKEN_1]", redacted)
        for secret in synthetic_pii:
            self.assertNotIn(secret, redacted, f"Leaked synthetic PII: {secret}")

    def test_spanish_locale_and_stable_ephemeral_tokens(self) -> None:
        raw_text = (
            "Me llamo Camila Reyes, nacida el 1990-07-22. "
            "Camila Reyes tiene expediente #SCR-778899 y cuenta bancaria 9988776655."
        )
        body = json.dumps({"text": raw_text, "locale": "es-US"}).encode("utf-8")
        status, payload = self._post_redact(body, cid="cid-es-01")

        self.assertEqual(status, 200)
        redacted = payload["text"]
        self.assertNotIn("Camila Reyes", redacted)
        self.assertNotIn("1990-07-22", redacted)
        self.assertNotIn("SCR-778899", redacted)
        self.assertNotIn("9988776655", redacted)
        # Repeated identical entity maps to the same ephemeral token within the request.
        self.assertEqual(redacted.count("[TOKEN_1]"), 2)

        # Next request starts fresh with its own ephemeral token numbering.
        body2 = json.dumps({"text": "Call me Jordan Rivera", "locale": "en-US"}).encode("utf-8")
        status2, payload2 = self._post_redact(body2, cid="cid-en-02")
        self.assertEqual(status2, 200)
        self.assertEqual(payload2["text"], "Call me [TOKEN_1]")

    def test_healthz_requires_auth_and_reports_readiness(self) -> None:
        status_ok, payload_ok = self.handler.handle_request(
            "GET", "/healthz", {"x-redactor-token": TEST_AUTH_TOKEN, CORRELATION_HEADER_NAME: "cid-h1"}
        )
        self.assertEqual(status_ok, 200)
        self.assertEqual(payload_ok, {"status": "ok", "ner_loaded": True})

        status_missing, payload_missing = self.handler.handle_request("GET", "/healthz", {})
        self.assertEqual(status_missing, 401)
        self.assertEqual(payload_missing, {"error": "unauthorized"})

        status_bad, payload_bad = self.handler.handle_request(
            "GET", "/healthz", {AUTH_HEADER_NAME: "wrong-token"}
        )
        self.assertEqual(status_bad, 401)
        self.assertEqual(payload_bad, {"error": "unauthorized"})

        status_v1_ok, payload_v1_ok = self.handler.handle_request(
            "GET", "/v1/health", {"x-redactor-token": TEST_AUTH_TOKEN, CORRELATION_HEADER_NAME: "cid-h2"}
        )
        self.assertEqual(status_v1_ok, 200)
        self.assertEqual(payload_v1_ok, {"status": "ok", "ner_loaded": True})
        status_v1_unauth, _ = self.handler.handle_request("GET", "/v1/health", {})
        self.assertEqual(status_v1_unauth, 401)

    def test_401_rejection_on_missing_invalid_or_unconfigured_token(self) -> None:
        body = json.dumps({"text": "My name is Jordan Rivera"}).encode("utf-8")

        status_no_header, payload_no_header = self.handler.handle_request("POST", "/v1/redact", {}, body)
        self.assertEqual(status_no_header, 401)
        self.assertEqual(payload_no_header, {"error": "unauthorized"})

        status_bad_token, payload_bad_token = self._post_redact(body, token="invalid-token")
        self.assertEqual(status_bad_token, 401)
        self.assertEqual(payload_bad_token, {"error": "unauthorized"})

        # Empty configured server secret must fail closed even if caller sends empty header.
        empty_auth_handler = RedactionServiceHandler(
            engine=self.engine, auth_token="", logger=self.logs.append
        )
        status_empty, payload_empty = empty_auth_handler.handle_request(
            "POST", "/v1/redact", {AUTH_HEADER_NAME: ""}, body
        )
        self.assertEqual(status_empty, 401)
        self.assertEqual(payload_empty, {"error": "unauthorized"})

    def test_fail_closed_500_when_spacy_model_missing_or_unloaded(self) -> None:
        unloaded_engine = PresidioSpacyEngine(ner_backend=StubNerBackend(loaded=False))
        unloaded_handler = RedactionServiceHandler(
            engine=unloaded_engine, auth_token=TEST_AUTH_TOKEN, logger=self.logs.append
        )

        # Direct engine call must raise ModelUnavailableError (never regex-only fallback).
        with self.assertRaises(ModelUnavailableError):
            unloaded_engine.redact("SSN 900-12-3456 phone 707-555-0199")

        # /healthz reports 503 model_unavailable.
        h_status, h_payload = unloaded_handler.handle_request(
            "GET", "/healthz", {AUTH_HEADER_NAME: TEST_AUTH_TOKEN}
        )
        self.assertEqual(h_status, 503)
        self.assertEqual(h_payload, {"error": "model_unavailable"})

        # /v1/redact fails closed with HTTP 500 model_unavailable and zero raw text echo.
        body = json.dumps({"text": "Jordan Rivera SSN 900-12-3456"}).encode("utf-8")
        r_status, r_payload = unloaded_handler.handle_request(
            "POST", "/v1/redact", {AUTH_HEADER_NAME: TEST_AUTH_TOKEN}, body
        )
        self.assertEqual(r_status, 500)
        self.assertEqual(r_payload, {"error": "model_unavailable"})
        self.assertNotIn("900-12-3456", json.dumps(r_payload))

        # Default PresidioSpacyBackend with nonexistent spaCy model also fails closed.
        missing_model_engine = PresidioSpacyEngine(en_model="nonexistent_spacy_model_xyz")
        self.assertFalse(missing_model_engine.ner_loaded)
        missing_handler = RedactionServiceHandler(
            engine=missing_model_engine, auth_token=TEST_AUTH_TOKEN, logger=self.logs.append
        )
        m_status, m_payload = missing_handler.handle_request(
            "POST", "/v1/redact", {AUTH_HEADER_NAME: TEST_AUTH_TOKEN}, body
        )
        self.assertEqual(m_status, 500)
        self.assertEqual(m_payload, {"error": "model_unavailable"})

    def test_fail_closed_500_on_ner_runtime_or_low_confidence_error(self) -> None:
        crashing_engine = PresidioSpacyEngine(ner_backend=StubNerBackend(loaded=True, raise_error=True))
        crashing_handler = RedactionServiceHandler(
            engine=crashing_engine, auth_token=TEST_AUTH_TOKEN, logger=self.logs.append
        )
        body = json.dumps({"text": "Jordan Rivera 900-12-3456"}).encode("utf-8")
        status, payload = crashing_handler.handle_request(
            "POST", "/v1/redact", {AUTH_HEADER_NAME: TEST_AUTH_TOKEN}, body
        )
        self.assertEqual(status, 500)
        self.assertEqual(payload, {"error": "redaction_failed"})

        low_conf_engine = PresidioSpacyEngine(
            ner_backend=StubNerBackend(loaded=True, known_names=("Jordan Rivera",), score=0.2),
            min_score=0.5,
        )
        low_conf_handler = RedactionServiceHandler(
            engine=low_conf_engine, auth_token=TEST_AUTH_TOKEN, logger=self.logs.append
        )
        lc_status, lc_payload = low_conf_handler.handle_request(
            "POST", "/v1/redact", {AUTH_HEADER_NAME: TEST_AUTH_TOKEN}, body
        )
        self.assertEqual(lc_status, 500)
        self.assertEqual(lc_payload, {"error": "redaction_failed"})

    def test_400_bad_request_never_echoes_raw_input_text(self) -> None:
        bad_payloads = [
            b'{"text": "Jordan Rivera 900-12-3456"',
            b"\xff\xfeJordan Rivera 900-12-3456",
            json.dumps({"text": "Jordan Rivera", "extra": "900-12-3456"}).encode("utf-8"),
            json.dumps({"text": "Jordan Rivera", "locale": "fr-FR"}).encode("utf-8"),
            json.dumps({"text": "Jordan Rivera " + ("x" * 9000)}).encode("utf-8"),
            json.dumps(["Jordan Rivera", "900-12-3456"]).encode("utf-8"),
        ]
        for raw_body in bad_payloads:
            status, payload = self._post_redact(raw_body, cid="cid-bad-json")
            self.assertEqual(status, 400)
            self.assertEqual(payload, {"error": "invalid_request"})
            serialized = json.dumps(payload)
            self.assertNotIn("Jordan Rivera", serialized)
            self.assertNotIn("900-12-3456", serialized)

    def test_logs_strictly_allowlisted_and_zero_raw_pii(self) -> None:
        secret_text = (
            "My name is Jordan Rivera, SSN 900-12-3456, email jordan.rivera@example.test, "
            "CDCR #AB1234, Sam Jones Hall."
        )
        # Include an attempted PII smuggling value in X-Correlation-Id as well.
        self._post_redact(
            json.dumps({"text": secret_text}).encode("utf-8"),
            cid="Jordan Rivera 900-12-3456",
        )
        self._post_redact(b"{broken Jordan Rivera", cid="cid-ok-400")
        self._post_redact(json.dumps({"text": secret_text}).encode("utf-8"), token="wrong", cid="cid-ok-401")

        self.assertEqual(len(self.logs), 3)
        expected_keys = {"cid", "status", "entity_count", "ms"}
        forbidden_substrings = (
            "Jordan Rivera",
            "900-12-3456",
            "jordan.rivera@example.test",
            "AB1234",
            "Sam Jones Hall",
            TEST_AUTH_TOKEN,
        )
        for entry in self.logs:
            self.assertEqual(set(entry.keys()), expected_keys)
            self.assertIsInstance(entry["cid"], str)
            self.assertIsInstance(entry["status"], int)
            self.assertIsInstance(entry["entity_count"], int)
            self.assertIsInstance(entry["ms"], (int, float))
            serialized = json.dumps(entry)
            for forbidden in forbidden_substrings:
                self.assertNotIn(forbidden, serialized)

        # Unsafe correlation ID containing PII must be sanitized to "none".
        self.assertEqual(self.logs[0]["cid"], "none")
        self.assertEqual(self.logs[0]["status"], 200)
        self.assertGreaterEqual(self.logs[0]["entity_count"], 5)

    def test_default_engine_requires_both_en_and_es_models_and_disables_openapi(self) -> None:
        # Missing either English or Spanish model must fail closed (never silently degrade).
        missing_es = PresidioSpacyEngine(
            en_model="nonexistent_en_model",
            es_model="nonexistent_es_model",
        )
        self.assertFalse(missing_es.ner_loaded)

        # Verify FastAPI factory disables unauthenticated /openapi.json (S2-PRIV-01).
        import inspect
        from services.redactor.app import create_fastapi_app

        src = inspect.getsource(create_fastapi_app)
        self.assertIn("openapi_url=None", src)
        self.assertIn("docs_url=None", src)
        self.assertIn("redoc_url=None", src)

    def test_spanish_asr_recall_months_addresses_gov_ids_lowercase_names_and_us_phones(self) -> None:
        synthetic_asr_items = [
            "carlos rivera",
            "15 de marzo de 1988",
            "Calle Flores 412, Depto 3B",
            "Avenida Mendocino 1234 Apartamento 5",
            "MC88442211",
            "912-75-4321",
            "A098765432",
            "R-202644",
            "4155550133",
            "916-555-0192",
            "ana lopez",
            "elena ruiz",
        ]
        raw_es_asr = (
            "hola me llamo carlos rivera, naci el 15 de marzo de 1988. "
            "vivo en Calle Flores 412, Depto 3B y antes en Avenida Mendocino 1234 Apartamento 5. "
            "mi matricula consular es MC88442211, mi ITIN es 912-75-4321, numero A A098765432, "
            "y ficha de recluso R-202644. llamame al 4155550133 o al 916-555-0192. "
            "my name is ana lopez and probation officer elena ruiz called me."
        )
        body = json.dumps({"text": raw_es_asr, "locale": "es-US"}).encode("utf-8")
        status, payload = self._post_redact(body, cid="cid-es-asr-recall")

        self.assertEqual(status, 200)
        redacted = payload["text"]
        for item in synthetic_asr_items:
            self.assertNotIn(item, redacted, f"ASR PII leaked: {item}")
        self.assertGreaterEqual(payload["entity_count"], 10)
        # Ensure normal non-name phrasing is not falsely stripped
        status_clean, payload_clean = self._post_redact(
            json.dumps({"text": "I am calling about my court date next Tuesday.", "locale": "en-US"}).encode("utf-8"),
            cid="cid-asr-clean",
        )
        self.assertEqual(status_clean, 200)
        self.assertEqual(payload_clean["entity_count"], 0)


if __name__ == "__main__":
    unittest.main()
