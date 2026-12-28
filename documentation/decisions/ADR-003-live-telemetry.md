# ADR-003: WebSocket for live hardware telemetry

Status: Accepted

## Context
ROBOFLOW samples GPU/CPU/RAM at 1 Hz during benchmarks and the dashboard must
show these values updating without user action.

## Decision
Server-pushed WebSocket stream (FastAPI `@websocket` endpoint); REST for
everything else.

## Alternatives
- HTTP polling — adds latency and wastes requests at fixed intervals.
- SSE — one-way is enough, but WebSocket matches FastAPI's native support and
  leaves room for client→server commands (stop sampling, change rate).

## Consequences
Dashboard subscribes on open; on disconnect, samples are retained in
storage so nothing is lost.
