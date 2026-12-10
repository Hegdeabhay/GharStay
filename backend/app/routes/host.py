from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..config import today_ist
from ..database import get_db
from ..schemas import STATES, BlockIn, HostApplyIn
from ..security import current_user, host_user
from ..services import booking_out, listing_out, refresh_statuses, unavailable_days, user_out

router = APIRouter(prefix="/api/host", tags=["host"])


@router.post("/become")
def become_host(body: HostApplyIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    if body.state not in STATES:
        raise HTTPException(422, "Unknown state")
    if not user.get("phone"):
        raise HTTPException(400, "Hosts must log in with a mobile number so guests can reach them")
    updates: dict = {"name": body.name, "state": body.state, "kyc_requested": not user.get("aadhaar_verified")}
    if user.get("role") == "guest":
        updates["role"] = "host"
    if body.bank_last4:
        updates["bank_account"] = f"XXXXXX{body.bank_last4}"
    db.users.update_one({"id": user["id"]}, {"$set": updates})
    user = db.users.find_one({"id": user["id"]})
    return user_out(user)


@router.get("/dashboard")
def dashboard(user: dict = Depends(host_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    listings = list(db.listings.find({"host_id": user["id"]}).sort("id", -1))
    listing_ids = [l["id"] for l in listings]
    bookings = list(db.bookings.find({"listing_id": {"$in": listing_ids}}).sort("check_in", 1)) if listing_ids else []

    today_str = today_ist().isoformat()
    blocked_rows = list(db.blocked_dates.find({"listing_id": {"$in": listing_ids}, "day": {"$gte": today_str}})) if listing_ids else []
    blocked_map: dict[int, list[str]] = {}
    for row in blocked_rows:
        blocked_map.setdefault(row["listing_id"], []).append(row["day"])

    booked_map: dict[int, list[str]] = {}
    for b in bookings:
        if b["status"] in ("confirmed", "pending"):
            ci = date.fromisoformat(b["check_in"])
            co = date.fromisoformat(b["check_out"])
            booked_map.setdefault(b["listing_id"], []).extend(
                (ci + timedelta(i)).isoformat() for i in range((co - ci).days)
            )
    return {
        "listings": [listing_out(db, l, exact=True) for l in listings],
        "upcoming": [
            booking_out(db, b, user)
            for b in bookings
            if b["status"] == "confirmed" and b["check_out"] > today_str
        ],
        "earnings": {
            "completed": sum(b["host_payout"] for b in bookings if b["status"] == "completed"),
            "upcoming": sum(b["host_payout"] for b in bookings if b["status"] == "confirmed"),
        },
        "blocked": blocked_map,
        "booked": booked_map,
    }


@router.put("/calendar")
def set_block(body: BlockIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = db.listings.find_one({"id": body.listing_id})
    if not listing or listing["host_id"] != user["id"]:
        raise HTTPException(404, "Listing not found")
    if body.day < today_ist():
        raise HTTPException(400, "Cannot change past dates")
    day_str = body.day.isoformat()
    row = db.blocked_dates.find_one({"listing_id": listing["id"], "day": day_str})
    if body.blocked and not row:
        if body.day in unavailable_days(db, listing["id"]):
            raise HTTPException(409, "That date already has a booking")
        db.blocked_dates.insert_one({"listing_id": listing["id"], "day": day_str})
    elif not body.blocked and row:
        db.blocked_dates.delete_one({"listing_id": listing["id"], "day": day_str})
    cache.bump_listings()
    return {"day": day_str, "blocked": body.blocked}
