# ADR-005: ROBOFLOW runs as an independent asyncio task

Status: Accepted

## Context
Hardware sampling must not perturb benchmark timings. If the monitor lived
inside the benchmark loop, its own cost would land on the measurements it is
trying to capture.

## Decision
ROBOFLOW is a background asyncio task sampling at 1 Hz, started at app
startup, independent of benchmark execution.

## Alternatives
- Threaded sampler — Python GIL + NPU/CUDA calls make a thread more complex
  than an async loop for I/O-bound polling.
- In-loop sampling — contaminates the measurements (rejected).

## Consequences
Sampling continues during idle, benchmark, and workload runs; failure of a
single source (e.g. GPU unavailable) emits `null`/`unsupported`, never a
crash.
