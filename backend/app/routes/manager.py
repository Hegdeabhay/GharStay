from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from .. import cache
from ..config import today_ist
from ..database import get_db
from ..email_service import send_payout_email
from ..models import (
    BlockedDate,
    Booking,
    CleaningTask,
    Listing,
    ManagerSettings,
    ManagerSubscription,
    Message,
    User,
)
from ..schemas import (
    AutomationRulesIn,
    BulkBlockIn,
    BulkPriceIn,
    CleaningTaskIn,
    CleaningTaskUpdateIn,
    ReplyIn,
    SubscriptionIn,
    WebsiteIn,
)
from ..security import current_user, manager_user
from ..services import listing_out, refresh_statuses, unavailable_days, user_out

router = APIRouter(prefix="/api", tags=["manager"])

DEFAULT_RULES = {
    "rule_booking_checkin_msg": True,
    "rule_checkout_cleaning_task": True,
    "rule_pre_checkin_otp": True,
    "rule_checkout_review_request": True,
}

PLANS = {
    "free": {"price": 0, "listings_limit": 3},
    "pro": {"price": 999, "listings_limit": 50},
    "enterprise": {"price": 4999, "listings_limit": 500},
}


def _managed_listings(db: Session, user: User) -> list[Listing]:
    stmt = select(Listing).options(joinedload(Listing.host)).where(
        (Listing.manager_id == user.id) | (Listing.host_id == user.id)
    ).order_by(Listing.id)
    return list(db.scalars(stmt))


def _get_or_create_settings(db: Session, user: User) -> ManagerSettings:
    settings = db.scalar(select(ManagerSettings).where(ManagerSettings.manager_id == user.id))
    if not settings:
        slug_base = (user.name or f"manager-{user.id}").lower().replace(" ", "-")
        slug = "".join(c for c in slug_base if c.isalnum() or c == "-")[:40] or f"stays-{user.id}"
        if db.scalar(select(ManagerSettings).where(ManagerSettings.slug == slug)):
            slug = f"{slug}-{user.id}"
        settings = ManagerSettings(
            manager_id=user.id,
            slug=slug,
            brand_name=f"{user.name} Stays" if user.name else "GharStay Partner",
            rules=dict(DEFAULT_RULES),
            auto_reply_after_10pm=True,
        )
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


def _get_subscription(db: Session, user: User) -> ManagerSubscription:
    sub = db.scalar(
        select(ManagerSubscription)
        .where(ManagerSubscription.manager_id == user.id)
        .order_by(ManagerSubscription.id.desc())
    )
    if not sub:
        sub = ManagerSubscription(manager_id=user.id, plan="free", price=0, listings_limit=3)
        db.add(sub)
        db.commit()
        db.refresh(sub)
    return sub


@router.post("/manager/become")
def become_manager(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not user.email_verified:
        raise HTTPException(403, "Please verify your email to become a Property Manager")
    if user.role != "admin":
        user.role = "property_manager"
    db.commit()
    _get_subscription(db, user)
    _get_or_create_settings(db, user)
    return user_out(user)


@router.get("/manager/stats")
def manager_stats(user: User = Depends(manager_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    listings = _managed_listings(db, user)
    listing_ids = [l.id for l in listings]
    today = today_ist()
    month_start = today.replace(day=1)

    bookings = (
        list(db.scalars(
            select(Booking).where(
                Booking.listing_id.in_(listing_ids),
                Booking.status.in_(["confirmed", "completed", "pending"]),
            )
        ))
        if listing_ids
        else []
    )

    month_revenue = sum(
        b.total_price for b in bookings
        if b.status in ("confirmed", "completed") and b.check_in >= month_start
    )

    # Occupancy % over next 30 days
    total_room_nights = max(len(listing_ids) * 30, 1)
    booked_nights = 0
    end_30 = today + timedelta(days=30)
    for b in bookings:
        if b.status in ("confirmed", "completed"):
            s = max(b.check_in, today)
            e = min(b.check_out, end_30)
            if e > s:
                booked_nights += (e - s).days
    occupancy_pct = round(min(100.0, (booked_nights / total_room_nights) * 100), 1) if listing_ids else 0.0

    pending_cleanings = (
        db.scalar(
            select(func.count()).select_from(CleaningTask).where(
                CleaningTask.listing_id.in_(listing_ids),
                CleaningTask.status != "done",
            )
        )
        if listing_ids
        else 0
    )

    pending_messages = (
        db.scalar(
            select(func.count()).select_from(Message).join(Booking).where(
                Booking.listing_id.in_(listing_ids),
                Message.sender_id != user.id,
                Message.is_read == False,  # noqa: E712
            )
        )
        if listing_ids
        else 0
    )

    sub = _get_subscription(db, user)
    return {
        "total_properties": len(listings),
        "occupancy_pct": occupancy_pct,
        "month_revenue": month_revenue,
        "pending_cleanings": pending_cleanings or 0,
        "pending_messages": pending_messages or 0,
        "subscription": {
            "plan": sub.plan,
            "price": sub.price,
            "listings_limit": sub.listings_limit,
        },
        "properties": [listing_out(l, exact=True) for l in listings],
    }


@router.get("/manager/calendar")
def manager_calendar(
    start: date = Query(default=None),
    end: date = Query(default=None),
    user: User = Depends(manager_user),
    db: Session = Depends(get_db),
):
    refresh_statuses(db)
    start_day = start or today_ist()
    end_day = end or (start_day + timedelta(days=30))
    listings = _managed_listings(db, user)
    listing_ids = [l.id for l in listings]

    bookings = (
        list(db.scalars(
            select(Booking).options(joinedload(Booking.guest)).where(
                Booking.listing_id.in_(listing_ids),
                Booking.status.in_(["confirmed", "pending", "completed"]),
                Booking.check_in <= end_day,
                Booking.check_out >= start_day,
            )
        ))
        if listing_ids
        else []
    )

    blocked = (
        list(db.scalars(
            select(BlockedDate).where(
                BlockedDate.listing_id.in_(listing_ids),
                BlockedDate.day >= start_day,
                BlockedDate.day <= end_day,
            )
        ))
        if listing_ids
        else []
    )

    return {
        "start": start_day.isoformat(),
        "end": end_day.isoformat(),
        "properties": [
            {"id": l.id, "title": l.title, "city": l.city, "state": l.state, "price_per_night": l.price_per_night}
            for l in listings
        ],
        "events": [
            {
                "booking_id": b.id,
                "listing_id": b.listing_id,
                "guest_name": b.guest.name,
                "check_in": b.check_in.isoformat(),
                "check_out": b.check_out.isoformat(),
                "status": "confirmed" if b.status == "completed" else b.status,
            }
            for b in bookings
        ],
        "blocked": [{"listing_id": r.listing_id, "day": r.day.isoformat()} for r in blocked],
    }


@router.put("/manager/calendar/bulk-block")
def bulk_block_date(body: BulkBlockIn, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    if body.day < today_ist():
        raise HTTPException(400, "Cannot modify past dates")
    listings = _managed_listings(db, user)
    if body.listing_ids:
        target_ids = {l.id for l in listings} & set(body.listing_ids)
    else:
        target_ids = {l.id for l in listings}
    if not target_ids:
        raise HTTPException(404, "No managed properties found")

    updated = 0
    for lid in target_ids:
        existing = db.scalar(select(BlockedDate).where(BlockedDate.listing_id == lid, BlockedDate.day == body.day))
        if body.blocked and not existing:
            if body.day not in unavailable_days(db, lid):
                db.add(BlockedDate(listing_id=lid, day=body.day))
                updated += 1
        elif not body.blocked and existing:
            db.delete(existing)
            updated += 1
    db.commit()
    cache.bump_listings()
    return {"day": body.day.isoformat(), "blocked": body.blocked, "updated_properties": updated}


@router.get("/manager/inbox")
def manager_inbox(
    filter: str = Query("all"),
    user: User = Depends(manager_user),
    db: Session = Depends(get_db),
):
    listings = _managed_listings(db, user)
    listing_map = {l.id: l for l in listings}
    listing_ids = list(listing_map.keys())
    if not listing_ids:
        return {"threads": [], "auto_reply_after_10pm": True}

    bookings = list(db.scalars(
        select(Booking).options(joinedload(Booking.guest)).where(
            Booking.listing_id.in_(listing_ids)
        ).order_by(Booking.id.desc())
    ))
    booking_ids = [b.id for b in bookings]
    msgs = (
        list(db.scalars(
            select(Message).where(Message.booking_id.in_(booking_ids)).order_by(Message.id)
        ))
        if booking_ids
        else []
    )
    msg_by_booking: dict[int, list[Message]] = {}
    for m in msgs:
        msg_by_booking.setdefault(m.booking_id, []).append(m)

    threads = []
    for b in bookings:
        b_msgs = msg_by_booking.get(b.id, [])
        if not b_msgs:
            continue
        unread_count = sum(1 for m in b_msgs if m.sender_id != user.id and not m.is_read)
        pending_reply = b_msgs[-1].sender_id != user.id
        if filter == "unread" and unread_count == 0:
            continue
        if filter == "pending_reply" and not pending_reply:
            continue
        channel = b_msgs[0].channel or "gharstay"
        threads.append({
            "booking_id": b.id,
            "listing_id": b.listing_id,
            "listing_title": listing_map[b.listing_id].title,
            "guest_name": b.guest.name,
            "check_in": b.check_in.isoformat(),
            "check_out": b.check_out.isoformat(),
            "channel": channel,
            "unread_count": unread_count,
            "pending_reply": pending_reply,
            "last_message": b_msgs[-1].message,
            "last_message_at": b_msgs[-1].created_at.isoformat(),
            "messages": [
                {
                    "id": m.id,
                    "sender_id": m.sender_id,
                    "is_manager": m.sender_id == user.id,
                    "channel": m.channel,
                    "is_read": m.is_read,
                    "message": m.message,
                    "created_at": m.created_at.isoformat(),
                }
                for m in b_msgs
            ],
        })
    threads.sort(key=lambda t: t["last_message_at"], reverse=True)
    settings = _get_or_create_settings(db, user)
    return {"threads": threads, "auto_reply_after_10pm": settings.auto_reply_after_10pm}


@router.post("/manager/inbox/{booking_id}/reply", status_code=201)
def manager_reply(
    booking_id: int,
    body: ReplyIn,
    user: User = Depends(manager_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if not booking or (booking.listing.manager_id != user.id and booking.listing.host_id != user.id and user.role != "admin"):
        raise HTTPException(404, "Conversation not found")

    prev_msgs = list(db.scalars(select(Message).where(Message.booking_id == booking_id)))
    channel = prev_msgs[0].channel if prev_msgs else "gharstay"
    for m in prev_msgs:
        if m.sender_id != user.id:
            m.is_read = True

    reply = Message(
        booking_id=booking_id,
        sender_id=user.id,
        channel=channel,
        is_read=True,
        message=body.message.strip(),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    return {
        "id": reply.id,
        "sender_id": reply.sender_id,
        "is_manager": True,
        "channel": reply.channel,
        "is_read": reply.is_read,
        "message": reply.message,
        "created_at": reply.created_at.isoformat(),
    }


@router.post("/manager/inbox/{booking_id}/simulate-guest-message", status_code=201)
def simulate_guest_message(
    booking_id: int,
    body: ReplyIn,
    after_10pm: bool = Query(False),
    user: User = Depends(manager_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if not booking or (booking.listing.manager_id != user.id and booking.listing.host_id != user.id):
        raise HTTPException(404, "Booking not found")
    guest_msg = Message(
        booking_id=booking_id,
        sender_id=booking.guest_id,
        channel="gharstay",
        is_read=False,
        message=body.message.strip(),
    )
    db.add(guest_msg)
    db.flush()

    settings = _get_or_create_settings(db, user)
    now_ist = datetime.now(ZoneInfo("Asia/Kolkata"))
    auto_replied = False
    if settings.auto_reply_after_10pm and (after_10pm or now_ist.hour >= 22):
        db.add(Message(
            booking_id=booking_id,
            sender_id=user.id,
            channel="gharstay",
            is_read=True,
            message="We will reply tomorrow morning",
        ))
        auto_replied = True
    db.commit()
    return {"auto_replied": auto_replied}


@router.get("/manager/pricing")
def manager_pricing(user: User = Depends(manager_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    listings = _managed_listings(db, user)
    today = today_ist()
    next_7 = today + timedelta(days=7)
    has_weekend = any((today + timedelta(days=i)).weekday() in (4, 5, 6) for i in range(7))

    # City averages from all active approved listings
    city_avgs = dict(db.execute(
        select(Listing.city, func.avg(Listing.price_per_night))
        .where(Listing.is_active == True)  # noqa: E712
        .group_by(Listing.city)
    ).all())

    rows = []
    for l in listings:
        bookings = list(db.scalars(
            select(Booking).where(
                Booking.listing_id == l.id,
                Booking.status.in_(["confirmed", "pending"]),
                Booking.check_in < next_7,
                Booking.check_out > today,
            )
        ))
        booked_days = 0
        for b in bookings:
            s = max(b.check_in, today)
            e = min(b.check_out, next_7)
            if e > s:
                booked_days += (e - s).days
        occ_7d = round(min(100.0, (booked_days / 7) * 100), 1)
        base = l.price_per_night
        if occ_7d < 30:
            suggested = max(500, round(base * 0.85))
            rule = "Low occupancy (<30% next 7d): -15%"
        elif has_weekend:
            suggested = round(base * 1.20)
            rule = "Weekend / Festival demand: +20%"
        else:
            suggested = base
            rule = "Optimal base rate"
        comp_avg = round(float(city_avgs.get(l.city) or base))
        rows.append({
            "id": l.id,
            "title": l.title,
            "city": l.city,
            "state": l.state,
            "base_price": base,
            "suggested_price": suggested,
            "occupancy_7d": occ_7d,
            "competitor_avg_price": comp_avg,
            "rule_applied": rule,
        })
    return {"listings": rows}


@router.post("/manager/bulk-price-update")
def bulk_price_update(body: BulkPriceIn, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    listings = _managed_listings(db, user)
    allowed_ids = {l.id for l in listings}
    target_ids = [lid for lid in body.listing_ids if lid in allowed_ids]
    if not target_ids:
        raise HTTPException(404, "No matching managed listings found")
    for l in listings:
        if l.id in target_ids:
            l.price_per_night = body.price
    db.commit()
    cache.bump_listings()
    return {"updated": len(target_ids), "price": body.price, "reason": body.reason}


@router.get("/manager/automation")
def get_automation(user: User = Depends(manager_user), db: Session = Depends(get_db)):
    settings = _get_or_create_settings(db, user)
    rules = {**DEFAULT_RULES, **(settings.rules or {})}
    return {**rules, "auto_reply_after_10pm": settings.auto_reply_after_10pm}


@router.post("/manager/automation")
def save_automation(body: AutomationRulesIn, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    settings = _get_or_create_settings(db, user)
    settings.rules = {
        "rule_booking_checkin_msg": body.rule_booking_checkin_msg,
        "rule_checkout_cleaning_task": body.rule_checkout_cleaning_task,
        "rule_pre_checkin_otp": body.rule_pre_checkin_otp,
        "rule_checkout_review_request": body.rule_checkout_review_request,
    }
    settings.auto_reply_after_10pm = body.auto_reply_after_10pm
    db.commit()
    return {**settings.rules, "auto_reply_after_10pm": settings.auto_reply_after_10pm}


@router.get("/manager/cleaning-tasks")
def list_cleaning_tasks(user: User = Depends(manager_user), db: Session = Depends(get_db)):
    listings = _managed_listings(db, user)
    listing_map = {l.id: l for l in listings}
    if not listing_map:
        return []
    tasks = list(db.scalars(
        select(CleaningTask)
        .where(CleaningTask.listing_id.in_(list(listing_map.keys())))
        .order_by(CleaningTask.id.desc())
    ))
    return [
        {
            "id": t.id,
            "listing_id": t.listing_id,
            "listing_title": listing_map[t.listing_id].title,
            "city": listing_map[t.listing_id].city,
            "booking_id": t.booking_id,
            "cleaner_name": t.cleaner_name,
            "cleaner_phone": t.cleaner_phone,
            "status": t.status,
            "created_at": t.created_at.isoformat(),
        }
        for t in tasks
    ]


@router.post("/manager/cleaning-tasks", status_code=201)
def create_cleaning_task(body: CleaningTaskIn, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    listings = _managed_listings(db, user)
    listing_map = {l.id: l for l in listings}
    if body.listing_id not in listing_map:
        raise HTTPException(404, "Listing not found")
    task = CleaningTask(**body.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    l = listing_map[task.listing_id]
    return {
        "id": task.id,
        "listing_id": task.listing_id,
        "listing_title": l.title,
        "city": l.city,
        "booking_id": task.booking_id,
        "cleaner_name": task.cleaner_name,
        "cleaner_phone": task.cleaner_phone,
        "status": task.status,
        "created_at": task.created_at.isoformat(),
    }


@router.patch("/manager/cleaning-tasks/{task_id}")
def update_cleaning_task(
    task_id: int,
    body: CleaningTaskUpdateIn,
    user: User = Depends(manager_user),
    db: Session = Depends(get_db),
):
    task = db.get(CleaningTask, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    listings = _managed_listings(db, user)
    if task.listing_id not in {l.id for l in listings}:
        raise HTTPException(403, "Not authorized")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(task, k, v)
    db.commit()
    return {"id": task.id, "status": task.status, "cleaner_name": task.cleaner_name, "cleaner_phone": task.cleaner_phone}


@router.get("/manager/owners")
def owner_report(user: User = Depends(manager_user), db: Session = Depends(get_db)):
    refresh_statuses(db)
    listings = _managed_listings(db, user)
    today = today_ist()
    month_start = today.replace(day=1)
    rows = []
    for l in listings:
        bookings = list(db.scalars(
            select(Booking).where(
                Booking.listing_id == l.id,
                Booking.status.in_(["confirmed", "completed"]),
                Booking.check_in >= month_start,
            )
        ))
        earning = sum(b.host_payout for b in bookings)
        commission = round(earning * 0.20)
        owner_payout = earning - commission
        payout_status = "Paid" if earning > 0 and all(b.status == "completed" for b in bookings) else ("Pending" if earning > 0 else "No Bookings")
        rows.append({
            "listing_id": l.id,
            "owner_id": l.host_id,
            "owner_name": l.host.name,
            "property": l.title,
            "city": l.city,
            "this_month_earning": earning,
            "commission_pct": 20,
            "commission": commission,
            "owner_payout": owner_payout,
            "payout_status": payout_status,
        })
    return {"owners": rows}


@router.post("/manager/owners/{listing_id}/payout")
def send_owner_payout(listing_id: int, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, listing_id)
    if not listing or (listing.manager_id != user.id and listing.host_id != user.id):
        raise HTTPException(404, "Listing not found")
    today = today_ist()
    month_start = today.replace(day=1)
    bookings = list(db.scalars(
        select(Booking).where(
            Booking.listing_id == listing.id,
            Booking.status.in_(["confirmed", "completed"]),
            Booking.check_in >= month_start,
        )
    ))
    earning = sum(b.host_payout for b in bookings)
    owner_payout = max(0, earning - round(earning * 0.20))
    send_payout_email(listing.host, owner_payout or 1700)
    return {"message": f"₹{owner_payout or 1700} sent to {listing.host.name}'s bank"}


@router.get("/manager/website")
def get_website(user: User = Depends(manager_user), db: Session = Depends(get_db)):
    settings = _get_or_create_settings(db, user)
    listings = _managed_listings(db, user)
    return {
        "slug": settings.slug,
        "brand_name": settings.brand_name,
        "url": f"manager.gharstay.in/{settings.slug}",
        "local_path": f"/direct/{settings.slug}",
        "listings_count": len(listings),
    }


@router.post("/manager/website")
def save_website(body: WebsiteIn, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    existing = db.scalar(select(ManagerSettings).where(ManagerSettings.slug == body.slug, ManagerSettings.manager_id != user.id))
    if existing:
        raise HTTPException(409, "This website slug is already taken")
    settings = _get_or_create_settings(db, user)
    settings.slug = body.slug
    settings.brand_name = body.brand_name
    db.commit()
    return {
        "slug": settings.slug,
        "brand_name": settings.brand_name,
        "url": f"manager.gharstay.in/{settings.slug}",
        "local_path": f"/direct/{settings.slug}",
    }


@router.get("/direct/{slug}")
def direct_booking_site(slug: str, db: Session = Depends(get_db)):
    settings = db.scalar(select(ManagerSettings).where(ManagerSettings.slug == slug))
    if not settings:
        raise HTTPException(404, "Direct booking website not found")
    listings = list(db.scalars(
        select(Listing).options(joinedload(Listing.host)).where(
            (Listing.manager_id == settings.manager_id) | (Listing.host_id == settings.manager_id),
            Listing.is_active == True,  # noqa: E712
        )
    ))
    return {
        "slug": settings.slug,
        "brand_name": settings.brand_name,
        "zero_commission": True,
        "listings": [listing_out(l, exact=False) for l in listings],
    }


@router.post("/manager/subscription")
def update_subscription(body: SubscriptionIn, user: User = Depends(manager_user), db: Session = Depends(get_db)):
    info = PLANS[body.plan]
    sub = ManagerSubscription(
        manager_id=user.id,
        plan=body.plan,
        price=info["price"],
        listings_limit=info["listings_limit"],
    )
    db.add(sub)
    db.commit()
    return {"plan": sub.plan, "price": sub.price, "listings_limit": sub.listings_limit}
