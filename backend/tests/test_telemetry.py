import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.telemetry import monitor  # noqa: E402


def test_sample_shape_and_correlation():
    s = asyncio.run(monitor.sample_now())
    assert s["type"] == "sample"
    assert s["run_id"] == monitor.run_id
    assert s["ts"] > 0
    assert "cpu" in s and "memory" in s and "gpu" in s
    assert isinstance(s["memory"]["total_bytes"], int)


def test_sample_gpu_gated_when_no_nvidia_smi(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda *a, **k: None)
    s = asyncio.run(monitor.sample_now())
    assert s["gpu"]["available"] is False
    assert s["gpu"]["driver_version"] is None
    assert s["gpu"]["gpus"] == []


def test_ws_handshake_registers_client():
    with TestClient(app) as client:
        before = len(monitor._clients)
        with client.websocket_connect("/api/telemetry"):
            assert len(monitor._clients) == before + 1
        assert len(monitor._clients) == before
