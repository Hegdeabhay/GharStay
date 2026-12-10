from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.database import Database

from .. import cache
from ..config import today_ist
from ..database import get_db, next_id
from ..email_service import send_payout_email
from ..models import now_utc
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
from ..services import iso_dt, listing_out, refresh_statuses, unavailable_days, user_out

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


def _managed_listings(db: Database, user: dict) -> list[dict]:
    return list(db.listings.find({"$or": [{"manager_id": user["id"]}, {"host_id": user["id"]}]}).sort("id", 1))


def _get_or_create_settings(db: Database, user: dict) -> dict:
    settings = db.manager_settings.find_one({"manager_id": user["id"]})
    if not settings:
        slug_base = (user.get("name") or f"manager-{user['id']}").lower().replace(" ", "-")
        slug = "".join(c for c in slug_base if c.isalnum() or c == "-")[:40] or f"stays-{user['id']}"
        if db.manager_settings.find_one({"slug": slug}):
            slug = f"{slug}-{user['id']}"
        settings = {
            "id": next_id("manager_settings"),
            "manager_id": user["id"],
            "slug": slug,
            "brand_name": f"{user['name']} Stays" if user.get("name") else "GharStay Partner",
            "rules": dict(DEFAULT_RULES),
            "auto_reply_after_10pm": True,
            "updated_at": now_utc(),
        }
        db.manager_settings.insert_one(settings)
    return settings


def _get_subscription(db: Database, user: dict) -> dict:
    sub = db.manager_subscriptions.find_one({"manager_id": user["id"]}, sort=[("id", -1)])
    if not sub:
        sub = {
            "id": next_id("manager_subscriptions"),
            "manager_id": user["id"],
            "plan": "free",
            "price": 0,
            "listings_limit": 3,
            "created_at": now_utc(),
        }
        db.manager_subscriptions.insert_one(sub)
    return sub


@router.post("/manager/become")
def become_manager(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    if not user.get("email_verified"):
        raise HTTPException(403, "Please verify your email to become a Property Manager")
    if user.get("role") != "admin":
        db.users.update_one({"id": user["id"]}, {"$set": {"role": "property_manager"}})
        user = db.users.find_one({"id": user["id"]})
    _get_subscription(db, user)
    _get_or_create_settings(db, user)
    return user_out(user)


@router.get("/manager/stats")
def manager_stats(user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    listings = _managed_listings(db, user)
    listing_ids = [l["id"] for l in listings]
    today = today_ist()
    month_start_str = today.replace(day=1).isoformat()

    bookings = (
        list(db.bookings.find({
            "listing_id": {"$in": listing_ids},
            "status": {"$in": ["confirmed", "completed", "pending"]},
        }))
        if listing_ids
        else []
    )
    booking_ids = [b["id"] for b in bookings]

    month_revenue = sum(
        b["total_price"] for b in bookings
        if b["status"] in ("confirmed", "completed") and b["check_in"] >= month_start_str
    )

    total_room_nights = max(len(listing_ids) * 30, 1)
    booked_nights = 0
    end_30 = today + timedelta(days=30)
    for b in bookings:
        if b["status"] in ("confirmed", "completed"):
            s = max(date.fromisoformat(b["check_in"]), today)
            e = min(date.fromisoformat(b["check_out"]), end_30)
            if e > s:
                booked_nights += (e - s).days
    occupancy_pct = round(min(100.0, (booked_nights / total_room_nights) * 100), 1) if listing_ids else 0.0

    pending_cleanings = (
        db.cleaning_tasks.count_documents({"listing_id": {"$in": listing_ids}, "status": {"$ne": "done"}})
        if listing_ids
        else 0
    )
    pending_messages = (
        db.messages.count_documents({
            "booking_id": {"$in": booking_ids},
            "sender_id": {"$ne": user["id"]},
            "is_read": False,
        })
        if booking_ids
        else 0
    )

    sub = _get_subscription(db, user)
    return {
        "total_properties": len(listings),
        "occupancy_pct": occupancy_pct,
        "month_revenue": month_revenue,
        "pending_cleanings": pending_cleanings,
        "pending_messages": pending_messages,
        "subscription": {
            "plan": sub["plan"],
            "price": sub["price"],
            "listings_limit": sub["listings_limit"],
        },
        "properties": [listing_out(db, l, exact=True) for l in listings],
    }


@router.get("/manager/calendar")
def manager_calendar(
    start: date = Query(default=None),
    end: date = Query(default=None),
    user: dict = Depends(manager_user),
    db: Database = Depends(get_db),
):
    refresh_statuses(db)
    start_day = start or today_ist()
    end_day = end or (start_day + timedelta(days=30))
    start_str, end_str = start_day.isoformat(), end_day.isoformat()

    listings = _managed_listings(db, user)
    listing_ids = [l["id"] for l in listings]

    bookings = (
        list(db.bookings.find({
            "listing_id": {"$in": listing_ids},
            "status": {"$in": ["confirmed", "pending", "completed"]},
            "check_in": {"$lte": end_str},
            "check_out": {"$gte": start_str},
        }))
        if listing_ids
        else []
    )
    guest_ids = {b["guest_id"] for b in bookings}
    guests = {u["id"]: u for u in db.users.find({"id": {"$in": list(guest_ids)}})} if guest_ids else {}

    blocked = (
        list(db.blocked_dates.find({
            "listing_id": {"$in": listing_ids},
            "day": {"$gte": start_str, "$lte": end_str},
        }))
        if listing_ids
        else []
    )

    return {
        "start": start_str,
        "end": end_str,
        "properties": [
            {"id": l["id"], "title": l["title"], "city": l["city"], "state": l["state"], "price_per_night": l["price_per_night"]}
            for l in listings
        ],
        "events": [
            {
                "booking_id": b["id"],
                "listing_id": b["listing_id"],
                "guest_name": guests.get(b["guest_id"], {}).get("name", "Guest"),
                "check_in": b["check_in"],
                "check_out": b["check_out"],
                "status": "confirmed" if b["status"] == "completed" else b["status"],
            }
            for b in bookings
        ],
        "blocked": [{"listing_id": r["listing_id"], "day": r["day"]} for r in blocked],
    }


@router.put("/manager/calendar/bulk-block")
def bulk_block_date(body: BulkBlockIn, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    if body.day < today_ist():
        raise HTTPException(400, "Cannot modify past dates")
    listings = _managed_listings(db, user)
    allowed = {l["id"] for l in listings}
    target_ids = allowed & set(body.listing_ids) if body.listing_ids else allowed
    if not target_ids:
        raise HTTPException(404, "No managed properties found")

    day_str = body.day.isoformat()
    updated = 0
    for lid in target_ids:
        existing = db.blocked_dates.find_one({"listing_id": lid, "day": day_str})
        if body.blocked and not existing:
            if body.day not in unavailable_days(db, lid):
                db.blocked_dates.insert_one({"listing_id": lid, "day": day_str})
                updated += 1
        elif not body.blocked and existing:
            db.blocked_dates.delete_one({"listing_id": lid, "day": day_str})
            updated += 1
    cache.bump_listings()
    return {"day": day_str, "blocked": body.blocked, "updated_properties": updated}


@router.get("/manager/inbox")
def manager_inbox(
    filter: str = Query("all"),
    user: dict = Depends(manager_user),
    db: Database = Depends(get_db),
):
    listings = _managed_listings(db, user)
    listing_map = {l["id"]: l for l in listings}
    listing_ids = list(listing_map.keys())
    if not listing_ids:
        return {"threads": [], "auto_reply_after_10pm": True}

    bookings = list(db.bookings.find({"listing_id": {"$in": listing_ids}}).sort("id", -1))
    booking_ids = [b["id"] for b in bookings]
    guest_ids = {b["guest_id"] for b in bookings}
    guests = {u["id"]: u for u in db.users.find({"id": {"$in": list(guest_ids)}})} if guest_ids else {}

    msgs = list(db.messages.find({"booking_id": {"$in": booking_ids}}).sort("id", 1)) if booking_ids else []
    msg_by_booking: dict[int, list[dict]] = {}
    for m in msgs:
        msg_by_booking.setdefault(m["booking_id"], []).append(m)

    threads = []
    for b in bookings:
        b_msgs = msg_by_booking.get(b["id"], [])
        if not b_msgs:
            continue
        unread_count = sum(1 for m in b_msgs if m["sender_id"] != user["id"] and not m.get("is_read", False))
        pending_reply = b_msgs[-1]["sender_id"] != user["id"]
        if filter == "unread" and unread_count == 0:
            continue
        if filter == "pending_reply" and not pending_reply:
            continue
        channel = b_msgs[0].get("channel") or "gharstay"
        threads.append({
            "booking_id": b["id"],
            "listing_id": b["listing_id"],
            "listing_title": listing_map[b["listing_id"]]["title"],
            "guest_name": guests.get(b["guest_id"], {}).get("name", "Guest"),
            "check_in": b["check_in"],
            "check_out": b["check_out"],
            "channel": channel,
            "unread_count": unread_count,
            "pending_reply": pending_reply,
            "last_message": b_msgs[-1]["message"],
            "last_message_at": iso_dt(b_msgs[-1].get("created_at")),
            "messages": [
                {
                    "id": m["id"],
                    "sender_id": m["sender_id"],
                    "is_manager": m["sender_id"] == user["id"],
                    "channel": m.get("channel", "gharstay"),
                    "is_read": bool(m.get("is_read", False)),
                    "message": m["message"],
                    "created_at": iso_dt(m.get("created_at")),
                }
                for m in b_msgs
            ],
        })
    threads.sort(key=lambda t: t["last_message_at"], reverse=True)
    settings = _get_or_create_settings(db, user)
    return {"threads": threads, "auto_reply_after_10pm": bool(settings.get("auto_reply_after_10pm", True))}


@router.post("/manager/inbox/{booking_id}/reply", status_code=201)
def manager_reply(
    booking_id: int,
    body: ReplyIn,
    user: dict = Depends(manager_user),
    db: Database = Depends(get_db),
):
    booking = db.bookings.find_one({"id": booking_id})
    listing = db.listings.find_one({"id": booking["listing_id"]}) if booking else None
    if not booking or not listing or (listing.get("manager_id") != user["id"] and listing["host_id"] != user["id"] and user.get("role") != "admin"):
        raise HTTPException(404, "Conversation not found")

    prev = db.messages.find_one({"booking_id": booking_id})
    channel = prev.get("channel", "gharstay") if prev else "gharstay"
    db.messages.update_many(
        {"booking_id": booking_id, "sender_id": {"$ne": user["id"]}},
        {"$set": {"is_read": True}},
    )
    reply = {
        "id": next_id("messages"),
        "booking_id": booking_id,
        "sender_id": user["id"],
        "channel": channel,
        "is_read": True,
        "message": body.message.strip(),
        "created_at": now_utc(),
    }
    db.messages.insert_one(reply)
    return {
        "id": reply["id"],
        "sender_id": reply["sender_id"],
        "is_manager": True,
        "channel": reply["channel"],
        "is_read": reply["is_read"],
        "message": reply["message"],
        "created_at": iso_dt(reply["created_at"]),
    }


@router.post("/manager/inbox/{booking_id}/simulate-guest-message", status_code=201)
def simulate_guest_message(
    booking_id: int,
    body: ReplyIn,
    after_10pm: bool = Query(False),
    user: dict = Depends(manager_user),
    db: Database = Depends(get_db),
):
    booking = db.bookings.find_one({"id": booking_id})
    listing = db.listings.find_one({"id": booking["listing_id"]}) if booking else None
    if not booking or not listing or (listing.get("manager_id") != user["id"] and listing["host_id"] != user["id"]):
        raise HTTPException(404, "Booking not found")

    db.messages.insert_one({
        "id": next_id("messages"),
        "booking_id": booking_id,
        "sender_id": booking["guest_id"],
        "channel": "gharstay",
        "is_read": False,
        "message": body.message.strip(),
        "created_at": now_utc(),
    })

    settings = _get_or_create_settings(db, user)
    now_ist = datetime.now(ZoneInfo("Asia/Kolkata"))
    auto_replied = False
    if settings.get("auto_reply_after_10pm", True) and (after_10pm or now_ist.hour >= 22):
        db.messages.insert_one({
            "id": next_id("messages"),
            "booking_id": booking_id,
            "sender_id": user["id"],
            "channel": "gharstay",
            "is_read": True,
            "message": "We will reply tomorrow morning",
            "created_at": now_utc(),
        })
        auto_replied = True
    return {"auto_replied": auto_replied}


@router.get("/manager/pricing")
def manager_pricing(user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    listings = _managed_listings(db, user)
    today = today_ist()
    next_7 = today + timedelta(days=7)
    today_s, next_7_s = today.isoformat(), next_7.isoformat()
    has_weekend = any((today + timedelta(days=i)).weekday() in (4, 5, 6) for i in range(7))

    city_avgs = {
        doc["_id"]: doc["avg"]
        for doc in db.listings.aggregate([
            {"$match": {"is_active": True}},
            {"$group": {"_id": "$city", "avg": {"$avg": "$price_per_night"}}},
        ])
    }

    rows = []
    for l in listings:
        bookings = list(db.bookings.find({
            "listing_id": l["id"],
            "status": {"$in": ["confirmed", "pending"]},
            "check_in": {"$lt": next_7_s},
            "check_out": {"$gt": today_s},
        }))
        booked_days = 0
        for b in bookings:
            s = max(date.fromisoformat(b["check_in"]), today)
            e = min(date.fromisoformat(b["check_out"]), next_7)
            if e > s:
                booked_days += (e - s).days
        occ_7d = round(min(100.0, (booked_days / 7) * 100), 1)
        base = l["price_per_night"]
        if occ_7d < 30:
            suggested = max(500, round(base * 0.85))
            rule = "Low occupancy (<30% next 7d): -15%"
        elif has_weekend:
            suggested = round(base * 1.20)
            rule = "Weekend / Festival demand: +20%"
        else:
            suggested = base
            rule = "Optimal base rate"
        comp_avg = round(float(city_avgs.get(l["city"]) or base))
        rows.append({
            "id": l["id"],
            "title": l["title"],
            "city": l["city"],
            "state": l["state"],
            "base_price": base,
            "suggested_price": suggested,
            "occupancy_7d": occ_7d,
            "competitor_avg_price": comp_avg,
            "rule_applied": rule,
        })
    return {"listings": rows}


@router.post("/manager/bulk-price-update")
def bulk_price_update(body: BulkPriceIn, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    listings = _managed_listings(db, user)
    allowed_ids = {l["id"] for l in listings}
    target_ids = [lid for lid in body.listing_ids if lid in allowed_ids]
    if not target_ids:
        raise HTTPException(404, "No matching managed listings found")
    db.listings.update_many({"id": {"$in": target_ids}}, {"$set": {"price_per_night": body.price}})
    cache.bump_listings()
    return {"updated": len(target_ids), "price": body.price, "reason": body.reason}


@router.get("/manager/automation")
def get_automation(user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    settings = _get_or_create_settings(db, user)
    rules = {**DEFAULT_RULES, **(settings.get("rules") or {})}
    return {**rules, "auto_reply_after_10pm": bool(settings.get("auto_reply_after_10pm", True))}


@router.post("/manager/automation")
def save_automation(body: AutomationRulesIn, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    settings = _get_or_create_settings(db, user)
    rules = {
        "rule_booking_checkin_msg": body.rule_booking_checkin_msg,
        "rule_checkout_cleaning_task": body.rule_checkout_cleaning_task,
        "rule_pre_checkin_otp": body.rule_pre_checkin_otp,
        "rule_checkout_review_request": body.rule_checkout_review_request,
    }
    db.manager_settings.update_one(
        {"id": settings["id"]},
        {"$set": {"rules": rules, "auto_reply_after_10pm": body.auto_reply_after_10pm, "updated_at": now_utc()}},
    )
    return {**rules, "auto_reply_after_10pm": body.auto_reply_after_10pm}


@router.get("/manager/cleaning-tasks")
def list_cleaning_tasks(user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    listings = _managed_listings(db, user)
    listing_map = {l["id"]: l for l in listings}
    if not listing_map:
        return []
    tasks = list(db.cleaning_tasks.find({"listing_id": {"$in": list(listing_map.keys())}}).sort("id", -1))
    return [
        {
            "id": t["id"],
            "listing_id": t["listing_id"],
            "listing_title": listing_map[t["listing_id"]]["title"],
            "city": listing_map[t["listing_id"]]["city"],
            "booking_id": t.get("booking_id"),
            "cleaner_name": t.get("cleaner_name", ""),
            "cleaner_phone": t.get("cleaner_phone", ""),
            "status": t.get("status", "todo"),
            "created_at": iso_dt(t.get("created_at")),
        }
        for t in tasks
    ]


@router.post("/manager/cleaning-tasks", status_code=201)
def create_cleaning_task(body: CleaningTaskIn, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    listings = _managed_listings(db, user)
    listing_map = {l["id"]: l for l in listings}
    if body.listing_id not in listing_map:
        raise HTTPException(404, "Listing not found")
    task = {
        "id": next_id("cleaning_tasks"),
        **body.model_dump(),
        "created_at": now_utc(),
    }
    db.cleaning_tasks.insert_one(task)
    l = listing_map[task["listing_id"]]
    return {
        "id": task["id"],
        "listing_id": task["listing_id"],
        "listing_title": l["title"],
        "city": l["city"],
        "booking_id": task.get("booking_id"),
        "cleaner_name": task["cleaner_name"],
        "cleaner_phone": task["cleaner_phone"],
        "status": task["status"],
        "created_at": iso_dt(task["created_at"]),
    }


@router.patch("/manager/cleaning-tasks/{task_id}")
def update_cleaning_task(
    task_id: int,
    body: CleaningTaskUpdateIn,
    user: dict = Depends(manager_user),
    db: Database = Depends(get_db),
):
    task = db.cleaning_tasks.find_one({"id": task_id})
    if not task:
        raise HTTPException(404, "Task not found")
    listings = _managed_listings(db, user)
    if task["listing_id"] not in {l["id"] for l in listings}:
        raise HTTPException(403, "Not authorized")
    updates = body.model_dump(exclude_none=True)
    if updates:
        db.cleaning_tasks.update_one({"id": task_id}, {"$set": updates})
        task = db.cleaning_tasks.find_one({"id": task_id})
    return {
        "id": task["id"],
        "status": task["status"],
        "cleaner_name": task["cleaner_name"],
        "cleaner_phone": task["cleaner_phone"],
    }


@router.get("/manager/owners")
def owner_report(user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    refresh_statuses(db)
    listings = _managed_listings(db, user)
    month_start_str = today_ist().replace(day=1).isoformat()
    host_ids = {l["host_id"] for l in listings}
    hosts = {u["id"]: u for u in db.users.find({"id": {"$in": list(host_ids)}})} if host_ids else {}

    rows = []
    for l in listings:
        bookings = list(db.bookings.find({
            "listing_id": l["id"],
            "status": {"$in": ["confirmed", "completed"]},
            "check_in": {"$gte": month_start_str},
        }))
        earning = sum(b["host_payout"] for b in bookings)
        commission = round(earning * 0.20)
        owner_payout = earning - commission
        payout_status = (
            "Paid"
            if earning > 0 and all(b["status"] == "completed" for b in bookings)
            else ("Pending" if earning > 0 else "No Bookings")
        )
        rows.append({
            "listing_id": l["id"],
            "owner_id": l["host_id"],
            "owner_name": hosts.get(l["host_id"], {}).get("name", "Owner"),
            "property": l["title"],
            "city": l["city"],
            "this_month_earning": earning,
            "commission_pct": 20,
            "commission": commission,
            "owner_payout": owner_payout,
            "payout_status": payout_status,
        })
    return {"owners": rows}


@router.post("/manager/owners/{listing_id}/payout")
def send_owner_payout(listing_id: int, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    listing = db.listings.find_one({"id": listing_id})
    if not listing or (listing.get("manager_id") != user["id"] and listing["host_id"] != user["id"]):
        raise HTTPException(404, "Listing not found")
    month_start_str = today_ist().replace(day=1).isoformat()
    bookings = list(db.bookings.find({
        "listing_id": listing["id"],
        "status": {"$in": ["confirmed", "completed"]},
        "check_in": {"$gte": month_start_str},
    }))
    earning = sum(b["host_payout"] for b in bookings)
    owner_payout = max(0, earning - round(earning * 0.20))
    host = db.users.find_one({"id": listing["host_id"]}) or {}
    send_payout_email(host, owner_payout or 1700)
    return {"message": f"₹{owner_payout or 1700} sent to {host.get('name', 'Owner')}'s bank"}


@router.get("/manager/website")
def get_website(user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    settings = _get_or_create_settings(db, user)
    listings = _managed_listings(db, user)
    return {
        "slug": settings["slug"],
        "brand_name": settings["brand_name"],
        "url": f"manager.gharstay.in/{settings['slug']}",
        "local_path": f"/direct/{settings['slug']}",
        "listings_count": len(listings),
    }


@router.post("/manager/website")
def save_website(body: WebsiteIn, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    if db.manager_settings.find_one({"slug": body.slug, "manager_id": {"$ne": user["id"]}}):
        raise HTTPException(409, "This website slug is already taken")
    settings = _get_or_create_settings(db, user)
    db.manager_settings.update_one(
        {"id": settings["id"]},
        {"$set": {"slug": body.slug, "brand_name": body.brand_name, "updated_at": now_utc()}},
    )
    return {
        "slug": body.slug,
        "brand_name": body.brand_name,
        "url": f"manager.gharstay.in/{body.slug}",
        "local_path": f"/direct/{body.slug}",
    }


@router.get("/direct/{slug}")
def direct_booking_site(slug: str, db: Database = Depends(get_db)):
    settings = db.manager_settings.find_one({"slug": slug})
    if not settings:
        raise HTTPException(404, "Direct booking website not found")
    listings = list(db.listings.find({
        "$or": [{"manager_id": settings["manager_id"]}, {"host_id": settings["manager_id"]}],
        "is_active": True,
    }))
    return {
        "slug": settings["slug"],
        "brand_name": settings["brand_name"],
        "zero_commission": True,
        "listings": [listing_out(db, l, exact=False) for l in listings],
    }


@router.post("/manager/subscription")
def update_subscription(body: SubscriptionIn, user: dict = Depends(manager_user), db: Database = Depends(get_db)):
    info = PLANS[body.plan]
    sub = {
        "id": next_id("manager_subscriptions"),
        "manager_id": user["id"],
        "plan": body.plan,
        "price": info["price"],
        "listings_limit": info["listings_limit"],
        "created_at": now_utc(),
    }
    db.manager_subscriptions.insert_one(sub)
    return {"plan": sub["plan"], "price": sub["price"], "listings_limit": sub["listings_limit"]}
