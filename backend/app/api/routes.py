from fastapi import APIRouter

api_router = APIRouter(prefix="/api")


@api_router.get("/health")
def health() -> dict:
    return {"status": "ok"}
