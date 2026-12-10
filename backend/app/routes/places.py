import math
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.database import Database

from ..database import get_db, next_id
from ..models import now_utc
from ..schemas import PlaceIn, PropertyPlacesIn
from ..security import host_user
from ..services import iso_dt

router = APIRouter(prefix="/api", tags=["places"])


def normalize_name(name: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", name.lower())).strip()


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 2)


def place_out(p: dict, dist_km: float | None = None) -> dict:
    data = {k: v for k, v in p.items() if k not in ("_id", "location")}
    data["created_at"] = iso_dt(p.get("created_at"))
    if dist_km is not None:
        data["distance_km"] = dist_km
    return data


@router.get("/places/search")
def search_places(
    q: str = "",
    category: str = "",
    state: str = "",
    pincode: str = "",
    db: Database = Depends(get_db),
):
    query: dict = {"approval_status": "approved"}
    if category:
        query["category"] = category
    if state:
        query["state"] = state
    if pincode:
        query["pincode"] = pincode.strip()
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"name": rx}, {"city": rx}, {"district": rx}, {"subcategory": rx}]
    docs = list(db.places.find(query).sort("name", 1).limit(50))
    return [place_out(p) for p in docs]


@router.get("/places/nearby")
def nearby_places(
    lat: float,
    lng: float,
    radius_km: float = Query(50, gt=0, le=500),
    category: str = "",
    db: Database = Depends(get_db),
):
    match: dict = {"approval_status": "approved"}
    if category:
        match["category"] = category
    docs = list(db.places.aggregate([
        {
            "$geoNear": {
                "near": {"type": "Point", "coordinates": [float(lng), float(lat)]},
                "distanceField": "dist_m",
                "maxDistance": radius_km * 1000,
                "query": match,
                "spherical": True,
            }
        },
        {"$limit": 50},
    ]))
    return [place_out(p, dist_km=round(p["dist_m"] / 1000, 2)) for p in docs]


@router.get("/places/suggestions")
def place_suggestions(
    name: str = "",
    pincode: str = "",
    lat: float | None = None,
    lng: float | None = None,
    db: Database = Depends(get_db),
):
    norm = normalize_name(name)
    conds = []
    if norm:
        conds.append({"normalized_name": {"$regex": re.escape(norm), "$options": "i"}})
    if pincode.strip():
        conds.append({"pincode": pincode.strip()})
    matches: dict[int, dict] = {}
    if conds:
        for p in db.places.find({"$or": conds}).limit(15):
            matches[p["id"]] = p
    if lat is not None and lng is not None:
        for p in db.places.aggregate([
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": [float(lng), float(lat)]},
                    "distanceField": "dist_m",
                    "maxDistance": 1000,
                    "spherical": True,
                }
            },
            {"$limit": 10},
        ]):
            matches[p["id"]] = p
    return [
        place_out(p, dist_km=haversine_km(lat, lng, p["latitude"], p["longitude"]) if (lat is not None and lng is not None) else None)
        for p in matches.values()
    ]


@router.post("/places", status_code=201)
def suggest_or_create_place(body: PlaceIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    norm = normalize_name(body.name)
    dup = db.places.find_one({"normalized_name": norm, "pincode": body.pincode.strip()}) if body.pincode.strip() else None
    if not dup:
        # Check within 150m with same normalized name
        nearby = list(db.places.aggregate([
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": [body.longitude, body.latitude]},
                    "distanceField": "dist_m",
                    "maxDistance": 150,
                    "query": {"normalized_name": norm},
                    "spherical": True,
                }
            },
            {"$limit": 1},
        ]))
        if nearby:
            dup = nearby[0]
    if dup:
        raise HTTPException(409, f"Similar place already exists: {dup['name']} (ID #{dup['id']}). Please select it instead.")

    data = body.model_dump()
    place = {
        "id": next_id("places"),
        "normalized_name": norm,
        "location": {"type": "Point", "coordinates": [body.longitude, body.latitude]},
        "approval_status": "approved" if user.get("role") == "admin" else "pending",
        "created_by": user["id"],
        "created_at": now_utc(),
        **data,
    }
    db.places.insert_one(place)
    return place_out(place)


@router.get("/host/places/{property_id}")
def get_property_places(property_id: int, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = db.listings.find_one({"id": property_id})
    if not listing or (listing["host_id"] != user["id"] and user.get("role") != "admin"):
        raise HTTPException(404, "Property not found")
    links = list(db.property_places.find({"property_id": property_id}))
    place_ids = [l["place_id"] for l in links]
    places = list(db.places.find({"id": {"$in": place_ids}})) if place_ids else []
    return {
        "property_id": property_id,
        "place_ids": place_ids,
        "places": [place_out(p, dist_km=haversine_km(listing["latitude"], listing["longitude"], p["latitude"], p["longitude"])) for p in places],
    }


@router.put("/host/places/{property_id}")
def save_property_places(property_id: int, body: PropertyPlacesIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = db.listings.find_one({"id": property_id})
    if not listing or (listing["host_id"] != user["id"] and user.get("role") != "admin"):
        raise HTTPException(404, "Property not found")
    valid_ids = [
        p["id"]
        for p in db.places.find({"id": {"$in": body.place_ids}, "approval_status": "approved"})
    ] if body.place_ids else []
    db.property_places.delete_many({"property_id": property_id})
    if valid_ids:
        db.property_places.insert_many([
            {"property_id": property_id, "place_id": pid, "added_by": user["id"], "created_at": now_utc()}
            for pid in valid_ids
        ])
    return {"property_id": property_id, "saved_place_ids": valid_ids}
