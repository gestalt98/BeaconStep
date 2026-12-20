"""Dedicated Presidio + spaCy NER redaction service and fail-closed HTTP handler."""

from __future__ import annotations

import hmac
import json
import logging
import os
import re
import time
from typing import Any, Callable, Dict, List, Literal, Mapping, Optional, Protocol, Sequence, Tuple, runtime_checkable

from services.redactor.contracts import (
    AUTH_HEADER_NAME,
    CORRELATION_HEADER_NAME,
    ModelUnavailableError,
    RedactResponse,
    RedactionEngine,
    RedactionProcessingError,
)
from services.redactor.patterns import EntitySpan, find_deterministic_spans, merge_spans

try:
    from fastapi import FastAPI, Request  # type: ignore
    from fastapi.responses import JSONResponse  # type: ignore
except ImportError:  # pragma: no cover - stdlib-only offline test environments
    FastAPI = Any  # type: ignore[misc,assignment]
    Request = Any  # type: ignore[misc,assignment]
    JSONResponse = Any  # type: ignore[misc,assignment]

MAX_TEXT_LENGTH = 8192
ALLOWED_LOCALES = ("en-US", "es-US")
_SAFE_CID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_LOGGER = logging.getLogger("beaconstep.redactor")


@runtime_checkable
class NerBackend(Protocol):
    """Injectable NER backend protocol (real Presidio+spaCy or deterministic test double)."""

    @property
    def is_loaded(self) -> bool:
        """Return True only when the configured NER model is loaded and ready."""
        ...

    def detect(self, text: str, locale: Literal["en-US", "es-US"] = "en-US") -> Sequence[EntitySpan]:
        """Return NER entity spans for text or raise on unavailable/runtime failure."""
        ...


class PresidioSpacyBackend:
    """Real Microsoft Presidio + spaCy NER backend; never degrades to regex-only."""

    _NER_ENTITIES = (
        "PERSON",
        "LOCATION",
        "PHONE_NUMBER",
        "EMAIL_ADDRESS",
        "US_SSN",
        "CREDIT_CARD",
        "US_BANK_NUMBER",
        "US_DRIVER_LICENSE",
    )

    def __init__(
        self,
        en_model: str = "en_core_web_sm",
        es_model: Optional[str] = "es_core_news_sm",
        score_threshold: float = 0.5,
    ) -> None:
        self._analyzer: Any = None
        self._loaded_langs: set[str] = set()
        self._required_langs: set[str] = {"en", "es"} if es_model else {"en"}
        self._score_threshold = score_threshold
        self._load_models(en_model=en_model, es_model=es_model)

    def _load_models(self, en_model: str, es_model: Optional[str]) -> None:
        try:
            import spacy  # type: ignore
            from presidio_analyzer import AnalyzerEngine  # type: ignore
            from presidio_analyzer.nlp_engine import NlpEngineProvider  # type: ignore

            spacy.load(en_model)
            models = [{"lang_code": "en", "model_name": en_model}]
            langs = ["en"]
            if es_model:
                spacy.load(es_model)
                models.append({"lang_code": "es", "model_name": es_model})
                langs.append("es")
            provider = NlpEngineProvider(
                nlp_configuration={"nlp_engine_name": "spacy", "models": models}
            )
            self._analyzer = AnalyzerEngine(
                nlp_engine=provider.create_engine(), supported_languages=langs
            )
            self._loaded_langs = set(langs)
        except Exception:
            self._analyzer = None
            self._loaded_langs = set()

    @property
    def is_loaded(self) -> bool:
        return self._analyzer is not None and self._required_langs.issubset(self._loaded_langs)

    def detect(self, text: str, locale: Literal["en-US", "es-US"] = "en-US") -> Sequence[EntitySpan]:
        if not self.is_loaded:
            raise ModelUnavailableError("spaCy NER model unavailable")
        lang = "es" if (locale == "es-US" and "es" in self._loaded_langs) else "en"
        try:
            results = self._analyzer.analyze(
                text=text,
                language=lang,
                entities=list(self._NER_ENTITIES),
                score_threshold=self._score_threshold,
            )
        except Exception as exc:
            raise RedactionProcessingError("presidio_analysis_failed") from exc
        return [
            EntitySpan(start=int(r.start), end=int(r.end), entity_type=str(r.entity_type), score=float(r.score))
            for r in results
        ]


class PresidioSpacyEngine:
    """RedactionEngine combining required spaCy/Presidio NER with deterministic regexes."""

    def __init__(
        self,
        ner_backend: Optional[NerBackend] = None,
        min_score: float = 0.5,
        en_model: str = "en_core_web_sm",
        es_model: Optional[str] = "es_core_news_sm",
    ) -> None:
        self._ner: NerBackend = (
            ner_backend
            if ner_backend is not None
            else PresidioSpacyBackend(en_model=en_model, es_model=es_model, score_threshold=min_score)
        )
        self._min_score = min_score

    @property
    def ner_loaded(self) -> bool:
        return bool(self._ner.is_loaded)

    def redact(self, raw_text: str, locale: Literal["en-US", "es-US"] = "en-US") -> RedactResponse:
        if not self.ner_loaded:
            raise ModelUnavailableError("spaCy NER model is not loaded")
        if not isinstance(raw_text, str):
            raise RedactionProcessingError("invalid_text_type")
        try:
            ner_spans = list(self._ner.detect(raw_text, locale=locale))
        except (ModelUnavailableError, RedactionProcessingError):
            raise
        except Exception as exc:
            raise RedactionProcessingError("ner_detection_failed") from exc

        text_len = len(raw_text)
        for span in ner_spans:
            if span.start < 0 or span.end <= span.start or span.end > text_len:
                raise RedactionProcessingError("invalid_span_bounds")
            if span.score < self._min_score:
                raise RedactionProcessingError("low_confidence_detection")

        merged = merge_spans([*find_deterministic_spans(raw_text), *ner_spans])
        return RedactResponse(text=self._tokenize(raw_text, merged), entity_count=len(merged))

    @staticmethod
    def _tokenize(raw_text: str, spans: Sequence[EntitySpan]) -> str:
        if not spans:
            return raw_text
        # Ephemeral per-request token table; never persisted or logged.
        token_map: Dict[str, str] = {}
        parts: List[str] = []
        cursor = 0
        for span in spans:
            parts.append(raw_text[cursor : span.start])
            value_key = raw_text[span.start : span.end].strip().lower()
            placeholder = token_map.get(value_key)
            if placeholder is None:
                placeholder = f"[TOKEN_{len(token_map) + 1}]"
                token_map[value_key] = placeholder
            parts.append(placeholder)
            cursor = span.end
        parts.append(raw_text[cursor:])
        return "".join(parts)


class RedactionServiceHandler:
    """Offline-testable HTTP request handler with fail-closed auth and PII-free logging."""

    def __init__(
        self,
        engine: RedactionEngine,
        auth_token: str,
        logger: Optional[Callable[[Dict[str, Any]], None]] = None,
        clock: Callable[[], float] = time.perf_counter,
    ) -> None:
        self._engine = engine
        self._auth_token = auth_token.strip() if isinstance(auth_token, str) else ""
        self._logger = logger
        self._clock = clock

    def handle_request(
        self,
        method: str,
        path: str,
        headers: Mapping[str, str],
        body_bytes: bytes = b"",
    ) -> Tuple[int, Dict[str, Any]]:
        t0 = self._clock()
        cid = self._safe_cid(headers)
        status = 500
        entity_count = 0
        payload: Dict[str, Any] = {"error": "redaction_failed"}
        clean_path = path.split("?", 1)[0]
        clean_method = method.upper()

        try:
            if not self._is_authorized(headers):
                status, payload = 401, {"error": "unauthorized"}
            elif clean_path in ("/v1/health", "/healthz"):
                if clean_method != "GET":
                    status, payload = 405, {"error": "method_not_allowed"}
                elif self._engine.ner_loaded:
                    status, payload = 200, {"status": "ok", "ner_loaded": True}
                else:
                    status, payload = 503, {"error": "model_unavailable"}
            elif clean_path == "/v1/redact":
                if clean_method != "POST":
                    status, payload = 405, {"error": "method_not_allowed"}
                else:
                    parsed = self._parse_redact_body(body_bytes)
                    if parsed is None:
                        status, payload = 400, {"error": "invalid_request"}
                    else:
                        text, locale = parsed
                        result = self._engine.redact(text, locale=locale)
                        entity_count = result.entity_count
                        status, payload = 200, {"text": result.text, "entity_count": result.entity_count}
            else:
                status, payload = 404, {"error": "not_found"}
        except ModelUnavailableError:
            status, payload = 500, {"error": "model_unavailable"}
        except (RedactionProcessingError, Exception):
            status, payload = 500, {"error": "redaction_failed"}
        finally:
            ms = max(0.0, round((self._clock() - t0) * 1000.0, 2))
            self._emit_log({"cid": cid, "status": status, "entity_count": entity_count, "ms": ms})

        return status, payload

    def _is_authorized(self, headers: Mapping[str, str]) -> bool:
        if not self._auth_token:
            return False
        provided = self._get_header(headers, AUTH_HEADER_NAME)
        if not provided:
            return False
        return hmac.compare_digest(provided, self._auth_token)

    @staticmethod
    def _get_header(headers: Mapping[str, str], name: str) -> Optional[str]:
        target = name.lower()
        for key, value in headers.items():
            if key.lower() == target:
                return value
        return None

    def _safe_cid(self, headers: Mapping[str, str]) -> str:
        raw_cid = self._get_header(headers, CORRELATION_HEADER_NAME)
        if raw_cid and _SAFE_CID_RE.match(raw_cid):
            return raw_cid
        return "none"

    @staticmethod
    def _parse_redact_body(body_bytes: bytes) -> Optional[Tuple[str, Literal["en-US", "es-US"]]]:
        try:
            data = json.loads(body_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None
        if not isinstance(data, dict):
            return None
        if not set(data.keys()).issubset({"text", "locale"}):
            return None
        text = data.get("text")
        if not isinstance(text, str) or len(text) > MAX_TEXT_LENGTH:
            return None
        locale = data.get("locale", "en-US")
        if locale not in ALLOWED_LOCALES:
            return None
        return text, locale  # type: ignore[return-value]

    def _emit_log(self, record: Dict[str, Any]) -> None:
        allowlisted = {
            "cid": record["cid"],
            "status": record["status"],
            "entity_count": record["entity_count"],
            "ms": record["ms"],
        }
        if self._logger is not None:
            self._logger(allowlisted)
        else:
            _LOGGER.info(json.dumps(allowlisted, separators=(",", ":")))


def create_fastapi_app(
    engine: Optional[RedactionEngine] = None,
    auth_token: Optional[str] = None,
    logger: Optional[Callable[[Dict[str, Any]], None]] = None,
) -> Any:
    """Create a FastAPI ASGI wrapper for Docker/uvicorn deployment."""
    from fastapi import FastAPI as _FastAPI  # type: ignore
    from fastapi.responses import JSONResponse as _JSONResponse  # type: ignore

    resolved_engine: RedactionEngine = engine if engine is not None else PresidioSpacyEngine()
    resolved_token = auth_token if auth_token is not None else os.environ.get("REDACTOR_AUTH_TOKEN", "")
    handler = RedactionServiceHandler(engine=resolved_engine, auth_token=resolved_token, logger=logger)
    app = _FastAPI(
        title="BeaconStep RedactionGate Service",
        version="1.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    @app.get("/v1/health")
    @app.get("/healthz")
    async def health(request: Request) -> JSONResponse:
        status, payload = handler.handle_request("GET", request.url.path, dict(request.headers), b"")
        return _JSONResponse(status_code=status, content=payload)

    @app.post("/v1/redact")
    async def redact(request: Request) -> JSONResponse:
        body = await request.body()
        status, payload = handler.handle_request("POST", "/v1/redact", dict(request.headers), body)
        return _JSONResponse(status_code=status, content=payload)

    return app
