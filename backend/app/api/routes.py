from fastapi import APIRouter, HTTPException, WebSocket
from pydantic import BaseModel
from pydantic import ValidationError as PydanticValidationError

from app.benchmark import run_matmul_benchmark
from app.hardware import detect
from app.profiler import profile as profile_workload
from app.telemetry import monitor
from app.workloads import UnknownRun, UnknownWorkload, manager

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


class StartWorkload(BaseModel):
    name: str
    params: dict = {}
    timeout_s: float = 30.0


@api_router.post("/workloads")
def start_workload(body: StartWorkload) -> dict:
    try:
        return manager.start(body.name, body.params, body.timeout_s)
    except UnknownWorkload as e:
        raise HTTPException(404, f"unknown workload '{e.name}'") from e
    except PydanticValidationError as e:
        raise HTTPException(422, str(e)) from e


@api_router.get("/workloads")
def list_workloads() -> list:
    return manager.list_runs()


@api_router.get("/workloads/{run_id}")
def get_workload(run_id: str) -> dict:
    try:
        return manager.get_run(run_id)
    except UnknownRun:
        raise HTTPException(404, "unknown run") from None


@api_router.post("/workloads/{run_id}/stop")
def stop_workload(run_id: str) -> dict:
    try:
        return manager.stop(run_id)
    except UnknownRun:
        raise HTTPException(404, "unknown run") from None


@api_router.post("/profile")
def profile(body: StartWorkload) -> dict:
    try:
        return profile_workload(body.name, body.params, body.timeout_s)
    except UnknownWorkload as e:
        raise HTTPException(404, f"unknown workload '{e.name}'") from e
    except PydanticValidationError as e:
        raise HTTPException(422, str(e)) from e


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
