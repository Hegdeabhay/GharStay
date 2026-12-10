import hashlib
import hmac
import io
import json
import secrets
from datetime import date, datetime, timedelta, timezone

import httpx
import qrcode
import qrcode.image.svg
import redis
from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..config import DEMO_MODE, RAZORPAY_ENABLED, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, today_ist
from ..database import get_db, next_id
from ..email_service import send_booking_confirmation_emails, send_cancellation_emails
from ..models import now_utc
from ..schemas import BookingIn, MessageIn, PaymentIn
from ..security import current_user
from ..services import (
    HOLD_MINUTES,
    booking_out,
    iso_dt,
    price_breakdown,
    refresh_statuses,
    room_availability,
    unavailable_days,
)

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


def get_booking(db: Database, booking_id: int, user: dict) -> tuple[dict, dict]:
    """Return (booking, listing) only to its guest, its host, its manager or an admin."""
    booking = db.bookings.find_one({"id": booking_id})
    if not booking:
        raise HTTPException(404, "Booking not found")
    listing = db.listings.find_one({"id": booking["listing_id"]}) or {}
    if not (
        user["id"] in (booking["guest_id"], listing.get("host_id"), listing.get("manager_id"))
        or user.get("role") == "admin"
    ):
        raise HTTPException(404, "Booking not found")
    return booking, listing


def stay_days(check_in, check_out):
    return {check_in + timedelta(i) for i in range((check_out - check_in).days)}


def _notify(db: Database, user_id: int, ntype: str, title: str, message: str, link: str = "/my-trips"):
    db.notifications.insert_one({
        "id": next_id("notifications"),
        "user_id": user_id,
        "type": ntype,
        "title": title,
        "message": message,
        "is_read": False,
        "link": link,
        "created_at": now_utc(),
    })


def _on_booking_confirmed(db: Database, booking: dict, listing: dict):
    guest = db.users.find_one({"id": booking["guest_id"]}) or {}
    host = db.users.find_one({"id": listing["host_id"]}) or {}
    send_booking_confirmation_emails(booking, guest, host, listing)
    _notify(
        db,
        booking["guest_id"],
        "booking_confirmed",
        f"Booking Confirmed: {listing['title']}",
        f"Your stay ({booking['check_in']} to {booking['check_out']}) is confirmed. Ticket: {booking.get('ticket_code')}",
        "/my-trips",
    )
    _notify(
        db,
        listing["host_id"],
        "new_booking",
        f"New Booking: {listing['title']}",
        f"{guest.get('name', 'Guest')} booked {booking.get('rooms', 1)} room(s) for {booking['check_in']} to {booking['check_out']}.",
        "/host/dashboard",
    )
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
                    f"Check-in time is {listing.get('check_in_time', '12:00')}. Address: {listing.get('address', '')}, {listing['city']}. "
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

    room = None
    if body.room_type_id is not None:
        room = db.room_types.find_one({"id": body.room_type_id, "property_id": listing["id"]})
        if not room:
            raise HTTPException(404, "Room type not found")
    else:
        room = db.room_types.find_one({"property_id": listing["id"]}, sort=[("id", 1)])

    max_g = (room["max_guests"] if room else listing["max_guests"]) * body.rooms
    if body.guests > max_g:
        raise HTTPException(400, f"Selected room(s) allow up to {max_g} guests")

    lock_key = f"lock:booking:{listing['id']}:{room['id'] if room else 0}"
    acquired = False
    try:
        acquired = bool(cache.client.set(lock_key, "1", nx=True, ex=5))
    except redis.RedisError:
        acquired = True

    try:
        if room:
            av = room_availability(db, room, body.check_in, body.check_out)
            if body.rooms > av["available_rooms"]:
                raise HTTPException(409, f"Only {av['available_rooms']} room(s) available for those dates")
        elif stay_days(body.check_in, body.check_out) & unavailable_days(db, listing["id"]):
            raise HTTPException(409, "Those dates are not available")

        unit_price = room["price_per_night"] if room else listing["price_per_night"]
        price = price_breakdown(unit_price * body.rooms, nights)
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
                payment = {
                    "provider": "razorpay",
                    "key_id": RAZORPAY_KEY_ID,
                    "order_id": order_id,
                    "amount": price["total_price"] * 100,
                }
            else:
                order_id = f"order_mock_{secrets.token_hex(8)}"
                payment = {"provider": "mock", "order_id": order_id, "amount": price["total_price"] * 100}

        booking_id = next_id("bookings")
        ticket_code = f"GS-{booking_id:06d}-{secrets.token_hex(2).upper()}"
        status = "confirmed" if body.payment_method == "pay_at_property" else "pending"
        booking = {
            "id": booking_id,
            "ticket_code": ticket_code,
            "listing_id": listing["id"],
            "room_type_id": room["id"] if room else None,
            "room_name": room["name"] if room else "Standard Room",
            "rooms": body.rooms,
            "guest_id": user["id"],
            "check_in": body.check_in.isoformat(),
            "check_out": body.check_out.isoformat(),
            "guests": body.guests,
            "payment_method": body.payment_method,
            "total_price": price["total_price"],
            "platform_fee": price["platform_fee"],
            "host_payout": price["host_payout"],
            "status": status,
            "payment_id": None,
            "order_id": order_id,
            "snapshot": {
                "property_title": listing["title"],
                "property_address": f"{listing.get('address', '')}, {listing['city']}, {listing['state']} - {listing.get('pincode', '')}",
                "room_name": room["name"] if room else "Standard Room",
                "unit_price": unit_price,
                "cancellation_policy": listing.get("cancellation_policy", "flexible"),
            },
            "created_at": now_utc(),
        }
        db.bookings.insert_one(booking)

        if status == "pending" and room:
            db.inventory_reservations.insert_one({
                "id": next_id("inventory_reservations"),
                "booking_id": booking_id,
                "room_type_id": room["id"],
                "rooms": body.rooms,
                "check_in": booking["check_in"],
                "check_out": booking["check_out"],
                "expires_at": datetime.now(timezone.utc) + timedelta(minutes=HOLD_MINUTES),
                "created_at": now_utc(),
            })

        db.payments.insert_one({
            "id": next_id("payments"),
            "booking_id": booking_id,
            "user_id": user["id"],
            "amount": price["total_price"],
            "currency": "INR",
            "provider": payment["provider"] if payment else "pay_at_property",
            "order_id": order_id,
            "payment_id": None,
            "status": "pending" if status == "pending" else "pay_at_property",
            "refund_status": "none",
            "refund_amount": 0,
            "created_at": now_utc(),
        })

        if status == "confirmed":
            _on_booking_confirmed(db, booking, listing)
        cache.bump_listings()
        return {"booking": booking_out(db, booking, user), "payment": payment}
    finally:
        if acquired:
            try:
                cache.client.delete(lock_key)
            except redis.RedisError:
                pass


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

    ci = date.fromisoformat(booking["check_in"])
    co = date.fromisoformat(booking["check_out"])
    if booking.get("room_type_id"):
        room = db.room_types.find_one({"id": booking["room_type_id"]})
        if room:
            av = room_availability(db, room, ci, co, ignore_booking=booking["id"])
            if booking.get("rooms", 1) > av["available_rooms"]:
                raise HTTPException(409, "Those dates were taken. Contact support for a refund")
    elif stay_days(ci, co) & unavailable_days(db, booking["listing_id"], booking["id"]):
        raise HTTPException(409, "Those dates were taken. Contact support for a refund")

    db.bookings.update_one({"id": booking_id}, {"$set": {"status": "confirmed", "payment_id": payment_id}})
    db.inventory_reservations.delete_many({"booking_id": booking_id})
    db.payments.update_one(
        {"booking_id": booking_id},
        {"$set": {"status": "paid", "payment_id": payment_id}},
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


@router.get("/{booking_id}/ticket")
def ticket(booking_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    booking, listing = get_booking(db, booking_id, user)
    guest = db.users.find_one({"id": booking["guest_id"]}) or {}
    host = db.users.find_one({"id": listing.get("host_id")}) or {}
    revealed = booking["status"] in ("confirmed", "completed")
    tcode = booking.get("ticket_code") or f"GS-{booking['id']:06d}"

    qr_payload = json.dumps({
        "ticket": tcode,
        "booking_id": booking["id"],
        "property": listing.get("title", ""),
        "check_in": booking["check_in"],
        "check_out": booking["check_out"],
        "status": booking["status"],
    })
    img = qrcode.make(qr_payload, image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    qr_svg = buf.getvalue().decode("utf-8")

    return {
        "ticket_code": tcode,
        "booking_id": booking["id"],
        "guest_name": guest.get("name", "Guest"),
        "property_name": listing.get("title", ""),
        "property_address": (
            f"{listing.get('address', '')}, {listing.get('city', '')}, {listing.get('state', '')} - {listing.get('pincode', '')}"
            if revealed
            else f"{listing.get('city', '')}, {listing.get('state', '')}"
        ),
        "room_type": booking.get("room_name", "Standard Room"),
        "rooms": booking.get("rooms", 1),
        "guests": booking["guests"],
        "check_in": booking["check_in"],
        "check_out": booking["check_out"],
        "total_price": booking["total_price"],
        "status": booking["status"],
        "host_name": host.get("name", "Host") if revealed else None,
        "host_phone": host.get("phone") if revealed else None,
        "qr_svg": qr_svg,
    }


@router.post("/{booking_id}/cancel")
def cancel(booking_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    booking, listing = get_booking(db, booking_id, user)
    if booking["status"] not in ("pending", "confirmed") or booking["check_in"] < today_ist().isoformat():
        raise HTTPException(409, "This booking can no longer be cancelled")
    was_paid = booking.get("payment_id") is not None
    db.bookings.update_one({"id": booking_id}, {"$set": {"status": "cancelled"}})
    db.inventory_reservations.delete_many({"booking_id": booking_id})
    if was_paid:
        db.payments.update_one(
            {"booking_id": booking_id},
            {"$set": {"refund_status": "initiated", "refund_amount": booking["total_price"]}},
        )
    booking = db.bookings.find_one({"id": booking_id})
    guest = db.users.find_one({"id": booking["guest_id"]}) or {}
    host = db.users.find_one({"id": listing["host_id"]}) or {}
    send_cancellation_emails(booking, guest, host, listing)
    _notify(
        db,
        booking["guest_id"],
        "booking_cancelled",
        f"Booking Cancelled: {listing.get('title', '')}",
        f"Booking #{booking_id} has been cancelled." + (" Refund initiated." if was_paid else ""),
        "/my-trips",
    )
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
