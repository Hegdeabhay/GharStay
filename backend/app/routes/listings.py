from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.orm import Session, joinedload

from .. import cache
from ..config import AUTO_APPROVE_LISTINGS
from ..database import get_db
from ..models import BlockedDate, Booking, Listing, Review, User, Wishlist
from ..schemas import NORTHEAST, ListingIn
from ..security import current_user, host_user, optional_user
from ..services import listing_out, refresh_statuses, unavailable_days

router = APIRouter(prefix="/api", tags=["listings"])


def contains(column, text: str):
    return func.lower(column).contains(text.strip().lower(), autoescape=True)


@router.get("/listings")
def search(
    state: str = "", city: str = "", q: str = "", region: str = "", category: str = "",
    property_type: str = "", food: str = "", amenities: str = "",
    min_price: int | None = Query(None, ge=0), max_price: int | None = Query(None, ge=0),
    guests: int | None = Query(None, ge=1), check_in: date | None = None, check_out: date | None = None,
    lat: float | None = None, lng: float | None = None, radius_km: float = Query(100, gt=0, le=1000),
    db: Session = Depends(get_db),
):
    params = {k: str(v) for k, v in locals().items() if k != "db" and v not in (None, "")}
    key = f"search:{cache.listings_version()}:{sorted(params.items())}"
    if (hit := cache.get_json(key)) is not None:
        return hit

    stmt = select(Listing).options(joinedload(Listing.host)).where(Listing.is_active, Listing.is_approved)
    if state:
        stmt = stmt.where(Listing.state == state)
    if region == "northeast":
        stmt = stmt.where(Listing.state.in_(NORTHEAST))
    if city:
        stmt = stmt.where(contains(Listing.city, city))
    if q:
        stmt = stmt.where(or_(contains(Listing.city, q), contains(Listing.state, q), contains(Listing.title, q)))
    if category:
        stmt = stmt.where(Listing.category == category)
    if property_type:
        stmt = stmt.where(Listing.property_type == property_type)
    if food:
        # "both" kitchens serve veg and non-veg; Jain kitchens are also vegetarian.
        accepted = {"veg": ["veg", "jain", "both"], "non-veg": ["non-veg", "both"],
                    "jain": ["jain"], "both": ["both"]}.get(food, [food])
        stmt = stmt.where(Listing.food_type.in_(accepted))
    for item in filter(None, amenities.split(",")):
        stmt = stmt.where(Listing.amenities.contains([item]))
    if min_price is not None:
        stmt = stmt.where(Listing.price_per_night >= min_price)
    if max_price is not None:
        stmt = stmt.where(Listing.price_per_night <= max_price)
    if guests:
        stmt = stmt.where(Listing.max_guests >= guests)
    if check_in and check_out and check_out > check_in:
        refresh_statuses(db)
        stmt = stmt.where(
            ~exists().where(and_(Booking.listing_id == Listing.id, Booking.status.in_(["pending", "confirmed"]),
                                 Booking.check_in < check_out, Booking.check_out > check_in)),
            ~exists().where(and_(BlockedDate.listing_id == Listing.id,
                                 BlockedDate.day >= check_in, BlockedDate.day < check_out)),
        )
    if lat is not None and lng is not None:
        point = func.ST_GeogFromText(f"SRID=4326;POINT({float(lng)} {float(lat)})")
        stmt = stmt.where(func.ST_DWithin(Listing.location, point, radius_km * 1000)).order_by(
            func.ST_Distance(Listing.location, point))
    else:
        stmt = stmt.order_by(Listing.created_at.desc(), Listing.id.desc())

    result = [listing_out(l) for l in db.scalars(stmt.limit(200))]
    cache.set_json(key, result, ttl=30)
    return result


@router.get("/listings/{listing_id}")
def detail(listing_id: int, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, listing_id)
    owner = bool(user and listing and (user.id == listing.host_id or user.role == "admin"))
    if not listing or (not owner and not (listing.is_active and listing.is_approved)):
        raise HTTPException(404, "Listing not found")
    refresh_statuses(db)
    data = listing_out(listing, exact=owner)
    reviews = db.scalars(select(Review).options(joinedload(Review.guest))
                         .where(Review.listing_id == listing_id).order_by(Review.created_at.desc()))
    data["reviews"] = [
        {"id": r.id, "rating": r.rating, "comment": r.comment, "photos": r.photos,
         "guest_name": r.guest.name, "created_at": r.created_at.isoformat()}
        for r in reviews
    ]
    data["unavailable"] = sorted(d.isoformat() for d in unavailable_days(db, listing_id))
    data["host"]["languages"] = listing.languages
    return data


@router.post("/listings", status_code=201)
def create(body: ListingIn, user: User = Depends(host_user), db: Session = Depends(get_db)):
    if not user.email_verified:
        raise HTTPException(403, "Please verify your email to create a listing")
    data = body.model_dump()
    manager_id = user.id if user.role == "property_manager" else None
    listing = Listing(host_id=user.id, manager_id=manager_id, is_approved=AUTO_APPROVE_LISTINGS, **data)
    db.add(listing)
    db.commit()
    db.refresh(listing)
    cache.bump_listings()
    return listing_out(listing, exact=True)


@router.put("/listings/{listing_id}/active")
def set_active(listing_id: int, active: bool, user: User = Depends(host_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, listing_id)
    if not listing or listing.host_id != user.id:
        raise HTTPException(404, "Listing not found")
    listing.is_active = active
    db.commit()
    cache.bump_listings()
    return {"is_active": active}


@router.get("/wishlist")
def wishlist(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Listing).join(Wishlist, Wishlist.listing_id == Listing.id)
                      .where(Wishlist.user_id == user.id, Listing.is_active, Listing.is_approved))
    return [listing_out(l) for l in rows]


@router.put("/wishlist/{listing_id}")
def toggle_wishlist(listing_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not db.get(Listing, listing_id):
        raise HTTPException(404, "Listing not found")
    row = db.scalar(select(Wishlist).where(Wishlist.user_id == user.id, Wishlist.listing_id == listing_id))
    if row:
        db.delete(row)
    else:
        db.add(Wishlist(user_id=user.id, listing_id=listing_id))
    db.commit()
    return {"saved": not row}
