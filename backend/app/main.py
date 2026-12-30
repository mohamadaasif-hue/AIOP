import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import api_router
from app.telemetry import monitor


@asynccontextmanager
async def lifespan(application: FastAPI):
    monitor.start()
    yield
    await monitor.stop()


def create_app() -> FastAPI:
    application = FastAPI(title="AIOP", version="0.1.0", lifespan=lifespan)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://localhost:5175"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.include_router(api_router)
    return application


app = create_app()
