import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def _bench(mean_s: float, device="cpu", size=512) -> dict:
    return {"device": device, "size": size, "iterations": 5, "mean_s": mean_s}


def test_improved():
    with TestClient(app) as client:
        resp = client.post("/api/verify", json={"baseline": _bench(0.5), "optimized": _bench(0.25)})
        assert resp.status_code == 200
        body = resp.json()
        assert body["verdict"] == "improved"
        assert body["delta_s"] == -0.25
        assert body["delta_pct"] == -50.0


def test_regressed():
    with TestClient(app) as client:
        body = client.post("/api/verify", json={"baseline": _bench(0.25), "optimized": _bench(0.5)}).json()
        assert body["verdict"] == "regressed"
        assert body["delta_s"] == 0.25
        assert body["delta_pct"] == 100.0


def test_no_change():
    with TestClient(app) as client:
        body = client.post("/api/verify", json={"baseline": _bench(0.5), "optimized": _bench(0.5)}).json()
        assert body["verdict"] == "no_change"
        assert body["delta_s"] == 0.0


def test_bad_inputs_422():
    with TestClient(app) as client:
        missing_mean = client.post(
            "/api/verify", json={"baseline": {"device": "cpu"}, "optimized": _bench(0.25)}
        )
        assert missing_mean.status_code == 422
        zero_mean = client.post("/api/verify", json={"baseline": _bench(0.0), "optimized": _bench(0.25)})
        assert zero_mean.status_code == 422
        mismatch = client.post(
            "/api/verify", json={"baseline": _bench(0.5, size=512), "optimized": _bench(0.5, size=1024)}
        )
        assert mismatch.status_code == 422
