# ADR-004: SQLite for persistence

Status: Accepted

## Context
AIOP stores benchmark runs, telemetry samples, profiles, and reports on a
single developer workstation. One writer, low throughput.

## Decision
SQLite (stdlib `sqlite3`, no ORM), file in `backend/data/`.

## Alternatives
- PostgreSQL — operationally wrong for a local single-machine tool.
- JSON files — no queryability for cross-run comparisons.

## Consequences
Zero setup, trivially backed up as a file; WAL mode for safe concurrent
reads while ROBOFLOW writes.
