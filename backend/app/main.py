import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from . import cache
from .config import CORS_ORIGINS, DEMO_MODE, UPLOAD_DIR
from .database import Base, SessionLocal, engine
from .routes import admin, auth, bookings, host, listings, manager, misc, reviews
from .seed import seed

Path(UPLOAD_DIR).mkdir(parents=True, exist_ok=True)


def init_db():
    print("[Startup] Connecting to database...", flush=True)
    for attempt in range(5):
        try:
            with engine.begin() as conn:
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
            break
        except OperationalError as exc:
            print(f"[Startup] DB connection failed (attempt {attempt + 1}/5): {exc}", flush=True)
            if attempt == 4:
                raise
            time.sleep(2)
    print("[Startup] Creating tables and running migrations...", flush=True)
    Base.metadata.create_all(engine)
    # Safe additive migrations for existing databases
    with engine.begin() as conn:
        for stmt in (
            "ALTER TABLE users ALTER COLUMN role TYPE VARCHAR(24)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(200)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_method VARCHAR(30)",
            "ALTER TABLE listings ADD COLUMN IF NOT EXISTS manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL",
            "ALTER TABLE messages ADD COLUMN IF NOT EXISTS channel VARCHAR(20) NOT NULL DEFAULT 'gharstay'",
            "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE",
        ):
            conn.execute(text(stmt))
    if DEMO_MODE:  # sample data and demo accounts are never created in production
        with SessionLocal() as db:
            if seed(db):
                cache.bump_listings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="GharStay API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
for module in (auth, listings, bookings, reviews, host, admin, manager, misc):
    app.include_router(module.router)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
