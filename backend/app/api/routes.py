from fastapi import APIRouter, WebSocket

from app.benchmark import run_matmul_benchmark
from app.hardware import detect
from app.telemetry import monitor

api_router = APIRouter(prefix="/api")


@api_router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@api_router.get("/hardware")
def hardware() -> dict:
    return detect()


@api_router.get("/benchmark")
def benchmark(size: int = 512, iterations: int = 5) -> dict:
    return run_matmul_benchmark(size=size, iterations=iterations)


@api_router.websocket("/telemetry")
async def telemetry_ws(ws: WebSocket) -> None:
    await ws.accept()
    monitor.connect(ws)
    try:
        # The server pushes samples; the client need only keep the socket open.
        while True:
            await ws.receive_text()
    except Exception:
        pass
    finally:
        monitor.disconnect(ws)
