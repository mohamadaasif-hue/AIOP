"""Workload manager (ADR-006): fixed typed registry, no user code.

Every run executes in a daemon thread, checks a cooperative stop flag
between iterations, and is killed by a hard timeout. New workload types
are added to REGISTRY here, never via user-supplied code.
"""

import threading
import time
import uuid
from typing import Callable

import numpy as np
from pydantic import BaseModel, Field


class MatmulParams(BaseModel):
    size: int = Field(512, ge=32, le=4096)
    iterations: int = Field(5, ge=1, le=10_000)


class CopyParams(BaseModel):
    elements: int = Field(1_000_000, ge=1024, le=100_000_000)
    iterations: int = Field(5, ge=1, le=10_000)


def _run_matmul(params: MatmulParams, stop: threading.Event) -> None:
    a = np.random.default_rng(0).standard_normal((params.size, params.size))
    b = np.random.default_rng(1).standard_normal((params.size, params.size))
    for _ in range(params.iterations):
        if stop.is_set():
            return
        a @ b


def _run_copy(params: CopyParams, stop: threading.Event) -> None:
    src = np.zeros(params.elements, dtype=np.float64)
    dst = np.empty_like(src)
    for _ in range(params.iterations):
        if stop.is_set():
            return
        np.copyto(dst, src)


REGISTRY: dict[str, tuple[Callable, type[BaseModel]]] = {
    "matmul": (_run_matmul, MatmulParams),
    "copy": (_run_copy, CopyParams),
}


class UnknownWorkload(Exception):
    def __init__(self, name: str) -> None:
        super().__init__(name)
        self.name = name


class UnknownRun(Exception):
    pass


_PUBLIC_KEYS = ("run_id", "name", "params", "status", "started_at", "finished_at")


class WorkloadManager:
    def __init__(self) -> None:
        self._runs: dict[str, dict] = {}
        self._lock = threading.Lock()

    def start(self, name: str, raw_params: dict, timeout_s: float = 30.0) -> dict:
        try:
            fn, model = REGISTRY[name]
        except KeyError:
            raise UnknownWorkload(name) from None
        params = model(**raw_params)
        run_id = uuid.uuid4().hex[:12]
        run = {
            "run_id": run_id,
            "name": name,
            "params": params.model_dump(),
            "status": "running",
            "started_at": time.time(),
            "finished_at": None,
            "_fn": fn,
            "_params": params,
            "_stop": threading.Event(),
            "_stop_requested": False,
        }
        with self._lock:
            self._runs[run_id] = run
        threading.Thread(
            target=self._execute, args=(run_id, timeout_s), daemon=True
        ).start()
        return self.get_run(run_id)

    def stop(self, run_id: str) -> dict:
        with self._lock:
            run = self._runs.get(run_id)
            if run is None:
                raise UnknownRun(run_id)
            if run["status"] == "running":
                run["_stop_requested"] = True
                run["_stop"].set()
        return self.get_run(run_id)

    def get_run(self, run_id: str) -> dict:
        with self._lock:
            run = self._runs.get(run_id)
            if run is None:
                raise UnknownRun(run_id)
            return {k: run[k] for k in _PUBLIC_KEYS}

    def list_runs(self) -> list:
        with self._lock:
            return [
                {k: run[k] for k in _PUBLIC_KEYS} for run in self._runs.values()
            ]

    def _execute(self, run_id: str, timeout_s: float) -> None:
        with self._lock:
            run = self._runs[run_id]
            stop = run["_stop"]
        timer = threading.Timer(timeout_s, stop.set)
        timer.start()
        try:
            run["_fn"](run["_params"], stop)
        finally:
            timer.cancel()
            with self._lock:
                if run["status"] == "running":
                    if run["_stop_requested"]:
                        run["status"] = "stopped"
                    elif stop.is_set():
                        run["status"] = "timed_out"
                    else:
                        run["status"] = "completed"
                    run["finished_at"] = time.time()


manager = WorkloadManager()
