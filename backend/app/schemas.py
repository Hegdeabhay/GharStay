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


class SignupIn(PhoneIn):
    name: str = Field(min_length=2, max_length=80)
    email: str
    password: str = Field(min_length=6, max_length=100)
    role: Literal["guest", "host", "property_manager"] = "guest"

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _valid_email(v)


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


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=6, max_length=100)


class ProfileIn(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    language: str | None = Field(None, max_length=5)
    state: str | None = Field(None, max_length=60)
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
    state: str
    pincode: str = Field(pattern=r"^[1-9]\d{5}$")
    address: str = Field(min_length=5, max_length=250)
    latitude: float = Field(ge=6, le=37.6)
    longitude: float = Field(ge=68, le=97.5)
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


class BookingIn(BaseModel):
    listing_id: int
    check_in: date
    check_out: date
    guests: int = Field(ge=1, le=30)
    payment_method: PayMethod


class PaymentIn(BaseModel):
    razorpay_payment_id: str = ""
    razorpay_signature: str = ""


class ReviewIn(BaseModel):
    listing_id: int
    rating: int = Field(ge=1, le=5)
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
