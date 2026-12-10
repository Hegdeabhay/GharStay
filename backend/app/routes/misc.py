import secrets
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pymongo.database import Database

from .. import cache
from ..config import DEMO_MODE, GOOGLE_CLIENT_ID, RAZORPAY_ENABLED, UPLOAD_DIR
from ..database import get_db
from ..schemas import STATES
from ..security import current_user

router = APIRouter(prefix="/api", tags=["misc"])

MAX_UPLOAD = 5 * 1024 * 1024


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/config")
def config():
    return {
        "demo_mode": DEMO_MODE,
        "google_client_id": GOOGLE_CLIENT_ID,
        "razorpay": RAZORPAY_ENABLED,
        "states": STATES,
    }


@router.get("/geocode")
def geocode(q: str = Query(min_length=2, max_length=100)):
    key = f"geo:{q.strip().lower()}"
    if (hit := cache.get_json(key)) is not None:
        return hit
    try:
        if not cache.client.set("geo:throttle", "1", nx=True, ex=1):
            raise HTTPException(429, "Please retry in a second")
    except HTTPException:
        raise
    except Exception:
        pass
    try:
        res = httpx.get(
            "https://nominatim.openstreetmap.org/search",
            params={"q": q, "format": "json", "countrycodes": "in", "limit": 5},
            headers={"User-Agent": "GharStay-demo/1.0"},
            timeout=8,
        )
        res.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(502, "Location search is unavailable")
    result = [{"name": r["display_name"], "lat": float(r["lat"]), "lng": float(r["lon"])} for r in res.json()]
    cache.set_json(key, result, ttl=86400)
    return result


@router.get("/experiences")
def experiences(state: str = "", category: str = "", db: Database = Depends(get_db)):
    query: dict = {}
    if state:
        query["state"] = state
    if category:
        query["category"] = category
    docs = list(db.experiences.find(query).sort("id", 1))
    host_ids = {d["host_id"] for d in docs}
    hosts = {u["id"]: u for u in db.users.find({"id": {"$in": list(host_ids)}})} if host_ids else {}
    return [
        {
            "id": e["id"],
            "title": e["title"],
            "city": e["city"],
            "state": e["state"],
            "price": e["price"],
            "duration": e["duration"],
            "category": e["category"],
            "description": e.get("description", ""),
            "image": e.get("image", ""),
            "host_name": hosts.get(e["host_id"], {}).get("name", "Host"),
        }
        for e in docs
    ]


@router.post("/uploads", status_code=201)
def upload(file: UploadFile = File(...), user: dict = Depends(current_user)):
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Photo must be under 5 MB")
    if data.startswith(b"\xff\xd8\xff"):
        ext = ".jpg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = ".png"
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        ext = ".webp"
    else:
        raise HTTPException(415, "Only JPG, PNG or WEBP photos are allowed")
    name = secrets.token_hex(16) + ext
    (Path(UPLOAD_DIR) / name).write_bytes(data)
    return {"url": f"/uploads/{name}"}
