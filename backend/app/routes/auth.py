import secrets
from datetime import datetime, timedelta, timezone

import httpx
import redis
from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from .. import cache
from ..config import DEMO_MODE, GOOGLE_CLIENT_ID
from ..database import get_db, next_id
from ..email_service import send_password_reset_email, send_verification_otp, send_welcome_email
from ..models import now_utc
from ..schemas import (
    ChangeEmailIn,
    EmailIn,
    EmailLoginIn,
    EmailOtpVerifyIn,
    GoogleIn,
    PhoneIn,
    ProfileIn,
    ResetPasswordIn,
    SignupIn,
    VerifyIn,
)
from ..security import create_token, current_user, hash_secret, verify_secret
from ..services import user_out

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _issue_email_otp(db: Database, email: str, user: dict | None, purpose: str = "signup", enforce_cooldown: bool = True):
    try:
        cooldown_key = f"email_otp:cooldown:{email}"
        if enforce_cooldown and cache.client.get(cooldown_key):
            raise HTTPException(429, "Please wait 60 seconds before requesting another code")
        hourly_key = f"email_otp:hourly:{email}"
        hourly_count = cache.client.incr(hourly_key)
        if hourly_count == 1:
            cache.client.expire(hourly_key, 3600)
        if hourly_count > 5:
            raise HTTPException(429, "Maximum 5 verification emails per hour reached. Try again later")
    except HTTPException:
        raise
    except redis.RedisError:
        pass

    otp = f"{secrets.randbelow(1_000_000):06d}"
    otp_hash = hash_secret(otp)
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)

    db.email_verification_tokens.insert_one({
        "id": next_id("email_verification_tokens"),
        "user_id": user["id"] if user else None,
        "email": email,
        "token": token,
        "otp_code_hash": otp_hash,
        "expires_at": expires_at,
        "is_used": False,
        "purpose": purpose,
        "created_at": now_utc(),
    })

    try:
        cache.client.setex(f"email_otp:hash:{email}", 600, otp_hash)
        cache.client.delete(f"email_otp:tries:{email}")
        cache.client.setex(f"email_otp:cooldown:{email}", 60, "1")
    except redis.RedisError:
        pass

    if DEMO_MODE:
        print(f"[Dev Console] Email OTP for {email} ({purpose}): {otp}", flush=True)
    send_verification_otp(email, otp, user.get("name", "") if user else "")


@router.post("/signup", status_code=201)
def signup(body: SignupIn, db: Database = Depends(get_db)):
    if db.users.find_one({"email": body.email}):
        raise HTTPException(409, "An account with this email already exists")
    if db.users.find_one({"phone": body.phone}):
        raise HTTPException(409, "An account with this phone number already exists")

    user = {
        "id": next_id("users"),
        "name": body.name.strip(),
        "email": body.email,
        "phone": body.phone,
        "password_hash": hash_secret(body.password),
        "role": body.role,
        "avatar_url": "",
        "is_verified": False,
        "email_verified": False,
        "phone_verified": False,
        "verification_method": None,
        "aadhaar_verified": False,
        "kyc_requested": False,
        "bank_account": "",
        "language": "en",
        "state": "",
        "created_at": now_utc(),
    }
    db.users.insert_one(user)

    _issue_email_otp(db, user["email"], user, purpose="signup", enforce_cooldown=False)
    return {
        "message": f"Check your email, code sent to {user['email']}",
        "email": user["email"],
        "requires_verification": True,
    }


@router.post("/verify-email")
def verify_email(body: EmailOtpVerifyIn, db: Database = Depends(get_db)):
    email = body.email
    tries = 0
    expected_hash = None
    try:
        tries = cache.client.incr(f"email_otp:tries:{email}")
        cache.client.expire(f"email_otp:tries:{email}", 600)
        expected_hash = cache.client.get(f"email_otp:hash:{email}")
    except redis.RedisError:
        pass

    if tries > 3:
        raise HTTPException(429, "Too many failed attempts. Please request a new code")

    token_row = db.email_verification_tokens.find_one(
        {"email": email, "is_used": False, "purpose": {"$in": ["signup", "login"]}},
        sort=[("id", -1)],
    )

    hash_to_check = expected_hash or (token_row["otp_code_hash"] if token_row else None)
    if not hash_to_check:
        raise HTTPException(400, "Invalid or expired verification code")
    if token_row and token_row["expires_at"] < datetime.now(timezone.utc) and not expected_hash:
        raise HTTPException(400, "Verification code has expired")
    if not verify_secret(body.otp, hash_to_check):
        raise HTTPException(400, "Invalid verification code")

    if token_row:
        db.email_verification_tokens.update_one({"id": token_row["id"]}, {"$set": {"is_used": True}})
    try:
        cache.client.delete(f"email_otp:hash:{email}", f"email_otp:tries:{email}")
    except redis.RedisError:
        pass

    user = db.users.find_one({"email": email})
    if not user:
        raise HTTPException(404, "User not found")

    first_verify = not user.get("email_verified")
    db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "email_verified": True,
            "is_verified": True,
            "verification_method": user.get("verification_method") or "email",
        }},
    )
    user = db.users.find_one({"id": user["id"]})

    if first_verify:
        send_welcome_email(user["email"], user.get("name", ""))

    return {"access_token": create_token(user), "user": user_out(user)}


@router.post("/resend-email-otp")
def resend_email_otp(body: EmailIn, db: Database = Depends(get_db)):
    user = db.users.find_one({"email": body.email})
    if not user:
        raise HTTPException(404, "No account found with this email")
    if user.get("email_verified"):
        return {"message": "Email is already verified"}
    _issue_email_otp(db, user["email"], user, purpose="signup", enforce_cooldown=True)
    return {"message": f"Verification code resent to {user['email']}"}


@router.post("/change-email")
def change_email(body: ChangeEmailIn, db: Database = Depends(get_db)):
    user = db.users.find_one({"email": body.old_email})
    if not user:
        raise HTTPException(404, "Account not found")
    if user.get("email_verified"):
        raise HTTPException(400, "Verified email cannot be changed here")
    if db.users.find_one({"email": body.new_email}):
        raise HTTPException(409, "That email is already in use")
    db.users.update_one({"id": user["id"]}, {"$set": {"email": body.new_email, "email_verified": False}})
    user["email"] = body.new_email
    _issue_email_otp(db, body.new_email, user, purpose="signup", enforce_cooldown=False)
    return {"message": f"Code sent to {body.new_email}", "email": body.new_email}


@router.post("/login-email")
def login_email(body: EmailLoginIn, db: Database = Depends(get_db)):
    user = db.users.find_one({"email": body.email})
    if not user or not verify_secret(body.password, user.get("password_hash")):
        raise HTTPException(401, "Invalid email or password")
    if not user.get("email_verified"):
        try:
            _issue_email_otp(db, user["email"], user, purpose="login", enforce_cooldown=True)
        except HTTPException as exc:
            if exc.status_code != 429:
                raise
        return {
            "requires_verification": True,
            "email": user["email"],
            "message": f"Check your email, code sent to {user['email']}",
        }
    return {"access_token": create_token(user), "user": user_out(user)}


def _send_phone_otp_impl(body: PhoneIn, db: Database):
    try:
        cooldown_key = f"phone_otp:cooldown:{body.phone}"
        if cache.client.get(cooldown_key):
            raise HTTPException(429, "Please wait 60 seconds before requesting another OTP")
        key = f"otp:rate:{body.phone}"
        count = cache.client.incr(key)
        if count == 1:
            cache.client.expire(key, 3600)
        if count > (50 if DEMO_MODE else 5):
            raise HTTPException(429, "Too many OTP requests. Try again later")
    except HTTPException:
        raise
    except redis.RedisError:
        pass

    otp = f"{secrets.randbelow(1_000_000):06d}"
    otp_hash = hash_secret(otp)
    db.otp_logs.insert_one({
        "id": next_id("otp_logs"),
        "phone": body.phone,
        "otp_hash": otp_hash,
        "purpose": "login",
        "created_at": now_utc(),
        "is_verified": False,
    })

    try:
        cache.client.setex(f"otp:{body.phone}", 600, otp_hash)
        cache.client.delete(f"otp:tries:{body.phone}")
        cache.client.setex(f"phone_otp:cooldown:{body.phone}", 60, "1")
    except redis.RedisError:
        pass

    if DEMO_MODE:
        print(f"[SMS Demo] Phone OTP for +91{body.phone}: {otp}", flush=True)
    return {"message": "OTP sent to your mobile number"}


def _verify_phone_otp_impl(body: VerifyIn, db: Database):
    tries = 0
    expected_hash = None
    try:
        expected_hash = cache.client.get(f"otp:{body.phone}")
        tries = cache.client.incr(f"otp:tries:{body.phone}")
        cache.client.expire(f"otp:tries:{body.phone}", 600)
    except redis.RedisError:
        pass

    otp_log = db.otp_logs.find_one({"phone": body.phone, "is_verified": False}, sort=[("id", -1)])
    hash_to_check = expected_hash or (otp_log["otp_hash"] if otp_log else None)
    if not hash_to_check or tries > 5 or not verify_secret(body.otp, hash_to_check):
        raise HTTPException(400, "Invalid or expired OTP")
    if otp_log:
        db.otp_logs.update_one({"id": otp_log["id"]}, {"$set": {"is_verified": True}})
    try:
        cache.client.delete(f"otp:{body.phone}", f"otp:tries:{body.phone}")
    except redis.RedisError:
        pass

    user = db.users.find_one({"phone": body.phone})
    if not user:
        user = {
            "id": next_id("users"),
            "phone": body.phone,
            "name": body.name.strip() or f"Guest {body.phone[-4:]}",
            "role": "guest",
            "avatar_url": "",
            "phone_verified": True,
            "email_verified": False,
            "is_verified": True,
            "verification_method": "phone",
            "aadhaar_verified": False,
            "kyc_requested": False,
            "bank_account": "",
            "language": "en",
            "state": "",
            "created_at": now_utc(),
        }
        db.users.insert_one(user)
    else:
        db.users.update_one(
            {"id": user["id"]},
            {"$set": {
                "phone_verified": True,
                "is_verified": True,
                "verification_method": user.get("verification_method") or "phone",
            }},
        )
        user = db.users.find_one({"id": user["id"]})
    return {"access_token": create_token(user), "user": user_out(user)}


@router.post("/send-phone-otp")
def send_phone_otp(body: PhoneIn, db: Database = Depends(get_db)):
    return _send_phone_otp_impl(body, db)


@router.post("/send-otp")
def send_otp(body: PhoneIn, db: Database = Depends(get_db)):
    return _send_phone_otp_impl(body, db)


@router.post("/verify-phone-otp")
def verify_phone_otp(body: VerifyIn, db: Database = Depends(get_db)):
    return _verify_phone_otp_impl(body, db)


@router.post("/verify-otp")
def verify_otp(body: VerifyIn, db: Database = Depends(get_db)):
    return _verify_phone_otp_impl(body, db)


def _google_login_impl(body: GoogleIn, db: Database):
    token = body.credential
    if GOOGLE_CLIENT_ID and token:
        res = httpx.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": token}, timeout=10)
        info = res.json() if res.status_code == 200 else {}
        if info.get("aud") != GOOGLE_CLIENT_ID or str(info.get("email_verified")).lower() != "true":
            raise HTTPException(401, "Google sign-in failed")
        email, name, avatar = info["email"].lower(), info.get("name", "Guest"), info.get("picture", "")
    elif DEMO_MODE:
        email, name, avatar = "demo.google@example.com", "Google Demo User", ""
    else:
        raise HTTPException(503, "Google login is not configured")

    user = db.users.find_one({"email": email})
    if not user:
        user = {
            "id": next_id("users"),
            "email": email,
            "name": name[:80],
            "avatar_url": avatar[:300],
            "role": "guest",
            "email_verified": True,
            "phone_verified": False,
            "is_verified": True,
            "verification_method": "google",
            "aadhaar_verified": False,
            "kyc_requested": False,
            "bank_account": "",
            "language": "en",
            "state": "",
            "created_at": now_utc(),
        }
        db.users.insert_one(user)
    else:
        db.users.update_one(
            {"id": user["id"]},
            {"$set": {
                "email_verified": True,
                "is_verified": True,
                "verification_method": user.get("verification_method") or "google",
            }},
        )
        user = db.users.find_one({"id": user["id"]})
    return {"access_token": create_token(user), "user": user_out(user)}


@router.post("/google-login")
def google_login_new(body: GoogleIn, db: Database = Depends(get_db)):
    return _google_login_impl(body, db)


@router.post("/google")
def google_login(body: GoogleIn, db: Database = Depends(get_db)):
    return _google_login_impl(body, db)


@router.post("/forgot-password")
def forgot_password(body: EmailIn, db: Database = Depends(get_db)):
    user = db.users.find_one({"email": body.email})
    if user:
        token = secrets.token_urlsafe(32)
        db.email_verification_tokens.insert_one({
            "id": next_id("email_verification_tokens"),
            "user_id": user["id"],
            "email": user["email"],
            "token": token,
            "otp_code_hash": "",
            "expires_at": datetime.now(timezone.utc) + timedelta(minutes=30),
            "is_used": False,
            "purpose": "reset_password",
            "created_at": now_utc(),
        })
        send_password_reset_email(user["email"], token)
    return {"message": "If an account exists with this email, a reset link has been sent."}


@router.post("/reset-password")
def reset_password(body: ResetPasswordIn, db: Database = Depends(get_db)):
    row = db.email_verification_tokens.find_one({
        "token": body.token,
        "purpose": "reset_password",
        "is_used": False,
    })
    if not row or row["expires_at"] < datetime.now(timezone.utc):
        raise HTTPException(400, "Invalid or expired password reset link")
    user = db.users.find_one({"id": row["user_id"]}) if row.get("user_id") else db.users.find_one({"email": row["email"]})
    if not user:
        raise HTTPException(404, "User not found")
    db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": hash_secret(body.new_password)}})
    db.email_verification_tokens.update_one({"id": row["id"]}, {"$set": {"is_used": True}})
    return {"message": "Password reset successful. You can now log in."}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return user_out(user)


@router.patch("/me")
def update_me(body: ProfileIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    data = body.model_dump(exclude_none=True)
    if "email" in data and data["email"] != user.get("email"):
        if db.users.find_one({"email": data["email"], "id": {"$ne": user["id"]}}):
            raise HTTPException(409, "That email is already in use")
        data["email_verified"] = False
    if "phone" in data and data["phone"] != user.get("phone"):
        if db.users.find_one({"phone": data["phone"], "id": {"$ne": user["id"]}}):
            raise HTTPException(409, "That mobile number is already in use")
        data["phone_verified"] = False
    if data:
        db.users.update_one({"id": user["id"]}, {"$set": data})
        user = db.users.find_one({"id": user["id"]})
    return user_out(user)
