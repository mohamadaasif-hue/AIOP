"""Live hardware detection.

Reads the actual machine at call time (ADR-010: no hardcoded specs).
GPU is detected via `nvidia-smi`; if it is absent the GPU block reports
`available: false` and leaves measurements out (ADR-009: never fabricate
capability for hardware that is not present).
"""

import platform
import shutil
import subprocess

import psutil

_NVIDIA_SMI_TIMEOUT_S = 10
_GPU_FIELDS = (
    "name,driver_version,memory.total,memory.used,memory.free,"
    "utilization.gpu,temperature.gpu"
)


def _to_int(value: str) -> int | None:
    try:
        return int(value)
    except ValueError:
        return None


def _cpu_info() -> dict:
    freq = psutil.cpu_freq()
    return {
        "model": platform.processor() or "unknown",
        "physical_cores": psutil.cpu_count(logical=False),
        "logical_cores": psutil.cpu_count(logical=True),
        "current_freq_mhz": freq.current if freq else None,
        "max_freq_mhz": freq.max if freq else None,
    }


def _memory_info() -> dict:
    vm = psutil.virtual_memory()
    return {"total_bytes": vm.total, "available_bytes": vm.available}


def _gpu_info() -> dict:
    nvidia_smi = shutil.which("nvidia-smi")
    if nvidia_smi is None:
        return {"available": False, "driver_version": None, "gpus": []}
    try:
        out = subprocess.run(
            [nvidia_smi, f"--query-gpu={_GPU_FIELDS}", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=_NVIDIA_SMI_TIMEOUT_S,
            check=True,
        ).stdout
    except (subprocess.SubprocessError, OSError):
        return {"available": False, "driver_version": None, "gpus": []}

    gpus: list[dict] = []
    driver: str | None = None
    for line in out.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 7:
            continue
        name, drv, mem_total, mem_used, mem_free, util, temp = parts[:7]
        driver = drv if driver is None else driver
        gpus.append(
            {
                "name": name,
                "memory_total_mb": _to_int(mem_total),
                "memory_used_mb": _to_int(mem_used),
                "memory_free_mb": _to_int(mem_free),
                "utilization_pct": _to_int(util),
                "temperature_c": _to_int(temp),
            }
        )

    if not gpus:
        return {"available": False, "driver_version": None, "gpus": []}
    return {"available": True, "driver_version": driver, "gpus": gpus}


def gpu_state() -> dict:
    """Gated GPU reading (ADR-009): `nvidia-smi` absent or failed means
    `available: false` and no fabricated fields."""
    return _gpu_info()


def detect() -> dict:
    """Return a structured snapshot of the machine's CPU, memory and GPU."""
    return {"cpu": _cpu_info(), "memory": _memory_info(), "gpu": gpu_state()}
