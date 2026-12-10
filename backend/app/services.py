"""Serialisers and booking rules shared by the routes."""
import hashlib
import hmac
import math
from datetime import date, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .config import SECRET_KEY, today_ist
from .models import BlockedDate, Booking, Listing, User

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


def approximate_location(listing: Listing) -> tuple[float, float]:
    """Stable point 100-350 m from the property, so a 500 m circle around it still contains the property."""
    digest = hmac.new(SECRET_KEY.encode(), f"loc:{listing.id}".encode(), hashlib.sha256).digest()
    angle = int.from_bytes(digest[:2], "big") / 65535 * 2 * math.pi
    metres = 100 + int.from_bytes(digest[2:4], "big") / 65535 * 250
    dlat = metres * math.cos(angle) / 111_320
    dlng = metres * math.sin(angle) / (111_320 * math.cos(math.radians(listing.latitude)))
    return round(listing.latitude + dlat, 5), round(listing.longitude + dlng, 5)


def user_out(u: User) -> dict:
    return {
        "id": u.id, "name": u.name, "phone": u.phone, "email": u.email, "role": u.role,
        "avatar_url": u.avatar_url, "is_verified": u.is_verified,
        "email_verified": u.email_verified, "phone_verified": u.phone_verified,
        "verification_method": u.verification_method,
        "aadhaar_verified": u.aadhaar_verified,
        "kyc_requested": u.kyc_requested, "bank_account": u.bank_account, "language": u.language,
        "state": u.state,
    }


def listing_out(l: Listing, exact: bool = False) -> dict:
    """Public view by default: no address, pincode or true coordinates."""
    lat, lng = (l.latitude, l.longitude) if exact else approximate_location(l)
    data = {
        k: getattr(l, k)
        for k in (
            "id", "host_id", "title", "description", "city", "state", "price_per_night", "max_guests",
            "bedrooms", "beds", "bathrooms", "property_type", "category", "amenities", "food_type", "rules",
            "images", "languages", "nearby", "is_active", "is_approved", "rating", "total_reviews",
        )
    }
    data.update(
        latitude=lat, longitude=lng, exact_location=exact,
        created_at=l.created_at.isoformat(),
        host={"id": l.host.id, "name": l.host.name, "avatar_url": l.host.avatar_url,
              "aadhaar_verified": l.host.aadhaar_verified},
    )
    if exact:
        data.update(address=l.address, pincode=l.pincode)
    return data


def refresh_statuses(db: Session):
    """Finished stays become completed; abandoned unpaid holds become cancelled."""
    db.execute(
        update(Booking).where(Booking.status == "confirmed", Booking.check_out <= today_ist())
        .values(status="completed")
    )
    db.execute(
        update(Booking)
        .where(Booking.status == "pending",
               Booking.created_at < func.now() - timedelta(minutes=HOLD_MINUTES))
        .values(status="cancelled")
    )
    db.commit()


def unavailable_days(db: Session, listing_id: int, ignore_booking: int | None = None) -> set[date]:
    start = today_ist()
    q = select(Booking).where(
        Booking.listing_id == listing_id, Booking.status.in_(["pending", "confirmed"]),
        Booking.check_out > start,
    )
    if ignore_booking:
        q = q.where(Booking.id != ignore_booking)
    days: set[date] = set()
    for b in db.scalars(q):
        days.update(b.check_in + timedelta(i) for i in range((b.check_out - b.check_in).days))
    days.update(db.scalars(select(BlockedDate.day).where(
        BlockedDate.listing_id == listing_id, BlockedDate.day >= start)))
    return days


def booking_out(b: Booking, viewer: User) -> dict:
    revealed = b.status in ("confirmed", "completed")
    is_owner = viewer.id in (b.listing.host_id, b.listing.manager_id) or viewer.role == "admin"
    listing = listing_out(b.listing, exact=revealed or is_owner)
    data = {
        "id": b.id, "listing_id": b.listing_id, "guest_id": b.guest_id,
        "check_in": b.check_in.isoformat(), "check_out": b.check_out.isoformat(), "guests": b.guests,
        "total_price": b.total_price, "status": b.status, "payment_method": b.payment_method,
        "payment_id": b.payment_id, "created_at": b.created_at.isoformat(), "listing": listing,
        "guest_name": b.guest.name,
        "nights": (b.check_out - b.check_in).days,
    }
    data["guest_fee"] = _guest_fee_from_total(b.total_price)
    data["subtotal"] = b.total_price - data["guest_fee"]
    if is_owner:
        data.update(platform_fee=b.platform_fee, host_payout=b.host_payout)
        if revealed:
            data["guest_phone"] = b.guest.phone
    if revealed:
        data["host_phone"] = b.listing.host.phone
    return data


def _guest_fee_from_total(total: int) -> int:
    # Derived from the stored total, so later price changes never alter old bookings.
    subtotal = round(total * 100 / (100 + GUEST_FEE_PCT))
    for s in (subtotal - 1, subtotal, subtotal + 1):
        if s + (s * GUEST_FEE_PCT + 50) // 100 == total:
            return total - s
    return total - subtotal

