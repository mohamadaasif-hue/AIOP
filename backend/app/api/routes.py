from fastapi import APIRouter

from app.hardware import detect

api_router = APIRouter(prefix="/api")


@api_router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@api_router.get("/hardware")
def hardware() -> dict:
    return detect()
