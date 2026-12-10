from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..database import get_db, next_id
from ..models import now_utc
from ..schemas import AdminActionIn, MergePlacesIn
from ..security import admin_user, revoke_all_sessions
from ..services import iso_dt, listing_out, refresh_statuses, user_out

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(admin_user)])

PAID_STATUSES = ["confirmed", "completed"]


def _audit(db: Database, admin: dict, action: str, target_type: str, target_id: int, reason: str = ""):
    db.admin_logs.insert_one({
        "id": next_id("admin_logs"),
        "admin_id": admin["id"],
        "admin_name": admin.get("name", "Admin"),
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "reason": reason,
        "created_at": now_utc(),
    })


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

    pending_kyc = [user_out(u, db) for u in db.users.find({"kyc_requested": True, "aadhaar_verified": False})]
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


@router.get("/users")
def list_users(db: Database = Depends(get_db)):
    return [user_out(u, db) for u in db.users.find({}).sort("id", -1).limit(200)]


@router.post("/users/{user_id}/suspend")
def suspend_user(user_id: int, body: AdminActionIn, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    user = db.users.find_one({"id": user_id})
    if not user or user.get("role") == "admin":
        raise HTTPException(404, "User not found or cannot suspend admin")
    new_status = "active" if user.get("status") == "suspended" else "suspended"
    db.users.update_one({"id": user_id}, {"$set": {"status": new_status}})
    if new_status == "suspended":
        revoke_all_sessions(db, user_id)
    _audit(db, admin, f"user_{new_status}", "user", user_id, body.reason)
    return user_out(db.users.find_one({"id": user_id}), db)


@router.delete("/users/{user_id}")
def delete_user(user_id: int, reason: str = "", admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    user = db.users.find_one({"id": user_id})
    if not user or user.get("role") == "admin":
        raise HTTPException(404, "User not found or cannot delete admin")
    revoke_all_sessions(db, user_id)
    db.users.delete_one({"id": user_id})
    _audit(db, admin, "delete_user", "user", user_id, reason)
    return {"deleted": True, "id": user_id}


@router.get("/hosts")
def list_hosts(db: Database = Depends(get_db)):
    profiles = list(db.host_profiles.find({}).sort("id", -1))
    uids = [p["user_id"] for p in profiles]
    users_map = {u["id"]: u for u in db.users.find({"id": {"$in": uids}})} if uids else {}
    return [
        {**{k: v for k, v in p.items() if k != "_id"}, "created_at": iso_dt(p.get("created_at")), "user": user_out(users_map[p["user_id"]], db) if p["user_id"] in users_map else None}
        for p in profiles
    ]


@router.post("/hosts/{user_id}/approve")
def approve_host(user_id: int, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    db.host_profiles.update_one({"user_id": user_id}, {"$set": {"approval_status": "approved", "rejection_reason": ""}})
    db.users.update_one({"id": user_id}, {"$set": {"aadhaar_verified": True, "kyc_requested": False}})
    _audit(db, admin, "approve_host", "user", user_id, "Approved host")
    return {"approved": True}


@router.post("/hosts/{user_id}/reject")
def reject_host(user_id: int, body: AdminActionIn, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    db.host_profiles.update_one({"user_id": user_id}, {"$set": {"approval_status": "rejected", "rejection_reason": body.reason}})
    _audit(db, admin, "reject_host", "user", user_id, body.reason)
    return {"rejected": True}


@router.post("/kyc/{user_id}/approve")
def approve_kyc(user_id: int, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    user = db.users.find_one({"id": user_id})
    if not user or not user.get("kyc_requested"):
        raise HTTPException(404, "No pending KYC for this user")
    db.users.update_one({"id": user_id}, {"$set": {"aadhaar_verified": True, "kyc_requested": False}})
    db.host_profiles.update_one({"user_id": user_id}, {"$set": {"approval_status": "approved"}})
    _audit(db, admin, "approve_kyc", "user", user_id, "KYC approved")
    cache.bump_listings()
    return user_out(db.users.find_one({"id": user_id}), db)


@router.post("/listings/{listing_id}/approve")
def approve_listing(listing_id: int, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    res = db.listings.update_one({"id": listing_id}, {"$set": {"is_approved": True}})
    if res.matched_count == 0:
        raise HTTPException(404, "Listing not found")
    _audit(db, admin, "approve_listing", "listing", listing_id, "Listing approved")
    cache.bump_listings()
    return {"is_approved": True}


@router.get("/places")
def admin_places(db: Database = Depends(get_db)):
    return [{**{k: v for k, v in p.items() if k not in ("_id", "location")}, "created_at": iso_dt(p.get("created_at"))} for p in db.places.find({}).sort("id", -1).limit(200)]


@router.post("/places/{place_id}/approve")
def approve_place(place_id: int, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    res = db.places.update_one({"id": place_id}, {"$set": {"approval_status": "approved"}})
    if res.matched_count == 0:
        raise HTTPException(404, "Place not found")
    _audit(db, admin, "approve_place", "place", place_id, "Place approved")
    return {"approval_status": "approved"}


@router.post("/places/{place_id}/reject")
def reject_place(place_id: int, body: AdminActionIn, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    res = db.places.update_one({"id": place_id}, {"$set": {"approval_status": "rejected"}})
    if res.matched_count == 0:
        raise HTTPException(404, "Place not found")
    _audit(db, admin, "reject_place", "place", place_id, body.reason)
    return {"approval_status": "rejected"}


@router.post("/places/merge")
def merge_places(body: MergePlacesIn, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    if body.source_place_id == body.target_place_id:
        raise HTTPException(400, "Source and target must differ")
    for link in db.property_places.find({"place_id": body.source_place_id}):
        if not db.property_places.find_one({"property_id": link["property_id"], "place_id": body.target_place_id}):
            db.property_places.update_one({"_id": link["_id"]}, {"$set": {"place_id": body.target_place_id}})
        else:
            db.property_places.delete_one({"_id": link["_id"]})
    db.places.delete_one({"id": body.source_place_id})
    _audit(db, admin, "merge_places", "place", body.target_place_id, f"Merged #{body.source_place_id}: {body.reason}")
    return {"merged_into": body.target_place_id}


@router.get("/bookings")
def admin_bookings(db: Database = Depends(get_db)):
    rows = list(db.bookings.find({}).sort("id", -1).limit(100))
    return [{**{k: v for k, v in b.items() if k != "_id"}, "created_at": iso_dt(b.get("created_at"))} for b in rows]


@router.post("/bookings/{booking_id}/refund")
def refund_booking(booking_id: int, body: AdminActionIn, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    b = db.bookings.find_one({"id": booking_id})
    if not b:
        raise HTTPException(404, "Booking not found")
    db.payments.update_one({"booking_id": booking_id}, {"$set": {"refund_status": "refunded", "refund_amount": b["total_price"]}})
    db.bookings.update_one({"id": booking_id}, {"$set": {"status": "cancelled"}})
    _audit(db, admin, "refund_booking", "booking", booking_id, body.reason or "Refund processed")
    db.notifications.insert_one({
        "id": next_id("notifications"),
        "user_id": b["guest_id"],
        "type": "refund",
        "title": f"Refund Processed for Booking #{booking_id}",
        "message": f"₹{b['total_price']} refund marked processed.",
        "is_read": False,
        "link": "/my-trips",
        "created_at": now_utc(),
    })
    return {"refund_status": "refunded"}


@router.get("/reviews")
def admin_reviews(db: Database = Depends(get_db)):
    return [{**{k: v for k, v in r.items() if k != "_id"}, "created_at": iso_dt(r.get("created_at"))} for r in db.reviews.find({}).sort("id", -1).limit(100)]


@router.delete("/reviews/{review_id}")
def delete_review(review_id: int, reason: str = "", admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    rev = db.reviews.find_one({"id": review_id})
    if not rev:
        raise HTTPException(404, "Review not found")
    db.reviews.delete_one({"id": review_id})
    agg = list(db.reviews.aggregate([
        {"$match": {"listing_id": rev["listing_id"]}},
        {"$group": {"_id": None, "avg": {"$avg": "$rating"}, "count": {"$sum": 1}}},
    ]))
    avg = round(float(agg[0]["avg"]), 2) if agg else 0.0
    cnt = int(agg[0]["count"]) if agg else 0
    db.listings.update_one({"id": rev["listing_id"]}, {"$set": {"rating": avg, "total_reviews": cnt}})
    _audit(db, admin, "delete_review", "review", review_id, reason)
    cache.bump_listings()
    return {"deleted": True}


@router.get("/logs")
def admin_logs(db: Database = Depends(get_db)):
    return [{**{k: v for k, v in l.items() if k != "_id"}, "created_at": iso_dt(l.get("created_at"))} for l in db.admin_logs.find({}).sort("id", -1).limit(100)]
