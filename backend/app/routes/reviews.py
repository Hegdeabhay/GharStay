from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import cache
from ..database import get_db
from ..models import Booking, Listing, Review, User
from ..schemas import ReviewIn
from ..security import current_user
from ..services import refresh_statuses

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


@router.post("", status_code=201)
def create(body: ReviewIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    stayed = db.scalar(select(Booking.id).where(
        Booking.listing_id == body.listing_id, Booking.guest_id == user.id, Booking.status == "completed").limit(1))
    if not stayed:
        raise HTTPException(403, "You can review a stay after completing it")
    listing = db.get(Listing, body.listing_id, with_for_update=True)
    if db.scalar(select(Review.id).where(Review.listing_id == body.listing_id, Review.guest_id == user.id)):
        raise HTTPException(409, "You have already reviewed this stay")
    db.add(Review(guest_id=user.id, **body.model_dump()))
    db.flush()
    avg, count = db.execute(select(func.avg(Review.rating), func.count()).where(
        Review.listing_id == body.listing_id)).one()
    listing.rating, listing.total_reviews = round(float(avg), 2), count
    db.commit()
    cache.bump_listings()
    return {"rating": listing.rating, "total_reviews": count}
