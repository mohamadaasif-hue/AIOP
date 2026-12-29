"""CPU matrix-multiplication benchmark.

Reproducible measurements per ADR-007: warm-up before timing,
`time.perf_counter()`, >= 5 timed iterations, min/median/mean/max, and
no fabricated numbers. Inputs are seeded so runs are comparable.
The GPU (torch) path arrives with Phase 8 AI Inference.
"""

import statistics
import time

import numpy as np

_WARMUP = 2
_MIN_ITERATIONS = 5


def run_matmul_benchmark(size: int = 512, iterations: int = 5) -> dict:
    """Time square matrix multiplication on the CPU (ADR-007 protocol)."""
    iterations = max(iterations, _MIN_ITERATIONS)
    a = np.random.default_rng(0).standard_normal((size, size))
    b = np.random.default_rng(1).standard_normal((size, size))
    for _ in range(_WARMUP):
        a @ b
    times = []
    for _ in range(iterations):
        start = time.perf_counter()
        a @ b
        times.append(time.perf_counter() - start)
    times.sort()
    return {
        "device": "cpu",
        "size": size,
        "iterations": iterations,
        "min_s": times[0],
        "median_s": times[len(times) // 2],
        "mean_s": statistics.fmean(times),
        "max_s": times[-1],
    }
