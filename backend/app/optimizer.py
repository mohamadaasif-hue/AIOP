"""Rule-based optimization recommendations from measured profiles.

Reads the Phase 5 profiler output (bottleneck field + evidence) and maps it
to a recommendation via a static rules table. Recommendations start PENDING;
approve/reject is one-shot (409 on a second attempt). In-memory store;
persistence deferred to ADR-004.
"""

import re
from dataclasses import dataclass

_PROFILE_ID_RE = re.compile(r"^[0-9a-f]{12}$")

# bottleneck -> (category, title, rationale, expected_effect)
RULES: dict[str, tuple[str, str, str, str]] = {
    "cpu_bound": (
        "algorithm",
        "Optimise compute path",
        "Profile reports a sustained high mean CPU — the workload is compute-bound.",
        "Reduce per-iteration work (vectorise, batch, or switch to a lower-complexity algorithm).",
    ),
    "memory_bound": (
        "memory",
        "Reduce working-set size",
        "Profile reports a large RSS delta — the workload is memory-bound.",
        "Stream / chunk data, lower precision, or reduce parallelism to cut peak memory.",
    ),
    "low_utilization": (
        "throughput",
        "Increase parallelism or workload",
        "Profile reports low mean CPU and small memory delta — neither resource is the bottleneck.",
        "Batch inputs, add parallel workers, or confirm the workload is representative of production.",
    ),
    "timed_out": (
        "stability",
        "Fix or shorten the timed-out run",
        "Profile reports a hard timeout — the workload did not finish within the window.",
        "Reduce workload size, raise the timeout, or add early-exit / convergence checks.",
    ),
    "error": (
        "stability",
        "Fix the workload error",
        "Profile reports an exception during the run — no valid performance data was collected.",
        "Inspect the error message, fix the root cause, and re-run the profile.",
    ),
}

@dataclass
class Recommendation:
    id: str
    profile_id: str
    workload: str
    category: str
    title: str
    rationale: str
    expected_effect: str
    status: str = "PENDING"

_STORE: dict[str, Recommendation] = {}
_COUNTER = 0

def reset() -> None:
    global _COUNTER
    _STORE.clear()
    _COUNTER = 0

def _check_profile(profile: dict) -> None:
    pid = profile.get("profile_id")
    if not isinstance(pid, str) or not _PROFILE_ID_RE.match(pid):
        raise ValueError("profile_id must be a 12-char lowercase hex string")
    wl = profile.get("workload")
    if not isinstance(wl, str) or not wl:
        raise ValueError("workload must be a non-empty string")
    if profile.get("bottleneck") not in RULES:
        raise ValueError(f"unknown bottleneck {profile.get('bottleneck')!r}")

def recommend(profile: dict) -> dict:
    _check_profile(profile)
    global _COUNTER
    _COUNTER += 1
    rec_id = f"rec-{_COUNTER:04d}"
    cat, title, rationale, effect = RULES[profile["bottleneck"]]
    rec = Recommendation(
        id=rec_id,
        profile_id=profile["profile_id"],
        workload=profile["workload"],
        category=cat,
        title=title,
        rationale=rationale,
        expected_effect=effect,
    )
    _STORE[rec_id] = rec
    return _dump(rec)

def get(rec_id: str) -> dict:
    if rec_id not in _STORE:
        raise KeyError(rec_id)
    return _dump(_STORE[rec_id])

def list_by_profile(profile_id: str) -> list[dict]:
    return [_dump(r) for r in _STORE.values() if r.profile_id == profile_id]

def _transition(rec_id: str, new_status: str) -> dict:
    rec = _STORE.get(rec_id)
    if rec is None:
        raise KeyError(rec_id)
    if rec.status != "PENDING":
        raise ValueError(f"{rec_id} is {rec.status}, not PENDING — one-shot transition")
    rec.status = new_status
    return _dump(rec)

def approve(rec_id: str) -> dict:
    return _transition(rec_id, "APPROVED")

def reject(rec_id: str) -> dict:
    return _transition(rec_id, "REJECTED")

def _dump(r: Recommendation) -> dict:
    return {
        "rec_id": r.id,
        "profile_id": r.profile_id,
        "workload": r.workload,
        "category": r.category,
        "title": r.title,
        "rationale": r.rationale,
        "expected_effect": r.expected_effect,
        "status": r.status,
    }
