"""Baseline vs optimized verification from measured benchmark results.

Compares two /api/benchmark result dicts (ADR-007 measured values) and
classifies the change as improved / regressed / no_change — ADR-009/010:
only measured numbers are reported. Stateless.
shortcut: no noise threshold — a tiny positive delta counts as a
regression; add one when measured run-to-run noise matters.
"""


def _mean_s(result: dict, label: str) -> float:
    mean = result.get("mean_s")
    if isinstance(mean, bool) or not isinstance(mean, (int, float)):
        raise ValueError(f"{label}.mean_s must be a number")
    if mean <= 0:
        raise ValueError(f"{label}.mean_s must be > 0")
    return float(mean)


def verify(baseline: dict, optimized: dict) -> dict:
    if not isinstance(baseline, dict) or not isinstance(optimized, dict):
        raise ValueError("baseline and optimized must be benchmark result dicts")
    base = _mean_s(baseline, "baseline")
    opt = _mean_s(optimized, "optimized")
    for key in ("device", "size"):
        if key in baseline and key in optimized and baseline[key] != optimized[key]:
            raise ValueError(f"cannot compare {key}: {baseline[key]!r} vs {optimized[key]!r}")
    delta = opt - base
    verdict = "regressed" if delta > 0 else "improved" if delta < 0 else "no_change"
    return {
        "baseline_mean_s": base,
        "optimized_mean_s": opt,
        "delta_s": delta,
        "delta_pct": (delta / base) * 100.0,
        "verdict": verdict,
    }
