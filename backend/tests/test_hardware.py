import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.hardware import detect  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def test_hardware_endpoint_shape():
    response = client.get("/api/hardware")
    assert response.status_code == 200
    body = response.json()
    for key in ("cpu", "memory", "gpu"):
        assert key in body
    cpu = body["cpu"]
    assert isinstance(cpu["logical_cores"], int) and cpu["logical_cores"] > 0
    assert body["memory"]["total_bytes"] > 0
    gpu = body["gpu"]
    assert isinstance(gpu["available"], bool)
    if gpu["available"]:
        assert gpu["gpus"]  # at least one GPU when available
    else:
        assert gpu["gpus"] == []


def test_gpu_gated_when_no_nvidia_smi(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda *a, **k: None)
    gpu = detect()["gpu"]
    assert gpu["available"] is False
    assert gpu["driver_version"] is None
    assert gpu["gpus"] == []
