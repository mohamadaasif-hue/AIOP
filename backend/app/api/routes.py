from fastapi import APIRouter, WebSocket

from app.hardware import detect
from app.telemetry import monitor

api_router = APIRouter(prefix="/api")


@api_router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@api_router.get("/hardware")
def hardware() -> dict:
    return detect()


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
