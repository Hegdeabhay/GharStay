from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..database import get_db, next_id
from ..models import now_utc
from ..schemas import ReviewIn
from ..security import current_user
from ..services import refresh_statuses

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


@router.post("", status_code=201)
def create(body: ReviewIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    stayed = db.bookings.find_one({"listing_id": body.listing_id, "guest_id": user["id"], "status": "completed"})
    if not stayed:
        raise HTTPException(403, "You can review a stay after completing it")
    listing = db.listings.find_one({"id": body.listing_id})
    if not listing:
        raise HTTPException(404, "Listing not found")
    if db.reviews.find_one({"listing_id": body.listing_id, "guest_id": user["id"]}):
        raise HTTPException(409, "You have already reviewed this stay")

    db.reviews.insert_one({
        "id": next_id("reviews"),
        "guest_id": user["id"],
        **body.model_dump(),
        "created_at": now_utc(),
    })
    agg = list(db.reviews.aggregate([
        {"$match": {"listing_id": body.listing_id}},
        {"$group": {"_id": None, "avg": {"$avg": "$rating"}, "count": {"$sum": 1}}},
    ]))
    avg = round(float(agg[0]["avg"]), 2) if agg else float(body.rating)
    count = int(agg[0]["count"]) if agg else 1
    db.listings.update_one({"id": body.listing_id}, {"$set": {"rating": avg, "total_reviews": count}})
    cache.bump_listings()
    return {"rating": avg, "total_reviews": count}
