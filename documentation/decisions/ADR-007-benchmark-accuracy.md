# ADR-007: Benchmark measurement protocol

Status: Accepted

## Context
Numbers the platform produces must be trustworthy and comparable across
runs; fabricated or noisy data is the biggest risk in a performance tool.

## Decision
Every benchmark: (1) warmup iterations before timing, (2)
`torch.cuda.synchronize()` before the stop clock on GPU paths, (3)
`time.perf_counter()`, (4) N ≥ 5 timed iterations, (5) report
min / median / mean / max. No fake or simulated numbers in real runs;
simulated demo data must be explicitly labeled.

## Consequences
Consistent, defensible metrics; the protocol is documented so future
workloads follow the same rules.
