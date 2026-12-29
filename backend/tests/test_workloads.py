import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def _wait_status(client, run_id, wanted, deadline_s=20):
    deadline = time.monotonic() + deadline_s
    last = None
    while time.monotonic() < deadline:
        last = client.get(f"/api/workloads/{run_id}").json()
        if last["status"] == wanted:
            return last
        time.sleep(0.05)
    raise AssertionError(f"run {run_id} never reached '{wanted}' (last={last})")


def test_matmul_lifecycle():
    with TestClient(app) as client:
        resp = client.post(
            "/api/workloads",
            json={"name": "matmul", "params": {"size": 64, "iterations": 1}},
        )
        assert resp.status_code == 200
        run_id = resp.json()["run_id"]
        data = _wait_status(client, run_id, "completed")
        assert data["finished_at"] >= data["started_at"]
        runs = client.get("/api/workloads").json()
        assert any(r["run_id"] == run_id for r in runs)


def test_copy_workload():
    with TestClient(app) as client:
        resp = client.post(
            "/api/workloads",
            json={"name": "copy", "params": {"elements": 1024, "iterations": 2}},
        )
        run_id = resp.json()["run_id"]
        assert _wait_status(client, run_id, "completed")["status"] == "completed"


def test_stop_requested_run():
    with TestClient(app) as client:
        resp = client.post(
            "/api/workloads",
            json={"name": "matmul", "params": {"size": 2048, "iterations": 10_000}},
        )
        run_id = resp.json()["run_id"]
        client.post(f"/api/workloads/{run_id}/stop")
        data = _wait_status(client, run_id, "stopped")
        assert data["status"] == "stopped"


def test_timeout_marks_timed_out():
    with TestClient(app) as client:
        resp = client.post(
            "/api/workloads",
            json={
                "name": "matmul",
                "params": {"size": 4096, "iterations": 1000},
                "timeout_s": 0.3,
            },
        )
        run_id = resp.json()["run_id"]
        data = _wait_status(client, run_id, "timed_out", deadline_s=60)
        assert data["status"] == "timed_out"


def test_unknown_workload_and_run():
    with TestClient(app) as client:
        assert client.post("/api/workloads", json={"name": "nope"}).status_code == 404
        assert client.get("/api/workloads/deadbeef").status_code == 404
        assert client.post("/api/workloads/deadbeef/stop").status_code == 404


def test_invalid_params_rejected():
    with TestClient(app) as client:
        resp = client.post(
            "/api/workloads",
            json={"name": "matmul", "params": {"size": 1}},  # below ge=32
        )
        assert resp.status_code == 422
