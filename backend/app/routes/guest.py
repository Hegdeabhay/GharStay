from fastapi import APIRouter, Depends
from pymongo.database import Database

from ..database import get_db
from ..security import current_user
from ..services import booking_out, listing_out, refresh_statuses

router = APIRouter(prefix="/api/guest", tags=["guest"])


@router.post("/recently-viewed/{listing_id}")
def record_viewed(listing_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    recent = [x for x in (user.get("recently_viewed") or []) if x != listing_id]
    recent.insert(0, listing_id)
    db.users.update_one({"id": user["id"]}, {"$set": {"recently_viewed": recent[:8]}})
    return {"recently_viewed": recent[:8]}


@router.get("/dashboard")
def guest_dashboard(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    bookings = list(db.bookings.find({"guest_id": user["id"]}).sort("check_in", -1))
    upcoming = [booking_out(db, b, user) for b in bookings if b["status"] in ("pending", "confirmed")]
    past = [booking_out(db, b, user) for b in bookings if b["status"] == "completed"]
    cancelled = [booking_out(db, b, user) for b in bookings if b["status"] == "cancelled"]

    wish_ids = [w["listing_id"] for w in db.wishlists.find({"user_id": user["id"]})]
    wishlist = (
        [listing_out(db, l) for l in db.listings.find({"id": {"$in": wish_ids}, "is_active": True, "is_approved": True})]
        if wish_ids
        else []
    )

    recent_ids = user.get("recently_viewed") or []
    recent_map = (
        {l["id"]: listing_out(db, l) for l in db.listings.find({"id": {"$in": recent_ids}, "is_active": True, "is_approved": True})}
        if recent_ids
        else {}
    )
    recently_viewed = [recent_map[lid] for lid in recent_ids if lid in recent_map]

    unread_notifications = db.notifications.count_documents({"user_id": user["id"], "is_read": False})
    open_tickets = db.support_tickets.count_documents({"user_id": user["id"], "status": {"$nin": ["Resolved", "Closed"]}})
    reviews_count = db.reviews.count_documents({"guest_id": user["id"]})

    return {
        "upcoming": upcoming,
        "past": past,
        "cancelled": cancelled,
        "wishlist": wishlist,
        "recently_viewed": recently_viewed,
        "unread_notifications": unread_notifications,
        "open_tickets": open_tickets,
        "reviews_count": reviews_count,
    }
