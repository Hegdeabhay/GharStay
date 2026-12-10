from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import cache
from ..database import get_db
from ..models import Booking, Listing, User
from ..security import admin_user
from ..services import listing_out, refresh_statuses, user_out

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(admin_user)])

PAID = Booking.status.in_(["confirmed", "completed"])


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db)):
    refresh_statuses(db)
    month = func.to_char(Booking.created_at, "YYYY-MM")
    monthly = db.execute(select(month, func.sum(Booking.platform_fee), func.sum(Booking.total_price), func.count())
                         .where(PAID).group_by(month).order_by(month.desc()).limit(12)).all()
    states = db.execute(select(Listing.state, func.count(Booking.id), func.sum(Booking.total_price))
                        .join(Booking, Booking.listing_id == Listing.id).where(PAID)
                        .group_by(Listing.state).order_by(func.sum(Booking.total_price).desc())).all()
    return {
        "total_bookings": db.scalar(select(func.count()).select_from(Booking).where(PAID)),
        "gross_value": db.scalar(select(func.coalesce(func.sum(Booking.total_price), 0)).where(PAID)),
        "revenue": db.scalar(select(func.coalesce(func.sum(Booking.platform_fee), 0)).where(PAID)),
        "total_users": db.scalar(select(func.count()).select_from(User)),
        "total_listings": db.scalar(select(func.count()).select_from(Listing)),
        "monthly": [{"month": m, "revenue": r, "gross": g, "bookings": n} for m, r, g, n in reversed(monthly)],
        "states": [{"state": s, "bookings": n, "gross": g} for s, n, g in states],
        "pending_kyc": [user_out(u) for u in db.scalars(select(User).where(
            User.kyc_requested, ~User.aadhaar_verified))],
        "pending_listings": [listing_out(l, exact=True) for l in db.scalars(
            select(Listing).where(~Listing.is_approved).order_by(Listing.id))],
    }


@router.post("/kyc/{user_id}/approve")
def approve_kyc(user_id: int, db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user or not user.kyc_requested:
        raise HTTPException(404, "No pending KYC for this user")
    user.aadhaar_verified, user.kyc_requested = True, False
    db.commit()
    cache.bump_listings()
    return user_out(user)


@router.post("/listings/{listing_id}/approve")
def approve_listing(listing_id: int, db: Session = Depends(get_db)):
    listing = db.get(Listing, listing_id)
    if not listing:
        raise HTTPException(404, "Listing not found")
    listing.is_approved = True
    db.commit()
    cache.bump_listings()
    return {"is_approved": True}
