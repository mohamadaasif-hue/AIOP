"""In-memory workload profiler.

Runs a fixed-registry workload (ADR-006) and samples process CPU and
memory during its execution window, classifying the dominant
bottleneck from the measured numbers (ADR-009: evidence only, never
fabricated). Persistence is deferred; a SQLite store (ADR-004/008)
can later persist and correlate this same result shape across runs.
"""

import threading
import time
import uuid

import psutil

from app.workloads import REGISTRY, UnknownWorkload

_SAMPLE_S = 0.2
_CPU_BOUND_PCT = 70.0
_MEM_BOUND_MB = 256.0


def profile(name: str, raw_params: dict, timeout_s: float = 30.0) -> dict:
    try:
        fn, model = REGISTRY[name]
    except KeyError:
        raise UnknownWorkload(name) from None
    params = model(**raw_params)

    proc = psutil.Process()
    proc.cpu_percent()  # prime so the first real reading is not 0.0
    baseline_rss = proc.memory_info().rss

    stop = threading.Event()
    error: str | None = None

    def _run() -> None:
        nonlocal error
        try:
            fn(params, stop)
        except Exception as e:
            error = str(e)

    thread = threading.Thread(target=_run, daemon=True)
    start = time.time()
    deadline = start + timeout_s
    thread.start()

    samples: list[float] = []
    peak_rss = 0.0
    while thread.is_alive():
        if time.time() >= deadline:
            stop.set()  # cooperative stop; the in-flight iteration runs to completion
            break
        samples.append(proc.cpu_percent())
        peak_rss = max(peak_rss, proc.memory_info().rss)
        time.sleep(_SAMPLE_S)
    thread.join(timeout=5)

    duration = time.time() - start
    mean_pct = sum(samples) / len(samples) if samples else 0.0
    max_pct = max(samples) if samples else 0.0
    delta_mb = (peak_rss - baseline_rss) / 1e6

    if error is not None:
        bottleneck = "error"
    elif stop.is_set():
        bottleneck = "timed_out"
    elif mean_pct >= _CPU_BOUND_PCT:
        bottleneck = "cpu_bound"
    elif delta_mb >= _MEM_BOUND_MB:
        bottleneck = "memory_bound"
    else:
        bottleneck = "low_utilization"
    evidence = (
        f"cpu mean {mean_pct:.1f}% / max {max_pct:.1f}% over {len(samples)} samples; "
        f"rss delta {delta_mb:.1f} MB; duration {duration:.2f}s"
        + (f"; error: {error}" if error else "")
    )

    return {
        "profile_id": uuid.uuid4().hex[:12],
        "workload": name,
        "params": params.model_dump(),
        "status": "failed" if error else ("timed_out" if stop.is_set() else "completed"),
        "duration_s": round(duration, 3),
        "cpu": {"mean_pct": round(mean_pct, 1), "max_pct": round(max_pct, 1)},
        "memory": {
            "baseline_rss_mb": round(baseline_rss / 1e6, 1),
            "peak_rss_mb": round(peak_rss / 1e6, 1),
            "delta_rss_mb": round(delta_mb, 1),
        },
        "bottleneck": bottleneck,
        "evidence": evidence,
    }
