from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import cache
from ..config import today_ist
from ..database import get_db
from ..models import BlockedDate, Booking, Listing, User
from ..schemas import STATES, BlockIn, HostApplyIn
from ..security import current_user, host_user
from ..services import booking_out, listing_out, refresh_statuses, unavailable_days, user_out

router = APIRouter(prefix="/api/host", tags=["host"])


@router.post("/become")
def become_host(body: HostApplyIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.state not in STATES:
        raise HTTPException(422, "Unknown state")
    if not user.phone:
        raise HTTPException(400, "Hosts must log in with a mobile number so guests can reach them")
    if user.role == "guest":
        user.role = "host"
    user.name, user.state = body.name, body.state
    if body.bank_last4:
        user.bank_account = f"XXXXXX{body.bank_last4}"
    user.kyc_requested = not user.aadhaar_verified
    db.commit()
    return user_out(user)


@router.get("/dashboard")
def dashboard(user: User = Depends(host_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    listings = list(db.scalars(select(Listing).where(Listing.host_id == user.id).order_by(Listing.id.desc())))
    bookings = list(db.scalars(select(Booking).join(Listing).where(Listing.host_id == user.id)
                               .order_by(Booking.check_in)))
    blocked = db.scalars(select(BlockedDate).where(
        BlockedDate.listing_id.in_([l.id for l in listings]), BlockedDate.day >= today_ist()))
    blocked_map: dict[int, list[str]] = {}
    for row in blocked:
        blocked_map.setdefault(row.listing_id, []).append(row.day.isoformat())
    booked_map = {}
    for b in bookings:
        if b.status in ("confirmed", "pending"):
            booked_map.setdefault(b.listing_id, []).extend(
                (b.check_in + timedelta(i)).isoformat() for i in range((b.check_out - b.check_in).days))
    return {
        "listings": [listing_out(l, exact=True) for l in listings],
        "upcoming": [booking_out(b, user) for b in bookings
                     if b.status == "confirmed" and b.check_out > today_ist()],
        "earnings": {
            "completed": sum(b.host_payout for b in bookings if b.status == "completed"),
            "upcoming": sum(b.host_payout for b in bookings if b.status == "confirmed"),
        },
        "blocked": blocked_map,
        "booked": booked_map,
    }


@router.put("/calendar")
def set_block(body: BlockIn, user: User = Depends(host_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, body.listing_id, with_for_update=True)
    if not listing or listing.host_id != user.id:
        raise HTTPException(404, "Listing not found")
    if body.day < today_ist():
        raise HTTPException(400, "Cannot change past dates")
    row = db.scalar(select(BlockedDate).where(BlockedDate.listing_id == listing.id, BlockedDate.day == body.day))
    if body.blocked and not row:
        if body.day in unavailable_days(db, listing.id):
            raise HTTPException(409, "That date already has a booking")
        db.add(BlockedDate(listing_id=listing.id, day=body.day))
    elif not body.blocked and row:
        db.delete(row)
    db.commit()
    cache.bump_listings()
    return {"day": body.day, "blocked": body.blocked}
