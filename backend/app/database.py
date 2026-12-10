from pymongo import ASCENDING, GEOSPHERE, MongoClient, ReturnDocument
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
    db.users.create_index("id", unique=True)
    db.users.create_index("email", unique=True, sparse=True)
    db.users.create_index("phone", unique=True, sparse=True)

    db.listings.create_index("id", unique=True)
    db.listings.create_index("host_id")
    db.listings.create_index("manager_id")
    db.listings.create_index("city")
    db.listings.create_index("state")
    db.listings.create_index([("location", GEOSPHERE)])

    db.bookings.create_index("id", unique=True)
    db.bookings.create_index([("listing_id", ASCENDING), ("status", ASCENDING)])
    db.bookings.create_index("guest_id")

    db.reviews.create_index("id", unique=True)
    db.reviews.create_index([("listing_id", ASCENDING), ("guest_id", ASCENDING)], unique=True)

    db.messages.create_index("id", unique=True)
    db.messages.create_index("booking_id")

    db.wishlists.create_index([("user_id", ASCENDING), ("listing_id", ASCENDING)], unique=True)

    db.blocked_dates.create_index([("listing_id", ASCENDING), ("day", ASCENDING)], unique=True)

    db.experiences.create_index("id", unique=True)
    db.cleaning_tasks.create_index("id", unique=True)
    db.cleaning_tasks.create_index("listing_id")
    db.manager_subscriptions.create_index("id", unique=True)
    db.manager_subscriptions.create_index("manager_id")
    db.manager_settings.create_index("manager_id", unique=True)
    db.manager_settings.create_index("slug", unique=True, sparse=True)
    db.email_verification_tokens.create_index("id", unique=True)
    db.email_verification_tokens.create_index("token")
    db.email_verification_tokens.create_index("email")
    db.otp_logs.create_index("id", unique=True)
    db.otp_logs.create_index("phone")
