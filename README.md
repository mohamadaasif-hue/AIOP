# AIOP — AI Interface Optimization Platform

Hardware-aware performance engineering platform: detect → execute → monitor →
measure → profile → analyze → recommend → optimize → verify → report.

## Status

Phase 0 (foundation) in progress. See `documentation/progress-tracker.md`.

## Development

### Backend

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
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
