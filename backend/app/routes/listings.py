import re
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.database import Database

from .. import cache
from ..config import AUTO_APPROVE_LISTINGS
from ..database import get_db, next_id
from ..models import now_utc
from ..schemas import NORTHEAST, ListingIn
from ..security import current_user, host_user, optional_user
from ..services import iso_dt, listing_out, refresh_statuses, unavailable_days

router = APIRouter(prefix="/api", tags=["listings"])


def _regex(text: str):
    return {"$regex": re.escape(text.strip()), "$options": "i"}


@router.get("/listings")
def search(
    state: str = "", city: str = "", q: str = "", region: str = "", category: str = "",
    property_type: str = "", food: str = "", amenities: str = "",
    min_price: int | None = Query(None, ge=0), max_price: int | None = Query(None, ge=0),
    guests: int | None = Query(None, ge=1), check_in: date | None = None, check_out: date | None = None,
    lat: float | None = None, lng: float | None = None, radius_km: float = Query(100, gt=0, le=1000),
    db: Database = Depends(get_db),
):
    params = {k: str(v) for k, v in locals().items() if k != "db" and v not in (None, "")}
    key = f"search:{cache.listings_version()}:{sorted(params.items())}"
    if (hit := cache.get_json(key)) is not None:
        return hit

    match: dict = {"is_active": True, "is_approved": True}
    if state:
        match["state"] = state
    if region == "northeast":
        match["state"] = {"$in": NORTHEAST}
    if city:
        match["city"] = _regex(city)
    if q:
        rx = _regex(q)
        match["$or"] = [{"city": rx}, {"state": rx}, {"title": rx}]
    if category:
        match["category"] = category
    if property_type:
        match["property_type"] = property_type
    if food:
        accepted = {"veg": ["veg", "jain", "both"], "non-veg": ["non-veg", "both"],
                    "jain": ["jain"], "both": ["both"]}.get(food, [food])
        match["food_type"] = {"$in": accepted}
    amenity_list = [a for a in amenities.split(",") if a]
    if amenity_list:
        match["amenities"] = {"$all": amenity_list}
    if min_price is not None or max_price is not None:
        price_q: dict = {}
        if min_price is not None:
            price_q["$gte"] = min_price
        if max_price is not None:
            price_q["$lte"] = max_price
        match["price_per_night"] = price_q
    if guests:
        match["max_guests"] = {"$gte": guests}

    if check_in and check_out and check_out > check_in:
        refresh_statuses(db)
        ci_s, co_s = check_in.isoformat(), check_out.isoformat()
        busy_ids = set(db.bookings.distinct(
            "listing_id",
            {"status": {"$in": ["pending", "confirmed"]}, "check_in": {"$lt": co_s}, "check_out": {"$gt": ci_s}},
        ))
        busy_ids.update(db.blocked_dates.distinct(
            "listing_id",
            {"day": {"$gte": ci_s, "$lt": co_s}},
        ))
        if busy_ids:
            match["id"] = {"$nin": list(busy_ids)}

    if lat is not None and lng is not None:
        docs = list(db.listings.aggregate([
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": [float(lng), float(lat)]},
                    "distanceField": "dist_m",
                    "maxDistance": radius_km * 1000,
                    "query": match,
                    "spherical": True,
                }
            },
            {"$limit": 200},
        ]))
    else:
        docs = list(db.listings.find(match).sort([("created_at", -1), ("id", -1)]).limit(200))

    host_ids = {d["host_id"] for d in docs}
    hosts = {u["id"]: u for u in db.users.find({"id": {"$in": list(host_ids)}})} if host_ids else {}
    result = [listing_out(db, l, host_doc=hosts.get(l["host_id"])) for l in docs]
    cache.set_json(key, result, ttl=30)
    return result


@router.get("/listings/{listing_id}")
def detail(listing_id: int, user: dict | None = Depends(optional_user), db: Database = Depends(get_db)):
    listing = db.listings.find_one({"id": listing_id})
    owner = bool(user and listing and (user["id"] in (listing["host_id"], listing.get("manager_id")) or user.get("role") == "admin"))
    if not listing or (not owner and not (listing.get("is_active") and listing.get("is_approved"))):
        raise HTTPException(404, "Listing not found")
    refresh_statuses(db)
    data = listing_out(db, listing, exact=owner)
    reviews = list(db.reviews.find({"listing_id": listing_id}).sort("created_at", -1))
    guest_ids = {r["guest_id"] for r in reviews}
    guests = {u["id"]: u for u in db.users.find({"id": {"$in": list(guest_ids)}})} if guest_ids else {}
    data["reviews"] = [
        {
            "id": r["id"],
            "rating": r["rating"],
            "comment": r["comment"],
            "photos": r.get("photos", []),
            "guest_name": guests.get(r["guest_id"], {}).get("name", "Guest"),
            "created_at": iso_dt(r.get("created_at")),
        }
        for r in reviews
    ]
    data["unavailable"] = sorted(d.isoformat() for d in unavailable_days(db, listing_id))
    data["host"]["languages"] = listing.get("languages", [])
    return data


@router.post("/listings", status_code=201)
def create(body: ListingIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    if not user.get("email_verified"):
        raise HTTPException(403, "Please verify your email to create a listing")
    data = body.model_dump()
    manager_id = user["id"] if user.get("role") == "property_manager" else None
    listing = {
        "id": next_id("listings"),
        "host_id": user["id"],
        "manager_id": manager_id,
        "is_active": True,
        "is_approved": AUTO_APPROVE_LISTINGS,
        "rating": 0.0,
        "total_reviews": 0,
        "location": {"type": "Point", "coordinates": [data["longitude"], data["latitude"]]},
        "created_at": now_utc(),
        **data,
    }
    db.listings.insert_one(listing)
    cache.bump_listings()
    return listing_out(db, listing, exact=True)


@router.put("/listings/{listing_id}/active")
def set_active(listing_id: int, active: bool, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = db.listings.find_one({"id": listing_id})
    if not listing or listing["host_id"] != user["id"]:
        raise HTTPException(404, "Listing not found")
    db.listings.update_one({"id": listing_id}, {"$set": {"is_active": active}})
    cache.bump_listings()
    return {"is_active": active}


@router.get("/wishlist")
def wishlist(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    lids = [w["listing_id"] for w in db.wishlists.find({"user_id": user["id"]})]
    if not lids:
        return []
    rows = list(db.listings.find({"id": {"$in": lids}, "is_active": True, "is_approved": True}))
    return [listing_out(db, l) for l in rows]


@router.put("/wishlist/{listing_id}")
def toggle_wishlist(listing_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    if not db.listings.find_one({"id": listing_id}):
        raise HTTPException(404, "Listing not found")
    row = db.wishlists.find_one({"user_id": user["id"], "listing_id": listing_id})
    if row:
        db.wishlists.delete_one({"user_id": user["id"], "listing_id": listing_id})
        return {"saved": False}
    db.wishlists.insert_one({"user_id": user["id"], "listing_id": listing_id})
    return {"saved": True}
