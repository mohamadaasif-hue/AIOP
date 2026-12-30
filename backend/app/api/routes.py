from fastapi import APIRouter, HTTPException, WebSocket
from pydantic import BaseModel
from pydantic import ValidationError as PydanticValidationError

from app.benchmark import run_matmul_benchmark, run_matmul_benchmark_gpu
from app.hardware import detect
from app.optimizer import approve, get, list_by_profile, recommend, reject
from app.profiler import profile as profile_workload
from app.telemetry import monitor
from app.verification import verify
from app.workloads import UnknownRun, UnknownWorkload, manager

api_router = APIRouter(prefix="/api")


@api_router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@api_router.get("/hardware")
def hardware() -> dict:
    return detect()


@api_router.get("/benchmark")
def benchmark(size: int = 512, iterations: int = 5, device: str = "cpu") -> dict:
    if device == "cpu":
        return run_matmul_benchmark(size=size, iterations=iterations)
    if device != "gpu":
        raise HTTPException(422, "device must be 'cpu' or 'gpu'")
    try:
        return run_matmul_benchmark_gpu(size=size, iterations=iterations)
    except RuntimeError as e:
        # ADR-009/010: report the unavailability, never a fabricated number.
        return {"device": "gpu", "available": False, "reason": str(e)}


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


class OptimizeBody(BaseModel):
    profile: dict


@api_router.post("/optimizer/recommend")
def optimizer_recommend(body: OptimizeBody) -> dict:
    try:
        return recommend(body.profile)
    except (ValueError, TypeError) as e:
        raise HTTPException(422, str(e)) from e


@api_router.get("/optimizer/profiles/{profile_id}")
def optimizer_list(profile_id: str) -> list:
    return list_by_profile(profile_id)


@api_router.get("/optimizer/recommendations/{rec_id}")
def optimizer_get(rec_id: str) -> dict:
    try:
        return get(rec_id)
    except KeyError:
        raise HTTPException(404, "unknown recommendation") from None


@api_router.post("/optimizer/recommendations/{rec_id}/approve")
def optimizer_approve(rec_id: str) -> dict:
    try:
        return approve(rec_id)
    except KeyError:
        raise HTTPException(404, "unknown recommendation") from None
    except ValueError as e:
        raise HTTPException(409, str(e)) from e


@api_router.post("/optimizer/recommendations/{rec_id}/reject")
def optimizer_reject(rec_id: str) -> dict:
    try:
        return reject(rec_id)
    except KeyError:
        raise HTTPException(404, "unknown recommendation") from None
    except ValueError as e:
        raise HTTPException(409, str(e)) from e


class VerifyBody(BaseModel):
    baseline: dict
    optimized: dict


@api_router.post("/verify")
def verify_endpoint(body: VerifyBody) -> dict:
    try:
        return verify(body.baseline, body.optimized)
    except ValueError as e:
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
