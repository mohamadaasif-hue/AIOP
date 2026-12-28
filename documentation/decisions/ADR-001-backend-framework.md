# ADR-001: FastAPI as the backend framework

Status: Accepted

## Context
AIOP needs REST endpoints plus live WebSocket telemetry, typed request/response
models, and fast iteration on Windows.

## Decision
FastAPI, served by uvicorn.

## Alternatives
- Flask — no built-in WebSocket, manual typing, more boilerplate.
- Django — feature-rich but heavier than this app requires.

## Consequences
Typed endpoints, native WebSocket support, free OpenAPI docs at /docs.
