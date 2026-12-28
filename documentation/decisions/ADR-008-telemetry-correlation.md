# ADR-008: Correlate telemetry with runs by run_id + timestamp

Status: Accepted

## Context
ROBOFLOW samples continuously; a benchmark run needs only the samples that
overlap its execution window.

## Decision
Every sample is tagged with the active `run_id` (if any) and a wall-clock
timestamp. Correlation is a timestamp-window join in storage — no shared
in-memory state between monitor and runner.

## Consequences
Monitor and runner stay decoupled; a monitor restart or gap degrades
correlation gracefully instead of corrupting results.
