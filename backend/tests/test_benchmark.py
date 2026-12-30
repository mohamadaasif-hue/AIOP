import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def test_benchmark_reports_adr007_stats():
    with TestClient(app) as client:
        resp = client.get("/api/benchmark", params={"size": 64, "iterations": 5})
    assert resp.status_code == 200
    data = resp.json()
    assert data["device"] == "cpu"
    assert data["size"] == 64
    assert data["iterations"] >= 5  # ADR-007 floor
    for key in ("min_s", "median_s", "mean_s", "max_s"):
        assert data[key] >= 0
    # min/median/mean/max are all within [min, max]; a skewed timing
    # distribution does not force median <= mean.
    for key in ("min_s", "median_s", "mean_s", "max_s"):
        assert data["min_s"] <= data[key] <= data["max_s"]


def test_benchmark_invalid_device_returns_422():
    with TestClient(app) as client:
        resp = client.get("/api/benchmark", params={"device": "tpu"})
    assert resp.status_code == 422


def test_benchmark_gpu_reports_measured_or_unavailable():
    # Live call into WSL; either measured ADR-007 stats or an honest
    # available:false with a reason (ADR-009/010), never a fabricated number.
    with TestClient(app) as client:
        resp = client.get("/api/benchmark", params={"device": "gpu", "size": 64, "iterations": 5})
    assert resp.status_code == 200
    data = resp.json()
    assert data["device"] == "gpu"
    if data.get("available") is False:
        assert data["reason"]
    else:
        for key in ("min_s", "median_s", "mean_s", "max_s"):
            assert data[key] >= 0
        assert data["gpu_name"]
        assert data["torch_version"]
