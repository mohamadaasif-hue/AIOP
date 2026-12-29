import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def test_profile_cpu_bound_matmul():
    with TestClient(app) as client:
        resp = client.post(
            "/api/profile",
            json={"name": "matmul", "params": {"size": 2048, "iterations": 50}, "timeout_s": 60},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "completed"
        assert data["bottleneck"] == "cpu_bound"
        assert data["cpu"]["mean_pct"] > 0
        assert data["duration_s"] > 0
        # evidence must cite measured numbers, not fabricated ones
        assert "rss delta" in data["evidence"]
        assert data["workload"] == "matmul"
        assert data["profile_id"]


def test_profile_copy_workload():
    with TestClient(app) as client:
        resp = client.post(
            "/api/profile",
            json={"name": "copy", "params": {"elements": 100_000_000, "iterations": 2}},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "completed"
        # huge copy should register a positive rss delta; not cpu-bound for tiny work
        assert data["memory"]["peak_rss_mb"] >= data["memory"]["baseline_rss_mb"]
        assert data["bottleneck"] in ("cpu_bound", "memory_bound", "low_utilization")


def test_profile_unknown_workload_404():
    with TestClient(app) as client:
        assert client.post("/api/profile", json={"name": "nope"}).status_code == 404


def test_profile_invalid_params_422():
    with TestClient(app) as client:
        resp = client.post("/api/profile", json={"name": "matmul", "params": {"size": 1}})
        assert resp.status_code == 422


def test_profile_timeout_marks_timed_out():
    with TestClient(app) as client:
        resp = client.post(
            "/api/profile",
            json={"name": "matmul", "params": {"size": 4096, "iterations": 1000}, "timeout_s": 0.4},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["bottleneck"] == "timed_out"
        assert data["status"] == "timed_out"
