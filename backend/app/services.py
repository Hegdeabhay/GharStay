"""Serialisers and booking rules shared by the routes (MongoDB)."""
import hashlib
import hmac
import math
from datetime import date, datetime, timedelta, timezone

from pymongo.database import Database

from .config import SECRET_KEY, today_ist

HOLD_MINUTES = 15
GUEST_FEE_PCT = 5
HOST_FEE_PCT = 10


def price_breakdown(price_per_night: int, nights: int) -> dict:
    subtotal = price_per_night * nights
    guest_fee = (subtotal * GUEST_FEE_PCT + 50) // 100  # round half up, whole rupees
    host_fee = (subtotal * HOST_FEE_PCT + 50) // 100
    return {
        "nights": nights, "subtotal": subtotal, "guest_fee": guest_fee, "host_fee": host_fee,
        "total_price": subtotal + guest_fee, "platform_fee": guest_fee + host_fee,
        "host_payout": subtotal - host_fee,
    }


def approximate_location(listing: dict) -> tuple[float, float]:
    """Stable point 100-350 m from the property, so a 500 m circle around it still contains the property."""
    digest = hmac.new(SECRET_KEY.encode(), f"loc:{listing['id']}".encode(), hashlib.sha256).digest()
    angle = int.from_bytes(digest[:2], "big") / 65535 * 2 * math.pi
    metres = 100 + int.from_bytes(digest[2:4], "big") / 65535 * 250
    dlat = metres * math.cos(angle) / 111_320
    dlng = metres * math.sin(angle) / (111_320 * math.cos(math.radians(listing["latitude"])))
    return round(listing["latitude"] + dlat, 5), round(listing["longitude"] + dlng, 5)


def iso_dt(val) -> str:
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, date):
        return val.isoformat()
    return str(val or "")


def user_out(u: dict, db: Database | None = None) -> dict:
    host_profile = db.host_profiles.find_one({"user_id": u["id"]}) if (db is not None and u.get("role") == "host") else None
    return {
        "id": u["id"],
        "name": u.get("name", ""),
        "phone": u.get("phone"),
        "email": u.get("email"),
        "role": u.get("role", "guest"),
        "status": u.get("status", "active"),
        "theme": u.get("theme", "light"),
        "avatar_url": u.get("avatar_url", ""),
        "is_verified": bool(u.get("is_verified", False)),
        "email_verified": bool(u.get("email_verified", False)),
        "phone_verified": bool(u.get("phone_verified", False)),
        "verification_method": u.get("verification_method"),
        "aadhaar_verified": bool(u.get("aadhaar_verified", False)),
        "kyc_requested": bool(u.get("kyc_requested", False)),
        "bank_account": u.get("bank_account", ""),
        "language": u.get("language", "en"),
        "state": u.get("state", ""),
        "host_approval_status": host_profile.get("approval_status") if host_profile else None,
    }


def listing_out(db: Database, l: dict, exact: bool = False, host_doc: dict | None = None) -> dict:
    """Public view by default: no address, pincode or true coordinates."""
    lat, lng = (l["latitude"], l["longitude"]) if exact else approximate_location(l)
    host = host_doc or db.users.find_one({"id": l["host_id"]}) or {}
    data = {
        k: l.get(k)
        for k in (
            "id", "host_id", "title", "description", "city", "district", "state", "price_per_night", "max_guests",
            "bedrooms", "beds", "bathrooms", "property_type", "category", "amenities", "food_type", "rules",
            "images", "languages", "nearby", "is_active", "is_approved", "rating", "total_reviews",
            "check_in_time", "check_out_time", "cancellation_policy", "google_maps_link",
        )
    }
    data.update(
        latitude=lat,
        longitude=lng,
        exact_location=exact,
        created_at=iso_dt(l.get("created_at")),
        host={
            "id": host.get("id", l["host_id"]),
            "name": host.get("name", "Host"),
            "avatar_url": host.get("avatar_url", ""),
            "aadhaar_verified": bool(host.get("aadhaar_verified", False)),
        },
    )
    if exact:
        data.update(address=l.get("address", ""), pincode=l.get("pincode", ""))
    return data


def refresh_statuses(db: Database):
    """Finished stays become completed; abandoned unpaid holds become cancelled."""
    today_str = today_ist().isoformat()
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=HOLD_MINUTES)
    db.bookings.update_many(
        {"status": "confirmed", "check_out": {"$lte": today_str}},
        {"$set": {"status": "completed"}},
    )
    db.bookings.update_many(
        {"status": "pending", "created_at": {"$lt": cutoff}},
        {"$set": {"status": "cancelled"}},
    )


def room_availability(db: Database, room: dict, check_in: date, check_out: date, ignore_booking: int | None = None) -> dict:
    """Calculate per-room-type availability for [check_in, check_out).
    Available = Total - Confirmed/Pending Bookings - Active Reservations - Blocked Rooms.
    """
    total = int(room.get("total_inventory", 1))
    ci_s, co_s = check_in.isoformat(), check_out.isoformat()
    now = datetime.now(timezone.utc)

    b_query: dict = {
        "room_type_id": room["id"],
        "status": {"$in": ["confirmed", "pending"]},
        "check_in": {"$lt": co_s},
        "check_out": {"$gt": ci_s},
    }
    if ignore_booking is not None:
        b_query["id"] = {"$ne": ignore_booking}
    booked_rooms = 0
    # Compute max rooms occupied on any night in the range
    nights = [ (check_in + timedelta(i)).isoformat() for i in range((check_out - check_in).days) ]
    bookings = list(db.bookings.find(b_query))
    reservations = list(db.inventory_reservations.find({
        "room_type_id": room["id"],
        "expires_at": {"$gt": now},
        "check_in": {"$lt": co_s},
        "check_out": {"$gt": ci_s},
    }))
    blocks = list(db.inventory_blocks.find({
        "room_type_id": room["id"],
        "day": {"$gte": ci_s, "$lt": co_s},
    }))
    prop_blocked = {
        r["day"]
        for r in db.blocked_dates.find({"listing_id": room["property_id"], "day": {"$gte": ci_s, "$lt": co_s}})
    }

    min_avail = total
    for d in nights:
        if d in prop_blocked:
            min_avail = 0
            break
        b_cnt = sum(int(b.get("rooms", 1)) for b in bookings if b["check_in"] <= d < b["check_out"])
        r_cnt = sum(int(r.get("rooms", 1)) for r in reservations if r["check_in"] <= d < r["check_out"])
        blk_cnt = sum(int(blk.get("blocked_rooms", 1)) for blk in blocks if blk["day"] == d)
        booked_rooms = max(booked_rooms, b_cnt)
        avail = max(0, total - b_cnt - r_cnt - blk_cnt)
        min_avail = min(min_avail, avail)

    return {
        "total_rooms": total,
        "available_rooms": min_avail,
        "booked_rooms": booked_rooms,
    }


def unavailable_days(db: Database, listing_id: int, ignore_booking: int | None = None) -> set[date]:
    start = today_ist()
    start_str = start.isoformat()
    query: dict = {
        "listing_id": listing_id,
        "status": {"$in": ["pending", "confirmed"]},
        "check_out": {"$gt": start_str},
    }
    if ignore_booking is not None:
        query["id"] = {"$ne": ignore_booking}
    days: set[date] = set()
    for b in db.bookings.find(query):
        ci = date.fromisoformat(b["check_in"])
        co = date.fromisoformat(b["check_out"])
        days.update(ci + timedelta(i) for i in range((co - ci).days))
    for row in db.blocked_dates.find({"listing_id": listing_id, "day": {"$gte": start_str}}):
        days.add(date.fromisoformat(row["day"]))
    return days


def booking_out(db: Database, b: dict, viewer: dict) -> dict:
    listing_doc = db.listings.find_one({"id": b["listing_id"]}) or {}
    guest_doc = db.users.find_one({"id": b["guest_id"]}) or {}
    host_doc = db.users.find_one({"id": listing_doc.get("host_id")}) or {}

    revealed = b["status"] in ("confirmed", "completed")
    is_owner = viewer["id"] in (listing_doc.get("host_id"), listing_doc.get("manager_id")) or viewer.get("role") == "admin"
    listing = listing_out(db, listing_doc, exact=revealed or is_owner, host_doc=host_doc)
    ci = date.fromisoformat(b["check_in"])
    co = date.fromisoformat(b["check_out"])
    data = {
        "id": b["id"],
        "listing_id": b["listing_id"],
        "room_type_id": b.get("room_type_id"),
        "room_name": b.get("room_name", "Standard Room"),
        "rooms": b.get("rooms", 1),
        "ticket_code": b.get("ticket_code", f"GS-{b['id']:06d}"),
        "guest_id": b["guest_id"],
        "check_in": b["check_in"],
        "check_out": b["check_out"],
        "guests": b["guests"],
        "total_price": b["total_price"],
        "status": b["status"],
        "payment_method": b["payment_method"],
        "payment_id": b.get("payment_id"),
        "created_at": iso_dt(b.get("created_at")),
        "listing": listing,
        "guest_name": guest_doc.get("name", "Guest"),
        "nights": (co - ci).days,
    }
    data["guest_fee"] = _guest_fee_from_total(b["total_price"])
    data["subtotal"] = b["total_price"] - data["guest_fee"]
    if is_owner:
        data.update(platform_fee=b["platform_fee"], host_payout=b["host_payout"])
        if revealed:
            data["guest_phone"] = guest_doc.get("phone")
    if revealed:
        data["host_phone"] = host_doc.get("phone")
    return data


def _guest_fee_from_total(total: int) -> int:
    # Derived from the stored total, so later price changes never alter old bookings.
    subtotal = round(total * 100 / (100 + GUEST_FEE_PCT))
    for s in (subtotal - 1, subtotal, subtotal + 1):
        if s + (s * GUEST_FEE_PCT + 50) // 100 == total:
            return total - s
    return total - subtotal
