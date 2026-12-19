# syntax=docker/dockerfile:1
FROM python:3.11-slim

LABEL org.opencontainers.image.title="LegalAI Sovereign Hub" \
      org.opencontainers.image.description="FastAPI gateway with mock mode enabled by default" \
      com.legalai.mesh.role="nonprofit-sovereign-hub" \
      com.legalai.mesh.config-protocol="v1-manifest"

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml ./
RUN pip install --no-cache-dir -e "."

COPY src/ ./src/

ENV PYTHONPATH=/app/src \
    PRESERVE_MOCK_STATE="true"

EXPOSE 8080

CMD
