import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.optimizer import reset  # noqa: E402

PROFILE = {
    "profile_id": "abc123def456",
    "workload": "matmul",
    "bottleneck": "cpu_bound",
    "evidence": "cpu mean 85.0% / max 99.0% over 10 samples; rss delta 1.0 MB; duration 1.00s",
}

def _recommend(client: TestClient, profile: dict) -> dict:
    resp = client.post("/api/optimizer/recommend", json={"profile": profile})
    assert resp.status_code == 200
    return resp.json()

def test_full_lifecycle():
    reset()
    with TestClient(app) as client:
        rec = _recommend(client, PROFILE)
        assert rec["status"] == "PENDING"
        assert rec["rec_id"].startswith("rec-")
        rec_id = rec["rec_id"]

        assert client.post(f"/api/optimizer/recommendations/{rec_id}/approve").status_code == 200
        assert client.post(f"/api/optimizer/recommendations/{rec_id}/approve").status_code == 409
        assert client.post(f"/api/optimizer/recommendations/{rec_id}/reject").status_code == 409
        assert client.get(f"/api/optimizer/recommendations/{rec_id}").json()["status"] == "APPROVED"

        listed = client.get("/api/optimizer/profiles/abc123def456").json()
        assert [x["rec_id"] for x in listed] == [rec_id]

def test_missing_profile_id_422():
    reset()
    with TestClient(app) as client:
        assert client.post("/api/optimizer/recommend", json={"profile": {"workload": "matmul"}}).status_code == 422

def test_unknown_bottleneck_422():
    reset()
    with TestClient(app) as client:
        bad = dict(PROFILE, bottleneck="nonsense")
        assert client.post("/api/optimizer/recommend", json={"profile": bad}).status_code == 422

def test_unknown_rec_404_and_empty_listing():
    reset()
    with TestClient(app) as client:
        assert client.get("/api/optimizer/recommendations/missing").status_code == 404
        assert client.post("/api/optimizer/recommendations/missing/approve").status_code == 404
        assert client.get("/api/optimizer/profiles/zzz999zzz000").json() == []
