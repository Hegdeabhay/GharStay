from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.database import Database

from .. import cache
from ..config import AUTO_APPROVE_LISTINGS, today_ist
from ..database import get_db, next_id
from ..models import now_utc
from ..schemas import (
    STATES,
    BlockIn,
    HostApplyIn,
    ListingIn,
    ListingUpdateIn,
    OfflineBookingIn,
    RoomBlockIn,
    RoomTypeIn,
    RoomTypeUpdateIn,
    SeasonalPriceIn,
)
from ..security import current_user, host_user
from ..services import booking_out, iso_dt, listing_out, refresh_statuses, room_availability, unavailable_days, user_out

router = APIRouter(prefix="/api/host", tags=["host"])


def _owned_listing(db: Database, property_id: int, user: dict) -> dict:
    listing = db.listings.find_one({"id": property_id})
    if not listing or (listing["host_id"] != user["id"] and user.get("role") != "admin"):
        raise HTTPException(404, "Property not found")
    return listing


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
    return user_out(user, db)


@router.get("/dashboard")
def dashboard(user: dict = Depends(host_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    listings = list(db.listings.find({"host_id": user["id"]}).sort("id", -1))
    listing_ids = [l["id"] for l in listings]
    rooms = list(db.room_types.find({"property_id": {"$in": listing_ids}}).sort("id", 1)) if listing_ids else []
    bookings = list(db.bookings.find({"listing_id": {"$in": listing_ids}}).sort("check_in", 1)) if listing_ids else []

    today_str = today_ist().isoformat()
    month_start = today_ist().replace(day=1).isoformat()
    blocked_rows = (
        list(db.blocked_dates.find({"listing_id": {"$in": listing_ids}, "day": {"$gte": today_str}}))
        if listing_ids
        else []
    )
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

    total_rooms = sum(int(r.get("total_inventory", 1)) for r in rooms) if rooms else sum(
        max(1, int(l.get("bedrooms", 1))) for l in listings
    )
    occupied_today = sum(
        int(b.get("rooms", 1))
        for b in bookings
        if b["status"] == "confirmed" and b["check_in"] <= today_str < b["check_out"]
    )
    available_rooms = max(0, total_rooms - occupied_today)
    monthly_revenue = sum(
        b["host_payout"]
        for b in bookings
        if b["status"] in ("confirmed", "completed") and b["check_in"] >= month_start
    )
    rated = [l for l in listings if l.get("total_reviews", 0) > 0]
    overall_rating = round(sum(l["rating"] for l in rated) / len(rated), 2) if rated else 0.0

    reviews = list(db.reviews.find({"listing_id": {"$in": listing_ids}}).sort("created_at", -1).limit(5)) if listing_ids else []
    guest_ids = {r["guest_id"] for r in reviews}
    guests = {u["id"]: u for u in db.users.find({"id": {"$in": list(guest_ids)}})} if guest_ids else {}
    listing_titles = {l["id"]: l["title"] for l in listings}

    return {
        "listings": [listing_out(db, l, exact=True) for l in listings],
        "rooms": [{**{k: v for k, v in r.items() if k != "_id"}, "created_at": iso_dt(r.get("created_at"))} for r in rooms],
        "upcoming": [
            booking_out(db, b, user)
            for b in bookings
            if b["status"] == "confirmed" and b["check_out"] > today_str
        ],
        "earnings": {
            "completed": sum(b["host_payout"] for b in bookings if b["status"] == "completed"),
            "upcoming": sum(b["host_payout"] for b in bookings if b["status"] == "confirmed"),
            "monthly": monthly_revenue,
        },
        "stats": {
            "total_properties": len(listings),
            "total_rooms": total_rooms,
            "available_rooms": available_rooms,
            "occupied_rooms": occupied_today,
            "upcoming_bookings": sum(1 for b in bookings if b["status"] == "confirmed" and b["check_out"] > today_str),
            "pending_bookings": sum(1 for b in bookings if b["status"] == "pending"),
            "cancelled_bookings": sum(1 for b in bookings if b["status"] == "cancelled"),
            "monthly_revenue": monthly_revenue,
            "overall_rating": overall_rating,
        },
        "recent_reviews": [
            {
                "id": r["id"],
                "listing_id": r["listing_id"],
                "listing_title": listing_titles.get(r["listing_id"], ""),
                "guest_name": guests.get(r["guest_id"], {}).get("name", "Guest"),
                "rating": r["rating"],
                "comment": r["comment"],
                "created_at": iso_dt(r.get("created_at")),
            }
            for r in reviews
        ],
        "blocked": blocked_map,
        "booked": booked_map,
    }


@router.get("/properties")
def list_properties(user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listings = list(db.listings.find({"host_id": user["id"]}).sort("id", -1))
    return [listing_out(db, l, exact=True) for l in listings]


@router.post("/properties", status_code=201)
def create_property(body: ListingIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    if not user.get("email_verified"):
        raise HTTPException(403, "Please verify your email to create a listing")
    data = body.model_dump()
    listing = {
        "id": next_id("listings"),
        "host_id": user["id"],
        "manager_id": user["id"] if user.get("role") == "property_manager" else None,
        "is_active": True,
        "is_approved": AUTO_APPROVE_LISTINGS,
        "rating": 0.0,
        "total_reviews": 0,
        "location": {"type": "Point", "coordinates": [data["longitude"], data["latitude"]]},
        "created_at": now_utc(),
        **data,
    }
    db.listings.insert_one(listing)
    # Create a default room type automatically
    db.room_types.insert_one({
        "id": next_id("room_types"),
        "property_id": listing["id"],
        "name": "Standard Room",
        "description": f"Comfortable room at {listing['title']}.",
        "total_inventory": max(1, listing.get("bedrooms", 1)),
        "max_guests": listing["max_guests"],
        "adults": listing["max_guests"],
        "children": 1,
        "price_per_night": listing["price_per_night"],
        "bed_type": "Double",
        "room_size": "220 sq ft",
        "bathroom_type": "Private",
        "amenities": listing.get("amenities", []),
        "images": listing.get("images", [])[:3],
        "created_at": now_utc(),
    })
    cache.bump_listings()
    return listing_out(db, listing, exact=True)


@router.put("/properties/{property_id}")
def update_property(property_id: int, body: ListingUpdateIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = _owned_listing(db, property_id, user)
    updates = body.model_dump(exclude_none=True)
    if "latitude" in updates or "longitude" in updates:
        lat = updates.get("latitude", listing["latitude"])
        lng = updates.get("longitude", listing["longitude"])
        updates["location"] = {"type": "Point", "coordinates": [lng, lat]}
    if updates:
        db.listings.update_one({"id": property_id}, {"$set": updates})
        cache.bump_listings()
    return listing_out(db, db.listings.find_one({"id": property_id}), exact=True)


@router.delete("/properties/{property_id}")
def delete_property(property_id: int, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    _owned_listing(db, property_id, user)
    active = db.bookings.count_documents({"listing_id": property_id, "status": {"$in": ["pending", "confirmed"]}})
    if active > 0:
        raise HTTPException(409, "Cannot delete property with active or pending bookings")
    db.room_types.delete_many({"property_id": property_id})
    db.blocked_dates.delete_many({"listing_id": property_id})
    db.property_places.delete_many({"property_id": property_id})
    db.listings.delete_one({"id": property_id})
    cache.bump_listings()
    return {"deleted": True, "id": property_id}


@router.get("/rooms")
def list_rooms(property_id: int | None = Query(None), user: dict = Depends(host_user), db: Database = Depends(get_db)):
    if property_id is not None:
        _owned_listing(db, property_id, user)
        pids = [property_id]
    else:
        pids = [l["id"] for l in db.listings.find({"host_id": user["id"]})]
    if not pids:
        return []
    rows = list(db.room_types.find({"property_id": {"$in": pids}}).sort("id", 1))
    return [{**{k: v for k, v in r.items() if k != "_id"}, "created_at": iso_dt(r.get("created_at"))} for r in rows]


@router.post("/rooms", status_code=201)
def create_room(body: RoomTypeIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    _owned_listing(db, body.property_id, user)
    room = {
        "id": next_id("room_types"),
        **body.model_dump(),
        "created_at": now_utc(),
    }
    db.room_types.insert_one(room)
    return {**{k: v for k, v in room.items() if k != "_id"}, "created_at": iso_dt(room["created_at"])}


@router.put("/rooms/{room_id}")
def update_room(room_id: int, body: RoomTypeUpdateIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    room = db.room_types.find_one({"id": room_id})
    if not room:
        raise HTTPException(404, "Room type not found")
    _owned_listing(db, room["property_id"], user)
    updates = body.model_dump(exclude_none=True)
    if updates:
        db.room_types.update_one({"id": room_id}, {"$set": updates})
        room = db.room_types.find_one({"id": room_id})
    return {**{k: v for k, v in room.items() if k != "_id"}, "created_at": iso_dt(room.get("created_at"))}


@router.delete("/rooms/{room_id}")
def delete_room(room_id: int, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    room = db.room_types.find_one({"id": room_id})
    if not room:
        raise HTTPException(404, "Room type not found")
    _owned_listing(db, room["property_id"], user)
    active = db.bookings.count_documents({"room_type_id": room_id, "status": {"$in": ["pending", "confirmed"]}})
    if active > 0:
        raise HTTPException(409, "Cannot delete room type with active bookings")
    db.room_types.delete_one({"id": room_id})
    return {"deleted": True, "id": room_id}


@router.get("/bookings")
def host_bookings(user: dict = Depends(host_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    pids = [l["id"] for l in db.listings.find({"host_id": user["id"]})]
    if not pids:
        return []
    rows = list(db.bookings.find({"listing_id": {"$in": pids}}).sort("check_in", -1))
    return [booking_out(db, b, user) for b in rows]


@router.put("/calendar")
def set_block(body: BlockIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = _owned_listing(db, body.listing_id, user)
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


@router.get("/availability")
def room_calendar(
    room_type_id: int,
    month: str = Query(..., pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(host_user),
    db: Database = Depends(get_db),
):
    room = db.room_types.find_one({"id": room_type_id})
    if not room:
        raise HTTPException(404, "Room type not found")
    _owned_listing(db, room["property_id"], user)
    y, m = map(int, month.split("-"))
    start = date(y, m, 1)
    end = date(y + (1 if m == 12 else 0), 1 if m == 12 else m + 1, 1)
    days = []
    cur = start
    while cur < end:
        nxt = cur + timedelta(days=1)
        av = room_availability(db, room, cur, nxt)
        blk = db.inventory_blocks.find_one({"room_type_id": room_type_id, "day": cur.isoformat()})
        days.append({
            "day": cur.isoformat(),
            **av,
            "blocked_rooms": blk.get("blocked_rooms", 0) if blk else 0,
            "block_reason": blk.get("reason", "") if blk else "",
        })
        cur = nxt
    return {"room_type_id": room_type_id, "month": month, "days": days}


@router.put("/availability/block")
def block_rooms(body: RoomBlockIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    room = db.room_types.find_one({"id": body.room_type_id})
    if not room:
        raise HTTPException(404, "Room type not found")
    _owned_listing(db, room["property_id"], user)
    if body.day < today_ist():
        raise HTTPException(400, "Cannot modify past dates")
    day_s = body.day.isoformat()
    av = room_availability(db, room, body.day, body.day + timedelta(days=1))
    max_blockable = av["total_rooms"] - av["booked_rooms"]
    if body.blocked_rooms > max_blockable:
        raise HTTPException(409, f"Only {max_blockable} room(s) can be blocked; others are already booked")
    if body.blocked_rooms == 0:
        db.inventory_blocks.delete_one({"room_type_id": body.room_type_id, "day": day_s})
    else:
        db.inventory_blocks.update_one(
            {"room_type_id": body.room_type_id, "day": day_s},
            {"$set": {
                "id": next_id("inventory_blocks"),
                "property_id": room["property_id"],
                "room_type_id": body.room_type_id,
                "day": day_s,
                "blocked_rooms": body.blocked_rooms,
                "reason": body.reason,
                "updated_at": now_utc(),
            }},
            upsert=True,
        )
    cache.bump_listings()
    return {"room_type_id": body.room_type_id, "day": day_s, "blocked_rooms": body.blocked_rooms}


@router.post("/offline-booking", status_code=201)
def add_offline_booking(body: OfflineBookingIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    listing = _owned_listing(db, body.property_id, user)
    room = db.room_types.find_one({"id": body.room_type_id, "property_id": body.property_id})
    if not room:
        raise HTTPException(404, "Room type not found")
    if body.check_out <= body.check_in:
        raise HTTPException(400, "Check-out must be after check-in")
    av = room_availability(db, room, body.check_in, body.check_out)
    if body.rooms > av["available_rooms"]:
        raise HTTPException(409, f"Only {av['available_rooms']} room(s) available for those dates")
    booking = {
        "id": next_id("bookings"),
        "listing_id": listing["id"],
        "room_type_id": room["id"],
        "rooms": body.rooms,
        "guest_id": user["id"],
        "offline_guest_name": body.guest_name,
        "offline_guest_phone": body.guest_phone,
        "is_offline": True,
        "check_in": body.check_in.isoformat(),
        "check_out": body.check_out.isoformat(),
        "guests": body.guests,
        "payment_method": "offline",
        "total_price": body.total_price,
        "platform_fee": 0,
        "host_payout": body.total_price,
        "status": "confirmed",
        "payment_id": "offline",
        "order_id": None,
        "created_at": now_utc(),
    }
    db.bookings.insert_one(booking)
    cache.bump_listings()
    return {"id": booking["id"], "status": "confirmed", "rooms": body.rooms}


@router.post("/seasonal-pricing")
def set_seasonal_pricing(body: SeasonalPriceIn, user: dict = Depends(host_user), db: Database = Depends(get_db)):
    room = db.room_types.find_one({"id": body.room_type_id})
    if not room:
        raise HTTPException(404, "Room type not found")
    _owned_listing(db, room["property_id"], user)
    if body.end_date < body.start_date:
        raise HTTPException(400, "End date must be after start date")
    rates = list(room.get("seasonal_rates") or [])
    rates.append({
        "start_date": body.start_date.isoformat(),
        "end_date": body.end_date.isoformat(),
        "price_per_night": body.price_per_night,
        "label": body.label,
    })
    db.room_types.update_one({"id": room["id"]}, {"$set": {"seasonal_rates": rates}})
    return {"room_type_id": room["id"], "seasonal_rates": rates}
