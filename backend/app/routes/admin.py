from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..database import get_db
from ..security import admin_user
from ..services import iso_dt, listing_out, refresh_statuses, user_out

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(admin_user)])

PAID_STATUSES = ["confirmed", "completed"]


@router.get("/dashboard")
def dashboard(db: Database = Depends(get_db)):
    refresh_statuses(db)
    paid_bookings = list(db.bookings.find({"status": {"$in": PAID_STATUSES}}))
    listing_ids = {b["listing_id"] for b in paid_bookings}
    listings_map = {l["id"]: l for l in db.listings.find({"id": {"$in": list(listing_ids)}})} if listing_ids else {}

    monthly_map: dict[str, dict] = {}
    states_map: dict[str, dict] = {}
    for b in paid_bookings:
        m = iso_dt(b.get("created_at"))[:7] or "2026-01"
        mm = monthly_map.setdefault(m, {"month": m, "revenue": 0, "gross": 0, "bookings": 0})
        mm["revenue"] += b.get("platform_fee", 0)
        mm["gross"] += b.get("total_price", 0)
        mm["bookings"] += 1

        st = listings_map.get(b["listing_id"], {}).get("state", "Unknown")
        sm = states_map.setdefault(st, {"state": st, "bookings": 0, "gross": 0})
        sm["bookings"] += 1
        sm["gross"] += b.get("total_price", 0)

    monthly = sorted(monthly_map.values(), key=lambda x: x["month"])[-12:]
    states = sorted(states_map.values(), key=lambda x: x["gross"], reverse=True)

    pending_kyc = [user_out(u) for u in db.users.find({"kyc_requested": True, "aadhaar_verified": False})]
    pending_listings = [listing_out(db, l, exact=True) for l in db.listings.find({"is_approved": False}).sort("id", 1)]

    return {
        "total_bookings": len(paid_bookings),
        "gross_value": sum(b.get("total_price", 0) for b in paid_bookings),
        "revenue": sum(b.get("platform_fee", 0) for b in paid_bookings),
        "total_users": db.users.count_documents({}),
        "total_listings": db.listings.count_documents({}),
        "monthly": monthly,
        "states": states,
        "pending_kyc": pending_kyc,
        "pending_listings": pending_listings,
    }


@router.post("/kyc/{user_id}/approve")
def approve_kyc(user_id: int, db: Database = Depends(get_db)):
    user = db.users.find_one({"id": user_id})
    if not user or not user.get("kyc_requested"):
        raise HTTPException(404, "No pending KYC for this user")
    db.users.update_one({"id": user_id}, {"$set": {"aadhaar_verified": True, "kyc_requested": False}})
    user = db.users.find_one({"id": user_id})
    cache.bump_listings()
    return user_out(user)


@router.post("/listings/{listing_id}/approve")
def approve_listing(listing_id: int, db: Database = Depends(get_db)):
    res = db.listings.update_one({"id": listing_id}, {"$set": {"is_approved": True}})
    if res.matched_count == 0:
        raise HTTPException(404, "Listing not found")
    cache.bump_listings()
    return {"is_approved": True}
