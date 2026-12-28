"""ROBOFLOW live telemetry.

An independent 1 Hz monitor task (ADR-005) samples CPU, memory and GPU
and broadcasts each sample to connected WebSocket clients (ADR-003).
Samples carry `run_id` plus a wall-clock timestamp for correlation
(ADR-008). When GPU hardware is absent or `nvidia-smi` fails, samples
report `gpu.available: false` with no fabricated values (ADR-009).
"""

import asyncio
import time
import uuid

import psutil
from fastapi import WebSocket

from app.hardware import gpu_state

psutil.cpu_percent()  # prime so the first real reading is not 0.0

_INTERVAL_S = 1.0


def _sample() -> dict:
    """One blocking hardware sample; run off the event loop."""
    freq = psutil.cpu_freq()
    vm = psutil.virtual_memory()
    return {
        "ts": time.time(),
        "cpu": {
            "utilization_pct": psutil.cpu_percent(interval=None),
            "current_freq_mhz": freq.current if freq else None,
        },
        "memory": {
            "used_bytes": vm.total - vm.available,
            "total_bytes": vm.total,
        },
        "gpu": gpu_state(),
    }


class TelemetryMonitor:
    def __init__(self) -> None:
        self.run_id = uuid.uuid4().hex
        self._clients: set[WebSocket] = set()
        self._task: asyncio.Task | None = None

    def connect(self, ws: WebSocket) -> None:
        self._clients.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self._clients.discard(ws)

    async def sample_now(self) -> dict:
        try:
            payload = await asyncio.to_thread(_sample)
        except Exception:
            payload = {
                "ts": time.time(),
                "cpu": {"utilization_pct": None, "current_freq_mhz": None},
                "memory": {"used_bytes": None, "total_bytes": None},
                "gpu": {"available": False, "driver_version": None, "gpus": []},
            }
        return {"type": "sample", "run_id": self.run_id, **payload}

    def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _run(self) -> None:
        while True:
            payload = await self.sample_now()
            for ws in list(self._clients):
                try:
                    await ws.send_json(payload)
                except Exception:
                    self.disconnect(ws)
            await asyncio.sleep(_INTERVAL_S)


monitor = TelemetryMonitor()
