from datetime import datetime, timezone

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, MongoClient, ReturnDocument
from pymongo.database import Database

from .config import MONGODB_DB, MONGODB_URI

client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=10000, tz_aware=True)
db: Database = client[MONGODB_DB]


def get_db() -> Database:
    return db


def next_id(name: str) -> int:
    doc = db.counters.find_one_and_update(
        {"_id": name},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return int(doc["seq"])


def ensure_indexes():
    # Core & Auth
    db.users.create_index("id", unique=True)
    db.users.create_index("email", unique=True, sparse=True)
    db.users.create_index("phone", unique=True, sparse=True)
    db.users.create_index("role")
    db.users.create_index("status")

    db.sessions.create_index("id", unique=True)
    db.sessions.create_index("user_id")
    db.sessions.create_index("refresh_token_hash", unique=True)
    db.sessions.create_index("expires_at")

    db.host_profiles.create_index("id", unique=True)
    db.host_profiles.create_index("user_id", unique=True)
    db.host_profiles.create_index("approval_status")

    db.email_verification_tokens.create_index("id", unique=True)
    db.email_verification_tokens.create_index("token")
    db.email_verification_tokens.create_index("email")
    db.otp_logs.create_index("id", unique=True)
    db.otp_logs.create_index("phone")

    # Properties & Rooms
    db.listings.create_index("id", unique=True)
    db.listings.create_index("host_id")
    db.listings.create_index("manager_id")
    db.listings.create_index("city")
    db.listings.create_index("district")
    db.listings.create_index("state")
    db.listings.create_index("pincode")
    db.listings.create_index([("is_active", ASCENDING), ("is_approved", ASCENDING)])
    db.listings.create_index([("location", GEOSPHERE)])

    db.room_types.create_index("id", unique=True)
    db.room_types.create_index("property_id")

    db.property_images.create_index("id", unique=True)
    db.property_images.create_index("property_id")
    db.room_images.create_index("id", unique=True)
    db.room_images.create_index("room_type_id")

    # Places Directory
    db.places.create_index("id", unique=True)
    db.places.create_index("normalized_name")
    db.places.create_index("pincode")
    db.places.create_index("category")
    db.places.create_index("approval_status")
    db.places.create_index([("location", GEOSPHERE)])

    db.property_places.create_index([("property_id", ASCENDING), ("place_id", ASCENDING)], unique=True)
    db.property_places.create_index("place_id")

    # Bookings, Inventory & Payments
    db.bookings.create_index("id", unique=True)
    db.bookings.create_index([("listing_id", ASCENDING), ("status", ASCENDING)])
    db.bookings.create_index([("room_type_id", ASCENDING), ("status", ASCENDING)])
    db.bookings.create_index("guest_id")

    db.inventory_reservations.create_index("id", unique=True)
    db.inventory_reservations.create_index([("room_type_id", ASCENDING), ("check_in", ASCENDING), ("check_out", ASCENDING)])
    db.inventory_reservations.create_index("expires_at")

    db.inventory_blocks.create_index("id", unique=True)
    db.inventory_blocks.create_index([("room_type_id", ASCENDING), ("day", ASCENDING)])
    db.inventory_blocks.create_index([("property_id", ASCENDING), ("day", ASCENDING)])

    db.blocked_dates.create_index([("listing_id", ASCENDING), ("day", ASCENDING)], unique=True)

    db.payments.create_index("id", unique=True)
    db.payments.create_index("booking_id")
    db.payments.create_index("order_id")

    # Engagement & Support
    db.reviews.create_index("id", unique=True)
    db.reviews.create_index([("listing_id", ASCENDING), ("guest_id", ASCENDING)], unique=True)
    db.reviews.create_index("booking_id")

    db.messages.create_index("id", unique=True)
    db.messages.create_index("booking_id")

    db.wishlists.create_index([("user_id", ASCENDING), ("listing_id", ASCENDING)], unique=True)

    db.notifications.create_index("id", unique=True)
    db.notifications.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])

    db.support_tickets.create_index("id", unique=True)
    db.support_tickets.create_index("ticket_code", unique=True)
    db.support_tickets.create_index("user_id")
    db.support_tickets.create_index("status")

    db.support_messages.create_index("id", unique=True)
    db.support_messages.create_index("ticket_id")

    # Experiences, Manager & Admin
    db.experiences.create_index("id", unique=True)
    db.cleaning_tasks.create_index("id", unique=True)
    db.cleaning_tasks.create_index("listing_id")
    db.manager_subscriptions.create_index("id", unique=True)
    db.manager_subscriptions.create_index("manager_id")
    db.manager_settings.create_index("manager_id", unique=True)
    db.manager_settings.create_index("slug", unique=True, sparse=True)

    db.admin_logs.create_index("id", unique=True)
    db.admin_logs.create_index([("created_at", DESCENDING)])


def migrate_existing_data():
    """Idempotent backfill for new schema fields on existing documents."""
    now = datetime.now(timezone.utc)
    db.users.update_many(
        {"status": {"$exists": False}},
        {"$set": {
            "status": "active",
            "theme": "light",
            "mfa_enabled": False,
            "notification_prefs": {"email": True, "in_app": True},
        }},
    )
    db.listings.update_many(
        {"check_in_time": {"$exists": False}},
        {"$set": {
            "district": "",
            "check_in_time": "12:00",
            "check_out_time": "11:00",
            "cancellation_policy": "flexible",
            "google_maps_link": "",
        }},
    )
    # Ensure every existing listing has at least one room_type document
    for l in db.listings.find({}):
        if db.room_types.count_documents({"property_id": l["id"]}) == 0:
            db.room_types.insert_one({
                "id": next_id("room_types"),
                "property_id": l["id"],
                "name": "Standard Room",
                "description": f"Comfortable {l.get('property_type', 'homestay')} room at {l['title']}.",
                "total_inventory": max(1, int(l.get("bedrooms", 1))),
                "max_guests": int(l.get("max_guests", 2)),
                "adults": int(l.get("max_guests", 2)),
                "children": 1,
                "price_per_night": int(l["price_per_night"]),
                "bed_type": "Double",
                "room_size": "220 sq ft",
                "bathroom_type": "Private",
                "amenities": l.get("amenities", []),
                "images": l.get("images", [])[:3],
                "created_at": now,
            })
