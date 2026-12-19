# syntax=docker/dockerfile:1.7
# BeaconStep Dedicated Presidio + spaCy NER RedactionGate Container (S1-DEVOPS-02, S2-DEVOPS-05)
# Build from repository root with immutable Git SHA tag (NEVER deploy `:latest` alone):
#   GIT_SHA=$(git rev-parse HEAD)
#   docker build -f services/redactor/Dockerfile \
#     --build-arg GIT_SHA="$GIT_SHA" \
#     -t "us-west1-docker.pkg.dev/<project>/beaconstep/beaconstep-redactor:${GIT_SHA}" .

# Stage 1: Build virtual environment and bake bilingual EN + ES spaCy NER models into image layer
FROM python:3.12-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    VIRTUAL_ENV=/opt/venv

RUN python -m venv "${VIRTUAL_ENV}"
ENV PATH="${VIRTUAL_ENV}/bin:${PATH}"

WORKDIR /build
COPY services/redactor/requirements.txt /build/requirements.txt

RUN pip install --no-cache-dir -r /build/requirements.txt \
    && python -m spacy download en_core_web_sm \
    && python -m spacy download es_core_news_sm

# Stage 2: Minimal non-root runtime image (1 GiB RAM, 1 vCPU, TCP 8080 probe on Cloud Run)
FROM python:3.12-slim AS runtime

ARG GIT_SHA="unknown"
LABEL org.opencontainers.image.title="beaconstep-redactor" \
      org.opencontainers.image.description="Fail-closed bilingual EN/ES Presidio + spaCy NER RedactionGate service" \
      org.opencontainers.image.revision="${GIT_SHA}" \
      org.opencontainers.image.source="https://github.com/gestalt98/BeaconStep"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PATH="/opt/venv/bin:${PATH}" \
    PORT=8080

RUN groupadd --gid 10001 redactor \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --create-home redactor

WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --chown=redactor:redactor services/redactor /app/services/redactor

USER redactor

EXPOSE 8080

# Local Docker readiness probe; Cloud Run uses TCP 8080 startup/liveness probe while /healthz stays token-gated.
HEALTHCHECK --interval=30s --timeout=3s --start-period=25s --retries=3 \
  CMD python -c "import os, sys, urllib.request; port = os.environ.get('PORT', '8080'); token = os.environ.get('REDACTOR_AUTH_TOKEN', ''); req = urllib.request.Request(f'http://127.0.0.1:{port}/healthz', headers={'X-Redactor-Token': token}); resp = urllib.request.urlopen(req, timeout=2); sys.exit(0 if resp.status == 200 else 1)"

# Disable uvicorn default access logs (--no-access-log) so raw headers/bodies are never logged.
CMD ["sh", "-c", "exec uvicorn services.redactor.app:create_fastapi_app --factory --host 0.0.0.0 --port ${PORT:-8080} --no-access-log --workers 1"]
