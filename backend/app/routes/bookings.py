import hashlib
import hmac
import secrets
from datetime import timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..config import DEMO_MODE, RAZORPAY_ENABLED, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, today_ist
from ..database import get_db, next_id
from ..email_service import send_booking_confirmation_emails, send_cancellation_emails
from ..models import now_utc
from ..schemas import BookingIn, MessageIn, PaymentIn
from ..security import current_user
from ..services import booking_out, iso_dt, price_breakdown, refresh_statuses, unavailable_days

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


def get_booking(db: Database, booking_id: int, user: dict) -> tuple[dict, dict]:
    """Return (booking, listing) only to its guest, its host, its manager or an admin."""
    booking = db.bookings.find_one({"id": booking_id})
    if not booking:
        raise HTTPException(404, "Booking not found")
    listing = db.listings.find_one({"id": booking["listing_id"]}) or {}
    if not (user["id"] in (booking["guest_id"], listing.get("host_id"), listing.get("manager_id")) or user.get("role") == "admin"):
        raise HTTPException(404, "Booking not found")
    return booking, listing


def stay_days(check_in, check_out):
    return {check_in + timedelta(i) for i in range((check_out - check_in).days)}


def _on_booking_confirmed(db: Database, booking: dict, listing: dict):
    guest = db.users.find_one({"id": booking["guest_id"]}) or {}
    host = db.users.find_one({"id": listing["host_id"]}) or {}
    send_booking_confirmation_emails(booking, guest, host, listing)
    if listing.get("manager_id"):
        settings = db.manager_settings.find_one({"manager_id": listing["manager_id"]}) or {}
        rules = settings.get("rules") or {}
        if rules.get("rule_booking_checkin_msg", True):
            maps_url = f"https://maps.google.com/?q={listing['latitude']},{listing['longitude']}"
            db.messages.insert_one({
                "id": next_id("messages"),
                "booking_id": booking["id"],
                "sender_id": listing["manager_id"],
                "channel": "gharstay",
                "is_read": True,
                "message": (
                    f"Namaste {guest.get('name', 'Guest')}! Your booking at {listing['title']} is confirmed. "
                    f"Check-in time is 12:00 PM. Address: {listing.get('address', '')}, {listing['city']}. "
                    f"Google Map: {maps_url}"
                ),
                "created_at": now_utc(),
            })


@router.post("", status_code=201)
def create(body: BookingIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    if not user.get("email_verified"):
        raise HTTPException(403, "Please verify your email to book")
    nights = (body.check_out - body.check_in).days
    if body.check_in < today_ist():
        raise HTTPException(400, "Check-in cannot be in the past")
    if not 1 <= nights <= 30:
        raise HTTPException(400, "Stay must be between 1 and 30 nights")
    if body.check_in > today_ist() + timedelta(days=365):
        raise HTTPException(400, "Bookings open one year ahead")
    if body.payment_method != "pay_at_property" and not RAZORPAY_ENABLED and not DEMO_MODE:
        raise HTTPException(503, "Online payments are not configured")

    refresh_statuses(db)
    listing = db.listings.find_one({"id": body.listing_id})
    if not listing or not listing.get("is_active") or not listing.get("is_approved"):
        raise HTTPException(404, "Listing not found")
    if listing["host_id"] == user["id"]:
        raise HTTPException(400, "You cannot book your own listing")
    if body.guests > listing["max_guests"]:
        raise HTTPException(400, f"This stay allows up to {listing['max_guests']} guests")
    if stay_days(body.check_in, body.check_out) & unavailable_days(db, listing["id"]):
        raise HTTPException(409, "Those dates are not available")

    price = price_breakdown(listing["price_per_night"], nights)
    order_id = None
    payment = None
    if body.payment_method != "pay_at_property":
        if RAZORPAY_ENABLED:
            try:
                res = httpx.post(
                    "https://api.razorpay.com/v1/orders",
                    auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
                    json={"amount": price["total_price"] * 100, "currency": "INR"},
                    timeout=15,
                )
                res.raise_for_status()
            except httpx.HTTPError:
                raise HTTPException(502, "Could not reach Razorpay")
            order_id = res.json()["id"]
            payment = {"provider": "razorpay", "key_id": RAZORPAY_KEY_ID, "order_id": order_id,
                       "amount": price["total_price"] * 100}
        else:
            order_id = f"order_mock_{secrets.token_hex(8)}"
            payment = {"provider": "mock", "order_id": order_id, "amount": price["total_price"] * 100}

    booking = {
        "id": next_id("bookings"),
        "listing_id": listing["id"],
        "guest_id": user["id"],
        "check_in": body.check_in.isoformat(),
        "check_out": body.check_out.isoformat(),
        "guests": body.guests,
        "payment_method": body.payment_method,
        "total_price": price["total_price"],
        "platform_fee": price["platform_fee"],
        "host_payout": price["host_payout"],
        "status": "confirmed" if body.payment_method == "pay_at_property" else "pending",
        "payment_id": None,
        "order_id": order_id,
        "created_at": now_utc(),
    }
    db.bookings.insert_one(booking)
    if booking["status"] == "confirmed":
        _on_booking_confirmed(db, booking, listing)
    cache.bump_listings()
    return {"booking": booking_out(db, booking, user), "payment": payment}


@router.post("/{booking_id}/pay")
def pay(booking_id: int, body: PaymentIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    booking, listing = get_booking(db, booking_id, user)
    if booking["guest_id"] != user["id"]:
        raise HTTPException(403, "Only the guest can pay")
    if booking["status"] != "pending":
        raise HTTPException(409, "This booking is no longer awaiting payment. Please book again")

    if RAZORPAY_ENABLED:
        expected = hmac.new(
            RAZORPAY_KEY_SECRET.encode(),
            f"{booking.get('order_id')}|{body.razorpay_payment_id}".encode(),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected.encode(), body.razorpay_signature.encode()):
            raise HTTPException(400, "Payment verification failed")
        payment_id = body.razorpay_payment_id
    elif DEMO_MODE:
        payment_id = f"pay_mock_{secrets.token_hex(8)}"
    else:
        raise HTTPException(503, "Online payments are not configured")

    from datetime import date
    ci = date.fromisoformat(booking["check_in"])
    co = date.fromisoformat(booking["check_out"])
    if stay_days(ci, co) & unavailable_days(db, booking["listing_id"], booking["id"]):
        raise HTTPException(409, "Those dates were taken. Contact support for a refund")

    db.bookings.update_one(
        {"id": booking_id},
        {"$set": {"status": "confirmed", "payment_id": payment_id}},
    )
    booking = db.bookings.find_one({"id": booking_id})
    _on_booking_confirmed(db, booking, listing)
    return booking_out(db, booking, user)


@router.get("/my")
def mine(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    rows = list(db.bookings.find({"guest_id": user["id"]}).sort("check_in", -1))
    return [booking_out(db, b, user) for b in rows]


@router.get("/{booking_id}")
def one(booking_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    booking, _ = get_booking(db, booking_id, user)
    return booking_out(db, booking, user)


@router.post("/{booking_id}/cancel")
def cancel(booking_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    booking, listing = get_booking(db, booking_id, user)
    if booking["status"] not in ("pending", "confirmed") or booking["check_in"] < today_ist().isoformat():
        raise HTTPException(409, "This booking can no longer be cancelled")
    db.bookings.update_one({"id": booking_id}, {"$set": {"status": "cancelled"}})
    booking = db.bookings.find_one({"id": booking_id})
    guest = db.users.find_one({"id": booking["guest_id"]}) or {}
    host = db.users.find_one({"id": listing["host_id"]}) or {}
    send_cancellation_emails(booking, guest, host, listing)
    cache.bump_listings()
    return booking_out(db, booking, user)


def message_out(m: dict) -> dict:
    return {
        "id": m["id"],
        "sender_id": m["sender_id"],
        "message": m["message"],
        "created_at": iso_dt(m.get("created_at")),
    }


@router.get("/{booking_id}/messages")
def messages(booking_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    get_booking(db, booking_id, user)
    rows = list(db.messages.find({"booking_id": booking_id}).sort("id", 1))
    return [message_out(m) for m in rows]


@router.post("/{booking_id}/messages", status_code=201)
def send(booking_id: int, body: MessageIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    get_booking(db, booking_id, user)
    msg = {
        "id": next_id("messages"),
        "booking_id": booking_id,
        "sender_id": user["id"],
        "channel": "gharstay",
        "is_read": False,
        "message": body.message.strip(),
        "created_at": now_utc(),
    }
    db.messages.insert_one(msg)
    return message_out(msg)
