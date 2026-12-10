import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator

STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
    "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
    "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    # Union territories
    "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
    "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
]
NORTHEAST = ["Arunachal Pradesh", "Assam", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Sikkim", "Tripura"]

PropertyType = Literal["homestay", "farmstay", "villa", "cottage", "treehouse", "houseboat"]
Category = Literal["hills", "beach", "temple", "desert", "backwaters", "snow", "village", "tea_garden"]
Food = Literal["veg", "non-veg", "both", "jain"]
PayMethod = Literal["upi", "card", "netbanking", "emi", "pay_at_property"]


class PhoneIn(BaseModel):
    phone: str

    @field_validator("phone")
    @classmethod
    def indian_mobile(cls, v: str) -> str:
        v = re.sub(r"[\s-]", "", v).removeprefix("+91")
        if not re.fullmatch(r"[6-9]\d{9}", v):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return v


class VerifyIn(PhoneIn):
    otp: str = Field(min_length=6, max_length=6)
    name: str = Field("", max_length=80)


class GoogleIn(BaseModel):
    credential: str = ""


def _valid_email(v: str) -> str:
    v = v.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
        raise ValueError("Enter a valid email address")
    return v


def _strong_password(v: str) -> str:
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters")
    if not re.search(r"[A-Z]", v):
        raise ValueError("Password must include an uppercase letter")
    if not re.search(r"[a-z]", v):
        raise ValueError("Password must include a lowercase letter")
    if not re.search(r"\d", v):
        raise ValueError("Password must include a number")
    if not re.search(r"[^A-Za-z0-9]", v):
        raise ValueError("Password must include a special character")
    return v


class SignupIn(PhoneIn):
    name: str = Field(min_length=2, max_length=80)
    email: str
    password: str = Field(min_length=8, max_length=100)
    role: Literal["guest", "host"] = "guest"
    accept_terms: bool = True
    # Host onboarding fields (required when role == 'host')
    host_type: Literal["individual", "business"] = "individual"
    business_name: str = Field("", max_length=120)
    address: str = Field("", max_length=250)
    city: str = Field("", max_length=60)
    district: str = Field("", max_length=60)
    state: str = Field("", max_length=60)
    pincode: str = Field("", max_length=6)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _valid_email(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _strong_password(v)


class EmailIn(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _valid_email(v)


class EmailOtpVerifyIn(EmailIn):
    otp: str = Field(min_length=6, max_length=6)


class ChangeEmailIn(BaseModel):
    old_email: str
    new_email: str

    @field_validator("old_email", "new_email")
    @classmethod
    def check_emails(cls, v: str) -> str:
        return _valid_email(v)


class EmailLoginIn(EmailIn):
    password: str = Field(min_length=1, max_length=100)
    remember_me: bool = True


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=10, max_length=300)


class ResetPasswordIn(BaseModel):
    token: str | None = Field(None, min_length=10, max_length=200)
    email: str | None = None
    otp: str | None = Field(None, min_length=6, max_length=6)
    new_password: str = Field(min_length=8, max_length=100)

    @field_validator("email")
    @classmethod
    def check_opt_email(cls, v: str | None) -> str | None:
        return _valid_email(v) if v else None

    @field_validator("new_password")
    @classmethod
    def check_new_pw(cls, v: str) -> str:
        return _strong_password(v)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=100)
    new_password: str = Field(min_length=8, max_length=100)

    @field_validator("new_password")
    @classmethod
    def check_pw(cls, v: str) -> str:
        return _strong_password(v)


class RequestEmailChangeIn(BaseModel):
    password: str = Field(min_length=1, max_length=100)
    new_email: str

    @field_validator("new_email")
    @classmethod
    def check_new_email(cls, v: str) -> str:
        return _valid_email(v)


class ConfirmEmailChangeIn(BaseModel):
    new_email: str
    otp: str = Field(min_length=6, max_length=6)

    @field_validator("new_email")
    @classmethod
    def check_confirm_email(cls, v: str) -> str:
        return _valid_email(v)


class ProfileIn(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    language: str | None = Field(None, max_length=5)
    state: str | None = Field(None, max_length=60)
    theme: Literal["light", "dark"] | None = None
    avatar_url: str | None = Field(None, max_length=300)
    email: str | None = None
    phone: str | None = None

    @field_validator("email")
    @classmethod
    def check_optional_email(cls, v: str | None) -> str | None:
        return _valid_email(v) if v else None

    @field_validator("phone")
    @classmethod
    def check_optional_phone(cls, v: str | None) -> str | None:
        if not v:
            return None
        v = re.sub(r"[\s-]", "", v).removeprefix("+91")
        if not re.fullmatch(r"[6-9]\d{9}", v):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return v


class HostApplyIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    state: str
    bank_last4: str = Field("", pattern=r"^(\d{4})?$")


class ListingIn(BaseModel):
    title: str = Field(min_length=5, max_length=120)
    description: str = Field(min_length=20, max_length=3000)
    city: str = Field(min_length=2, max_length=60)
    district: str = Field("", max_length=60)
    state: str
    pincode: str = Field(pattern=r"^[1-9]\d{5}$")
    address: str = Field(min_length=5, max_length=250)
    latitude: float = Field(ge=6, le=37.6)
    longitude: float = Field(ge=68, le=97.5)
    google_maps_link: str = Field("", max_length=300)
    price_per_night: int = Field(ge=500, le=100000)
    max_guests: int = Field(ge=1, le=30)
    bedrooms: int = Field(1, ge=0, le=20)
    beds: int = Field(1, ge=1, le=40)
    bathrooms: int = Field(1, ge=0, le=20)
    property_type: PropertyType
    category: Category
    amenities: list[str] = Field(default_factory=list, max_length=30)
    food_type: Food
    rules: dict[str, bool] = Field(default_factory=dict)
    images: list[str] = Field(min_length=1, max_length=10)
    languages: list[str] = Field(min_length=1, max_length=15)
    nearby: list[dict] = Field(default_factory=list, max_length=6)
    check_in_time: str = Field("12:00", max_length=10)
    check_out_time: str = Field("11:00", max_length=10)
    cancellation_policy: Literal["flexible", "moderate", "strict"] = "flexible"

    @field_validator("state")
    @classmethod
    def known_state(cls, v: str) -> str:
        if v not in STATES:
            raise ValueError("Unknown state")
        return v

    @field_validator("images")
    @classmethod
    def safe_images(cls, v: list[str]) -> list[str]:
        if any(not (u.startswith("/uploads/") or u.startswith("https://")) for u in v):
            raise ValueError("Images must be uploads or https URLs")
        return v


class ListingUpdateIn(BaseModel):
    title: str | None = Field(None, min_length=5, max_length=120)
    description: str | None = Field(None, min_length=20, max_length=3000)
    city: str | None = Field(None, min_length=2, max_length=60)
    district: str | None = Field(None, max_length=60)
    state: str | None = None
    pincode: str | None = Field(None, pattern=r"^[1-9]\d{5}$")
    address: str | None = Field(None, min_length=5, max_length=250)
    latitude: float | None = Field(None, ge=6, le=37.6)
    longitude: float | None = Field(None, ge=68, le=97.5)
    google_maps_link: str | None = Field(None, max_length=300)
    price_per_night: int | None = Field(None, ge=500, le=100000)
    max_guests: int | None = Field(None, ge=1, le=30)
    bedrooms: int | None = Field(None, ge=0, le=20)
    beds: int | None = Field(None, ge=1, le=40)
    bathrooms: int | None = Field(None, ge=0, le=20)
    property_type: PropertyType | None = None
    category: Category | None = None
    amenities: list[str] | None = Field(None, max_length=30)
    food_type: Food | None = None
    rules: dict[str, bool] | None = None
    images: list[str] | None = Field(None, min_length=1, max_length=10)
    languages: list[str] | None = Field(None, min_length=1, max_length=15)
    check_in_time: str | None = Field(None, max_length=10)
    check_out_time: str | None = Field(None, max_length=10)
    cancellation_policy: Literal["flexible", "moderate", "strict"] | None = None

    @field_validator("state")
    @classmethod
    def known_state_opt(cls, v: str | None) -> str | None:
        if v is not None and v not in STATES:
            raise ValueError("Unknown state")
        return v


class RoomTypeIn(BaseModel):
    property_id: int
    name: str = Field(min_length=2, max_length=80)
    description: str = Field("", max_length=1000)
    total_inventory: int = Field(1, ge=1, le=100)
    max_guests: int = Field(2, ge=1, le=20)
    adults: int = Field(2, ge=1, le=20)
    children: int = Field(0, ge=0, le=10)
    price_per_night: int = Field(ge=500, le=100000)
    bed_type: str = Field("Double", max_length=40)
    room_size: str = Field("220 sq ft", max_length=40)
    bathroom_type: str = Field("Private", max_length=40)
    amenities: list[str] = Field(default_factory=list, max_length=20)
    images: list[str] = Field(default_factory=list, max_length=10)


class RoomTypeUpdateIn(BaseModel):
    name: str | None = Field(None, min_length=2, max_length=80)
    description: str | None = Field(None, max_length=1000)
    total_inventory: int | None = Field(None, ge=1, le=100)
    max_guests: int | None = Field(None, ge=1, le=20)
    adults: int | None = Field(None, ge=1, le=20)
    children: int | None = Field(None, ge=0, le=10)
    price_per_night: int | None = Field(None, ge=500, le=100000)
    bed_type: str | None = Field(None, max_length=40)
    room_size: str | None = Field(None, max_length=40)
    bathroom_type: str | None = Field(None, max_length=40)
    amenities: list[str] | None = Field(None, max_length=20)
    images: list[str] | None = Field(None, max_length=10)


class BookingIn(BaseModel):
    listing_id: int
    room_type_id: int | None = None
    rooms: int = Field(1, ge=1, le=50)
    check_in: date
    check_out: date
    guests: int = Field(ge=1, le=30)
    payment_method: PayMethod


class PaymentIn(BaseModel):
    razorpay_payment_id: str = ""
    razorpay_signature: str = ""


class ReviewIn(BaseModel):
    listing_id: int
    booking_id: int | None = None
    rating: int = Field(ge=1, le=5)
    cleanliness: int = Field(5, ge=1, le=5)
    host_behaviour: int = Field(5, ge=1, le=5)
    location: int = Field(5, ge=1, le=5)
    room_quality: int = Field(5, ge=1, le=5)
    comment: str = Field(min_length=3, max_length=1000)
    photos: list[str] = Field(default_factory=list, max_length=4)

    @field_validator("photos")
    @classmethod
    def uploaded_only(cls, v: list[str]) -> list[str]:
        if any(not u.startswith("/uploads/") for u in v):
            raise ValueError("Review photos must be uploaded files")
        return v


class MessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class BlockIn(BaseModel):
    listing_id: int
    day: date
    blocked: bool


class BulkBlockIn(BaseModel):
    day: date
    blocked: bool
    listing_ids: list[int] | None = None


class BulkPriceIn(BaseModel):
    listing_ids: list[int] = Field(min_length=1)
    price: int = Field(ge=500, le=100000)
    reason: str = Field("", max_length=100)


class AutomationRulesIn(BaseModel):
    rule_booking_checkin_msg: bool = True
    rule_checkout_cleaning_task: bool = True
    rule_pre_checkin_otp: bool = True
    rule_checkout_review_request: bool = True
    auto_reply_after_10pm: bool = True


class CleaningTaskIn(BaseModel):
    listing_id: int
    booking_id: int | None = None
    cleaner_name: str = Field(min_length=1, max_length=80)
    cleaner_phone: str = Field(min_length=6, max_length=20)
    status: Literal["todo", "in_progress", "done"] = "todo"


class CleaningTaskUpdateIn(BaseModel):
    status: Literal["todo", "in_progress", "done"] | None = None
    cleaner_name: str | None = Field(None, max_length=80)
    cleaner_phone: str | None = Field(None, max_length=20)


class ReplyIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class SubscriptionIn(BaseModel):
    plan: Literal["free", "pro", "enterprise"]


class WebsiteIn(BaseModel):
    slug: str = Field(min_length=3, max_length=80, pattern=r"^[a-z0-9-]+$")
    brand_name: str = Field(min_length=2, max_length=120)


PlaceCategory = Literal["Cultural", "Tourist"]


class PlaceIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    category: PlaceCategory
    subcategory: str = Field(min_length=2, max_length=60)
    description: str = Field("", max_length=1500)
    address: str = Field("", max_length=250)
    pincode: str = Field("", max_length=6)
    city: str = Field(min_length=2, max_length=60)
    district: str = Field("", max_length=60)
    state: str
    latitude: float = Field(ge=6, le=37.6)
    longitude: float = Field(ge=68, le=97.5)
    google_maps_link: str = Field("", max_length=300)
    opening_time: str = Field("", max_length=20)
    closing_time: str = Field("", max_length=20)
    weekly_holidays: str = Field("", max_length=60)
    entry_fee: str = Field("", max_length=60)
    images: list[str] = Field(default_factory=list, max_length=6)

    @field_validator("state")
    @classmethod
    def check_place_state(cls, v: str) -> str:
        if v not in STATES:
            raise ValueError("Unknown state")
        return v


class PropertyPlacesIn(BaseModel):
    place_ids: list[int] = Field(default_factory=list, max_length=50)


TicketStatus = Literal["Open", "Under Review", "Awaiting User Response", "Resolved", "Closed", "Reopened"]


class TicketIn(BaseModel):
    category: str = Field(min_length=2, max_length=60)
    booking_id: int | None = None
    property_id: int | None = None
    subject: str = Field(min_length=3, max_length=150)
    description: str = Field(min_length=10, max_length=3000)
    attachments: list[str] = Field(default_factory=list, max_length=5)


class TicketMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class TicketStatusIn(BaseModel):
    status: TicketStatus
    admin_notes: str = Field("", max_length=1000)


class AdminActionIn(BaseModel):
    reason: str = Field("", max_length=500)


class MergePlacesIn(BaseModel):
    source_place_id: int
    target_place_id: int
    reason: str = Field("", max_length=500)


class RoomBlockIn(BaseModel):
    room_type_id: int
    day: date
    blocked_rooms: int = Field(1, ge=0, le=100)
    reason: Literal["blocked", "maintenance"] = "blocked"


class OfflineBookingIn(BaseModel):
    property_id: int
    room_type_id: int
    guest_name: str = Field(min_length=2, max_length=80)
    guest_phone: str = Field("", max_length=20)
    check_in: date
    check_out: date
    rooms: int = Field(1, ge=1, le=50)
    guests: int = Field(1, ge=1, le=30)
    total_price: int = Field(ge=0, le=1000000)


class SeasonalPriceIn(BaseModel):
    room_type_id: int
    start_date: date
    end_date: date
    price_per_night: int = Field(ge=500, le=100000)
    label: str = Field("", max_length=60)
