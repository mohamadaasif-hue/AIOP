# AIOP — AI Interface Optimization Platform

Hardware-aware performance engineering platform: detect → execute → monitor →
measure → profile → analyze → recommend → optimize → verify → report.

![AIOP Dashboard](documentation/dashboard.jpg)

## Status

All 9 phases complete. See `documentation/progress-tracker.md`.

## Quick start

```powershell
.\scripts\run.ps1
```

Starts backend on :8000 and frontend on :5173; Ctrl+C stops both.

## Development

### Backend

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000
```

API docs at http://localhost:8000/docs, health check at
`GET /api/health`.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Runs at http://localhost:5173 and connects to the backend on port 8000.

### Tests

```powershell
cd backend
.venv\Scripts\Activate.ps1
pytest
```

## Layout

```
backend/      FastAPI application (app/), tests/, requirements.txt
frontend/     Vite + React + TypeScript dashboard
documentation/ architecture diagrams, ADRs, progress tracker
benchmark_results/ exported benchmark CSV/JSON
scripts/       dev helpers
```
