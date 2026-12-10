import hashlib
import hmac
import secrets
from datetime import timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import cache
from ..config import DEMO_MODE, RAZORPAY_ENABLED, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, today_ist
from ..database import get_db
from ..email_service import send_booking_confirmation_emails, send_cancellation_emails
from ..models import Booking, Listing, ManagerSettings, Message, User
from ..schemas import BookingIn, MessageIn, PaymentIn
from ..security import current_user
from ..services import booking_out, price_breakdown, refresh_statuses, unavailable_days

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


def get_booking(db: Session, booking_id: int, user: User, lock: bool = False) -> Booking:
    """Return the booking only to its guest, its host, its manager or an admin."""
    booking = db.get(Booking, booking_id, with_for_update=lock)
    if not booking or not (user.id in (booking.guest_id, booking.listing.host_id, booking.listing.manager_id) or user.role == "admin"):
        raise HTTPException(404, "Booking not found")
    return booking


def _on_booking_confirmed(db: Session, booking: Booking):
    listing = booking.listing
    guest = booking.guest
    host = listing.host
    send_booking_confirmation_emails(booking, guest, host, listing)
    if listing.manager_id:
        settings = db.scalar(select(ManagerSettings).where(ManagerSettings.manager_id == listing.manager_id))
        rules = (settings.rules if settings else {}) or {}
        if rules.get("rule_booking_checkin_msg", True):
            maps_url = f"https://maps.google.com/?q={listing.latitude},{listing.longitude}"
            db.add(Message(
                booking_id=booking.id,
                sender_id=listing.manager_id,
                channel="gharstay",
                is_read=True,
                message=(
                    f"Namaste {guest.name}! Your booking at {listing.title} is confirmed. "
                    f"Check-in time is 12:00 PM. Address: {listing.address}, {listing.city}. "
                    f"Google Map: {maps_url}"
                ),
            ))
            db.commit()


def lock_listing(db: Session, listing_id: int) -> Listing | None:
    # Row lock serialises concurrent bookings of one property, preventing double booking.
    return db.scalar(select(Listing).where(Listing.id == listing_id).with_for_update())


def stay_days(check_in, check_out):
    return {check_in + timedelta(i) for i in range((check_out - check_in).days)}


@router.post("", status_code=201)
def create(body: BookingIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not user.email_verified:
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
    listing = lock_listing(db, body.listing_id)
    if not listing or not listing.is_active or not listing.is_approved:
        raise HTTPException(404, "Listing not found")
    if listing.host_id == user.id:
        raise HTTPException(400, "You cannot book your own listing")
    if body.guests > listing.max_guests:
        raise HTTPException(400, f"This stay allows up to {listing.max_guests} guests")
    if stay_days(body.check_in, body.check_out) & unavailable_days(db, listing.id):
        raise HTTPException(409, "Those dates are not available")

    price = price_breakdown(listing.price_per_night, nights)
    booking = Booking(
        listing_id=listing.id, guest_id=user.id, check_in=body.check_in, check_out=body.check_out,
        guests=body.guests, payment_method=body.payment_method,
        total_price=price["total_price"], platform_fee=price["platform_fee"], host_payout=price["host_payout"],
        status="confirmed" if body.payment_method == "pay_at_property" else "pending",
    )
    payment = None
    if body.payment_method != "pay_at_property":
        if RAZORPAY_ENABLED:
            try:
                res = httpx.post("https://api.razorpay.com/v1/orders",
                                 auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
                                 json={"amount": price["total_price"] * 100, "currency": "INR"}, timeout=15)
                res.raise_for_status()
            except httpx.HTTPError:
                raise HTTPException(502, "Could not reach Razorpay")
            booking.order_id = res.json()["id"]
            payment = {"provider": "razorpay", "key_id": RAZORPAY_KEY_ID, "order_id": booking.order_id,
                       "amount": price["total_price"] * 100}
        else:
            booking.order_id = f"order_mock_{secrets.token_hex(8)}"
            payment = {"provider": "mock", "order_id": booking.order_id, "amount": price["total_price"] * 100}
    db.add(booking)
    db.commit()
    db.refresh(booking)
    if booking.status == "confirmed":
        _on_booking_confirmed(db, booking)
    cache.bump_listings()
    return {"booking": booking_out(booking, user), "payment": payment}


@router.post("/{booking_id}/pay")
def pay(booking_id: int, body: PaymentIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    booking = get_booking(db, booking_id, user)
    if booking.guest_id != user.id:
        raise HTTPException(403, "Only the guest can pay")
    lock_listing(db, booking.listing_id)
    db.refresh(booking, with_for_update=True)
    if booking.status != "pending":
        raise HTTPException(409, "This booking is no longer awaiting payment. Please book again")
    if RAZORPAY_ENABLED:
        expected = hmac.new(RAZORPAY_KEY_SECRET.encode(),
                            f"{booking.order_id}|{body.razorpay_payment_id}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected.encode(), body.razorpay_signature.encode()):
            raise HTTPException(400, "Payment verification failed")
        booking.payment_id = body.razorpay_payment_id
    elif DEMO_MODE:
        booking.payment_id = f"pay_mock_{secrets.token_hex(8)}"
    else:
        raise HTTPException(503, "Online payments are not configured")
    if stay_days(booking.check_in, booking.check_out) & unavailable_days(db, booking.listing_id, booking.id):
        raise HTTPException(409, "Those dates were taken. Contact support for a refund")
    booking.status = "confirmed"
    db.commit()
    _on_booking_confirmed(db, booking)
    return booking_out(booking, user)


@router.get("/my")
def mine(user: User = Depends(current_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    rows = db.scalars(select(Booking).where(Booking.guest_id == user.id).order_by(Booking.check_in.desc()))
    return [booking_out(b, user) for b in rows]


@router.get("/{booking_id}")
def one(booking_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    return booking_out(get_booking(db, booking_id, user), user)


@router.post("/{booking_id}/cancel")
def cancel(booking_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    booking = get_booking(db, booking_id, user, lock=True)
    if booking.status not in ("pending", "confirmed") or booking.check_in < today_ist():
        raise HTTPException(409, "This booking can no longer be cancelled")
    booking.status = "cancelled"
    db.commit()
    send_cancellation_emails(booking, booking.guest, booking.listing.host, booking.listing)
    cache.bump_listings()
    return booking_out(booking, user)


def message_out(m: Message) -> dict:
    return {"id": m.id, "sender_id": m.sender_id, "message": m.message, "created_at": m.created_at.isoformat()}


@router.get("/{booking_id}/messages")
def messages(booking_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    get_booking(db, booking_id, user)
    rows = db.scalars(select(Message).where(Message.booking_id == booking_id).order_by(Message.id))
    return [message_out(m) for m in rows]


@router.post("/{booking_id}/messages", status_code=201)
def send(booking_id: int, body: MessageIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    get_booking(db, booking_id, user)
    msg = Message(booking_id=booking_id, sender_id=user.id, message=body.message.strip())
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return message_out(msg)
