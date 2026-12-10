from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import cache
from .config import CORS_ORIGINS, DEMO_MODE, UPLOAD_DIR
from .database import client, db, ensure_indexes, migrate_existing_data
from .routes import admin, auth, bookings, guest, host, listings, manager, misc, notifications, places, reviews, support
from .seed import seed

Path(UPLOAD_DIR).mkdir(parents=True, exist_ok=True)


def init_db():
    print("[Startup] Connecting to MongoDB Atlas...", flush=True)
    client.admin.command("ping")
    print("[Startup] Ensuring MongoDB indexes...", flush=True)
    ensure_indexes()
    if DEMO_MODE:  # sample data and demo accounts are never created in production
        if seed(db):
            cache.bump_listings()
    migrate_existing_data()
    print("[Startup] MongoDB ready.", flush=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="GharStay API", version="2.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


for module in (auth, listings, bookings, reviews, host, guest, admin, manager, places, support, notifications, misc):
    app.include_router(module.router)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
