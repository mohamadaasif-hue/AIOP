# ADR-002: React + TypeScript + Vite frontend

Status: Accepted

## Context
The dashboard is an 11-page, state-heavy UI with live-updating telemetry
charts. It must be type-safe and fast to develop against.

## Decision
React 19, TypeScript (strict), Vite dev server on port 5173.

## Alternatives
- Vue — workable, but React has the wider ecosystem of charting/dashboard components.
- Svelte — smaller ecosystem for data-dense dashboards.

## Consequences
Strict typing shared with API client code; Vite HMR for fast iteration.
