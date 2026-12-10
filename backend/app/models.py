from datetime import date, datetime

from sqlalchemy import CheckConstraint, Computed, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import UserDefinedType

from .database import Base


class Geography(UserDefinedType):
    cache_ok = True

    def get_col_spec(self, **kw):
        return "geography(Point,4326)"


def pk():
    return mapped_column(primary_key=True)


def fk(target: str, **kw):
    return mapped_column(ForeignKey(target, ondelete="CASCADE"), index=True, **kw)


def now():
    return mapped_column(server_default=func.now())


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = pk()
    name: Mapped[str] = mapped_column(String(80), default="")
    phone: Mapped[str | None] = mapped_column(String(15), unique=True)
    email: Mapped[str | None] = mapped_column(String(120), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(24), default="guest")
    avatar_url: Mapped[str] = mapped_column(String(300), default="")
    is_verified: Mapped[bool] = mapped_column(default=False)
    email_verified: Mapped[bool] = mapped_column(default=False)
    phone_verified: Mapped[bool] = mapped_column(default=False)
    verification_method: Mapped[str | None] = mapped_column(String(30))
    aadhaar_verified: Mapped[bool] = mapped_column(default=False)
    kyc_requested: Mapped[bool] = mapped_column(default=False)
    bank_account: Mapped[str] = mapped_column(String(40), default="")  # masked, last 4 digits only
    language: Mapped[str] = mapped_column(String(5), default="en")
    state: Mapped[str] = mapped_column(String(60), default="")
    created_at: Mapped[datetime] = now()


class Listing(Base):
    __tablename__ = "listings"
    id: Mapped[int] = pk()
    host_id: Mapped[int] = fk("users.id")
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text)
    city: Mapped[str] = mapped_column(String(60), index=True)
    state: Mapped[str] = mapped_column(String(60), index=True)
    pincode: Mapped[str] = mapped_column(String(6))
    address: Mapped[str] = mapped_column(String(250))
    latitude: Mapped[float]
    longitude: Mapped[float]
    location = mapped_column(
        Geography(), Computed("ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography", persisted=True)
    )
    price_per_night: Mapped[int] = mapped_column(index=True)
    max_guests: Mapped[int]
    bedrooms: Mapped[int] = mapped_column(default=1)
    beds: Mapped[int] = mapped_column(default=1)
    bathrooms: Mapped[int] = mapped_column(default=1)
    property_type: Mapped[str] = mapped_column(String(20))
    category: Mapped[str] = mapped_column(String(20), index=True)
    amenities: Mapped[list] = mapped_column(JSONB, default=list)
    food_type: Mapped[str] = mapped_column(String(10))
    rules: Mapped[dict] = mapped_column(JSONB, default=dict)
    images: Mapped[list] = mapped_column(JSONB, default=list)
    languages: Mapped[list] = mapped_column(JSONB, default=list)
    nearby: Mapped[list] = mapped_column(JSONB, default=list)
    is_active: Mapped[bool] = mapped_column(default=True)
    is_approved: Mapped[bool] = mapped_column(default=False)
    rating: Mapped[float] = mapped_column(default=0)
    total_reviews: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = now()
    host: Mapped[User] = relationship(foreign_keys=[host_id])
    manager: Mapped[User | None] = relationship(foreign_keys=[manager_id])

    __table_args__ = (Index("ix_listings_location", "location", postgresql_using="gist"),)


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[int] = pk()
    listing_id: Mapped[int] = fk("listings.id")
    guest_id: Mapped[int] = fk("users.id")
    check_in: Mapped[date]
    check_out: Mapped[date]
    guests: Mapped[int]
    total_price: Mapped[int]
    platform_fee: Mapped[int]
    host_payout: Mapped[int]
    status: Mapped[str] = mapped_column(String(12), default="pending")
    payment_method: Mapped[str] = mapped_column(String(20))
    payment_id: Mapped[str | None] = mapped_column(String(80))
    order_id: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = now()
    listing: Mapped[Listing] = relationship()
    guest: Mapped[User] = relationship()

    __table_args__ = (CheckConstraint("check_out > check_in", name="ck_booking_dates"),)


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[int] = pk()
    listing_id: Mapped[int] = fk("listings.id")
    guest_id: Mapped[int] = fk("users.id")
    rating: Mapped[int]
    comment: Mapped[str] = mapped_column(Text)
    photos: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = now()
    guest: Mapped[User] = relationship()

    __table_args__ = (
        UniqueConstraint("listing_id", "guest_id"),
        CheckConstraint("rating BETWEEN 1 AND 5", name="ck_rating"),
    )


class Message(Base):
    __tablename__ = "messages"
    id: Mapped[int] = pk()
    booking_id: Mapped[int] = fk("bookings.id")
    sender_id: Mapped[int] = fk("users.id")
    message: Mapped[str] = mapped_column(Text)
    channel: Mapped[str] = mapped_column(String(20), default="gharstay")
    is_read: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = now()


class Wishlist(Base):
    __tablename__ = "wishlists"
    id: Mapped[int] = pk()
    user_id: Mapped[int] = fk("users.id")
    listing_id: Mapped[int] = fk("listings.id")
    __table_args__ = (UniqueConstraint("user_id", "listing_id"),)


class Experience(Base):
    __tablename__ = "experiences"
    id: Mapped[int] = pk()
    title: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(60))
    state: Mapped[str] = mapped_column(String(60), index=True)
    price: Mapped[int]
    host_id: Mapped[int] = fk("users.id")
    duration: Mapped[str] = mapped_column(String(30))
    category: Mapped[str] = mapped_column(String(10))
    description: Mapped[str] = mapped_column(Text, default="")
    image: Mapped[str] = mapped_column(String(300), default="")
    host: Mapped[User] = relationship()


class BlockedDate(Base):
    __tablename__ = "blocked_dates"
    id: Mapped[int] = pk()
    listing_id: Mapped[int] = fk("listings.id")
    day: Mapped[date]
    __table_args__ = (UniqueConstraint("listing_id", "day"),)


class CleaningTask(Base):
    __tablename__ = "cleaning_tasks"
    id: Mapped[int] = pk()
    listing_id: Mapped[int] = fk("listings.id")
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id", ondelete="SET NULL"), index=True, nullable=True)
    cleaner_name: Mapped[str] = mapped_column(String(80), default="")
    cleaner_phone: Mapped[str] = mapped_column(String(20), default="")
    status: Mapped[str] = mapped_column(String(20), default="todo")  # todo | in_progress | done
    created_at: Mapped[datetime] = now()
    listing: Mapped[Listing] = relationship()


class ManagerSubscription(Base):
    __tablename__ = "manager_subscriptions"
    id: Mapped[int] = pk()
    manager_id: Mapped[int] = fk("users.id")
    plan: Mapped[str] = mapped_column(String(20), default="free")  # free | pro | enterprise
    price: Mapped[int] = mapped_column(default=0)
    listings_limit: Mapped[int] = mapped_column(default=3)
    created_at: Mapped[datetime] = now()


class ManagerSettings(Base):
    __tablename__ = "manager_settings"
    id: Mapped[int] = pk()
    manager_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    slug: Mapped[str | None] = mapped_column(String(80), unique=True, index=True, nullable=True)
    brand_name: Mapped[str] = mapped_column(String(120), default="")
    rules: Mapped[dict] = mapped_column(JSONB, default=dict)
    auto_reply_after_10pm: Mapped[bool] = mapped_column(default=True)
    updated_at: Mapped[datetime] = now()


class EmailVerificationToken(Base):
    __tablename__ = "email_verification_tokens"
    id: Mapped[int] = pk()
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True)
    email: Mapped[str] = mapped_column(String(120), index=True)
    token: Mapped[str] = mapped_column(String(120), index=True)
    otp_code_hash: Mapped[str] = mapped_column(String(200), default="")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    is_used: Mapped[bool] = mapped_column(default=False)
    purpose: Mapped[str] = mapped_column(String(20), default="signup")  # signup | login | reset_password
    created_at: Mapped[datetime] = now()


class OtpLog(Base):
    __tablename__ = "otp_logs"
    id: Mapped[int] = pk()
    phone: Mapped[str] = mapped_column(String(15), index=True)
    otp_hash: Mapped[str] = mapped_column(String(200))
    purpose: Mapped[str] = mapped_column(String(20), default="login")
    created_at: Mapped[datetime] = now()
    is_verified: Mapped[bool] = mapped_column(default=False)
