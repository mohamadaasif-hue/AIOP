# AIOP System Overview

## Components

- **API layer** — FastAPI REST (`/api/*`) + WebSocket (`/api/ws/telemetry`).
- **Modules** — hardware detection, ROBOFLOW monitor, benchmark engine,
  workload manager, profiler, analysis, optimization, verification,
  inference, reporting.
- **ROBOFLOW** — independent asyncio task, 1 Hz sampling of
  CPU/GPU/RAM via psutil + nvidia-smi; tagged with active `run_id`.
- **Store** — SQLite (`backend/data/aiop.db`), WAL mode.
- **Frontend** — React + TypeScript dashboard on :5173, talks to API on
  :8000.

## Core loop

DETECT → EXECUTE → MONITOR → MEASURE → PROFILE → ANALYZE → RECOMMEND →
OPTIMIZE → VERIFY → REPORT

## Diagram

```mermaid
graph TD
    UI["Dashboard (React, :5173)"]
    API["FastAPI (:8000)"]
    WS["WebSocket /api/ws/telemetry"]
    HW["Hardware Detection<br/>(psutil + nvidia-smi)"]
    RBF["ROBOFLOW monitor<br/>(asyncio, 1 Hz)"]
    WM["Workload / Benchmark Manager"]
    PF["Profiler + Analysis"]
    OP["Optimization + Verification"]
    INF["Inference (PyTorch)"]
    DB[("SQLite (WAL)")]

    UI -->|"REST"| API
    UI <-->|"live samples"| WS
    API --> WM
    API --> PF
    API --> OP
    API --> INF
    WM --> DB
    RBF -->|"run_id + timestamp"| DB
    HW --> DB
    RBF -.->|"independent"| WM
    PF --> DB
```

Telemetry correlates to runs by `run_id` + timestamp window (ADR-008), not
shared memory. Missing NVIDIA capability degrades to
`unsupported`, never fake data (ADR-009/010).
