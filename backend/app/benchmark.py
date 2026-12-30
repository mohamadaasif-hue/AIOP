"""CPU matrix-multiplication benchmark.

Reproducible measurements per ADR-007: warm-up before timing,
`time.perf_counter()`, >= 5 timed iterations, min/median/mean/max, and
no fabricated numbers. Inputs are seeded so runs are comparable.
The GPU (torch) path (Phase 8) runs in a WSL worker and reports
`available: false` with a reason when unreachable (ADR-009/010).
"""

import json
import statistics
import subprocess
import time
from pathlib import Path

import numpy as np

_WARMUP = 2
_MIN_ITERATIONS = 5
_WSL_DISTRO = "Ubuntu"
_WSL_PYTHON = "/home/user/aiop-venv/bin/python"


def _wsl_worker_path() -> str:
    win = str(Path(__file__).resolve().parents[1] / "scripts" / "wsl_gpu_worker.py")
    return f"/mnt/{win[0].lower()}" + win[2:].replace("\\", "/")


def run_matmul_benchmark_gpu(size: int = 512, iterations: int = 5) -> dict:
    """Time square matrix multiplication on the GPU via the WSL worker (ADR-007).

    PyTorch's native DLLs are blocked by this machine's app-control policy,
    so the measurement runs in WSL Ubuntu and returns the same dict shape as
    run_matmul_benchmark.
    """
    iterations = max(iterations, _MIN_ITERATIONS)
    cmd = ["wsl", "-d", _WSL_DISTRO, _WSL_PYTHON, _wsl_worker_path(),
           str(size), str(iterations), str(_WARMUP)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise RuntimeError(f"WSL GPU worker unavailable: {e}") from e
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or f"WSL GPU worker failed: {proc.stdout.strip()}")
    return json.loads(proc.stdout)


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
