import secrets
from datetime import datetime, timedelta, timezone

import httpx
import redis
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import cache
from ..config import DEMO_MODE, GOOGLE_CLIENT_ID
from ..database import get_db
from ..email_service import send_password_reset_email, send_verification_otp, send_welcome_email
from ..models import EmailVerificationToken, OtpLog, User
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


def _issue_email_otp(db: Session, email: str, user: User | None, purpose: str = "signup", enforce_cooldown: bool = True):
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

    db.add(EmailVerificationToken(
        user_id=user.id if user else None,
        email=email,
        token=token,
        otp_code_hash=otp_hash,
        expires_at=expires_at,
        is_used=False,
        purpose=purpose,
    ))
    db.commit()

    try:
        cache.client.setex(f"email_otp:hash:{email}", 600, otp_hash)
        cache.client.delete(f"email_otp:tries:{email}")
        cache.client.setex(f"email_otp:cooldown:{email}", 60, "1")
    except redis.RedisError:
        pass

    if DEMO_MODE:
        print(f"[Dev Console] Email OTP for {email} ({purpose}): {otp}", flush=True)
    send_verification_otp(email, otp, user.name if user else "")


@router.post("/signup", status_code=201)
def signup(body: SignupIn, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "An account with this email already exists")
    if db.scalar(select(User).where(User.phone == body.phone)):
        raise HTTPException(409, "An account with this phone number already exists")

    user = User(
        name=body.name.strip(),
        email=body.email,
        phone=body.phone,
        password_hash=hash_secret(body.password),
        role=body.role,
        email_verified=False,
        phone_verified=False,
        is_verified=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    _issue_email_otp(db, user.email, user, purpose="signup", enforce_cooldown=False)
    return {
        "message": f"Check your email, code sent to {user.email}",
        "email": user.email,
        "requires_verification": True,
    }


@router.post("/verify-email")
def verify_email(body: EmailOtpVerifyIn, db: Session = Depends(get_db)):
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

    token_row = db.scalar(
        select(EmailVerificationToken)
        .where(
            EmailVerificationToken.email == email,
            EmailVerificationToken.is_used == False,  # noqa: E712
            EmailVerificationToken.purpose.in_(["signup", "login"]),
        )
        .order_by(EmailVerificationToken.id.desc())
    )

    hash_to_check = expected_hash or (token_row.otp_code_hash if token_row else None)
    if not hash_to_check:
        raise HTTPException(400, "Invalid or expired verification code")
    if token_row and token_row.expires_at < datetime.now(timezone.utc) and not expected_hash:
        raise HTTPException(400, "Verification code has expired")
    if not verify_secret(body.otp, hash_to_check):
        raise HTTPException(400, "Invalid verification code")

    if token_row:
        token_row.is_used = True
    try:
        cache.client.delete(f"email_otp:hash:{email}", f"email_otp:tries:{email}")
    except redis.RedisError:
        pass

    user = db.scalar(select(User).where(User.email == email))
    if not user:
        raise HTTPException(404, "User not found")

    first_verify = not user.email_verified
    user.email_verified = True
    user.is_verified = True
    user.verification_method = user.verification_method or "email"
    db.commit()
    db.refresh(user)

    if first_verify:
        send_welcome_email(user.email, user.name)

    return {"access_token": create_token(user), "user": user_out(user)}


@router.post("/resend-email-otp")
def resend_email_otp(body: EmailIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if not user:
        raise HTTPException(404, "No account found with this email")
    if user.email_verified:
        return {"message": "Email is already verified"}
    _issue_email_otp(db, user.email, user, purpose="signup", enforce_cooldown=True)
    return {"message": f"Verification code resent to {user.email}"}


@router.post("/change-email")
def change_email(body: ChangeEmailIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.old_email))
    if not user:
        raise HTTPException(404, "Account not found")
    if user.email_verified:
        raise HTTPException(400, "Verified email cannot be changed here")
    if db.scalar(select(User).where(User.email == body.new_email)):
        raise HTTPException(409, "That email is already in use")
    user.email = body.new_email
    db.commit()
    _issue_email_otp(db, user.email, user, purpose="signup", enforce_cooldown=False)
    return {"message": f"Code sent to {user.email}", "email": user.email}


@router.post("/login-email")
def login_email(body: EmailLoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if not user or not verify_secret(body.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    if not user.email_verified:
        try:
            _issue_email_otp(db, user.email, user, purpose="login", enforce_cooldown=True)
        except HTTPException as exc:
            if exc.status_code != 429:
                raise
        return {
            "requires_verification": True,
            "email": user.email,
            "message": f"Check your email, code sent to {user.email}",
        }
    return {"access_token": create_token(user), "user": user_out(user)}


def _send_phone_otp_impl(body: PhoneIn, db: Session):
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
    db.add(OtpLog(phone=body.phone, otp_hash=otp_hash, purpose="login", is_verified=False))
    db.commit()

    try:
        cache.client.setex(f"otp:{body.phone}", 600, otp_hash)
        cache.client.delete(f"otp:tries:{body.phone}")
        cache.client.setex(f"phone_otp:cooldown:{body.phone}", 60, "1")
    except redis.RedisError:
        pass

    if DEMO_MODE:
        print(f"[SMS Demo] Phone OTP for +91{body.phone}: {otp}", flush=True)
    return {"message": "OTP sent to your mobile number"}


def _verify_phone_otp_impl(body: VerifyIn, db: Session):
    tries = 0
    expected_hash = None
    try:
        expected_hash = cache.client.get(f"otp:{body.phone}")
        tries = cache.client.incr(f"otp:tries:{body.phone}")
        cache.client.expire(f"otp:tries:{body.phone}", 600)
    except redis.RedisError:
        pass

    otp_log = db.scalar(
        select(OtpLog)
        .where(OtpLog.phone == body.phone, OtpLog.is_verified == False)  # noqa: E712
        .order_by(OtpLog.id.desc())
    )
    hash_to_check = expected_hash or (otp_log.otp_hash if otp_log else None)
    if not hash_to_check or tries > 5 or not verify_secret(body.otp, hash_to_check):
        raise HTTPException(400, "Invalid or expired OTP")
    if otp_log:
        otp_log.is_verified = True
    try:
        cache.client.delete(f"otp:{body.phone}", f"otp:tries:{body.phone}")
    except redis.RedisError:
        pass

    user = db.scalar(select(User).where(User.phone == body.phone))
    if not user:
        user = User(
            phone=body.phone,
            name=body.name.strip() or f"Guest {body.phone[-4:]}",
            phone_verified=True,
            is_verified=True,
            verification_method="phone",
        )
        db.add(user)
    else:
        user.phone_verified = True
        user.is_verified = True
        user.verification_method = user.verification_method or "phone"
    db.commit()
    db.refresh(user)
    return {"access_token": create_token(user), "user": user_out(user)}


@router.post("/send-phone-otp")
def send_phone_otp(body: PhoneIn, db: Session = Depends(get_db)):
    return _send_phone_otp_impl(body, db)


@router.post("/send-otp")
def send_otp(body: PhoneIn, db: Session = Depends(get_db)):
    return _send_phone_otp_impl(body, db)


@router.post("/verify-phone-otp")
def verify_phone_otp(body: VerifyIn, db: Session = Depends(get_db)):
    return _verify_phone_otp_impl(body, db)


@router.post("/verify-otp")
def verify_otp(body: VerifyIn, db: Session = Depends(get_db)):
    return _verify_phone_otp_impl(body, db)


def _google_login_impl(body: GoogleIn, db: Session):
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

    user = db.scalar(select(User).where(User.email == email))
    if not user:
        user = User(
            email=email,
            name=name[:80],
            avatar_url=avatar[:300],
            email_verified=True,
            is_verified=True,
            verification_method="google",
        )
        db.add(user)
    else:
        user.email_verified = True
        user.is_verified = True
        user.verification_method = user.verification_method or "google"
    db.commit()
    db.refresh(user)
    return {"access_token": create_token(user), "user": user_out(user)}


@router.post("/google-login")
def google_login_new(body: GoogleIn, db: Session = Depends(get_db)):
    return _google_login_impl(body, db)


@router.post("/google")
def google_login(body: GoogleIn, db: Session = Depends(get_db)):
    return _google_login_impl(body, db)


@router.post("/forgot-password")
def forgot_password(body: EmailIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if user:
        token = secrets.token_urlsafe(32)
        db.add(EmailVerificationToken(
            user_id=user.id,
            email=user.email,
            token=token,
            otp_code_hash="",
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            is_used=False,
            purpose="reset_password",
        ))
        db.commit()
        send_password_reset_email(user.email, token)
    return {"message": "If an account exists with this email, a reset link has been sent."}


@router.post("/reset-password")
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    row = db.scalar(
        select(EmailVerificationToken).where(
            EmailVerificationToken.token == body.token,
            EmailVerificationToken.purpose == "reset_password",
            EmailVerificationToken.is_used == False,  # noqa: E712
        )
    )
    if not row or row.expires_at < datetime.now(timezone.utc):
        raise HTTPException(400, "Invalid or expired password reset link")
    user = db.get(User, row.user_id) if row.user_id else db.scalar(select(User).where(User.email == row.email))
    if not user:
        raise HTTPException(404, "User not found")
    user.password_hash = hash_secret(body.new_password)
    row.is_used = True
    db.commit()
    return {"message": "Password reset successful. You can now log in."}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


@router.patch("/me")
def update_me(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    data = body.model_dump(exclude_none=True)
    if "email" in data and data["email"] != user.email:
        if db.scalar(select(User).where(User.email == data["email"], User.id != user.id)):
            raise HTTPException(409, "That email is already in use")
        user.email = data.pop("email")
        user.email_verified = False
    if "phone" in data and data["phone"] != user.phone:
        if db.scalar(select(User).where(User.phone == data["phone"], User.id != user.id)):
            raise HTTPException(409, "That mobile number is already in use")
        user.phone = data.pop("phone")
        user.phone_verified = False
    for key, value in data.items():
        setattr(user, key, value)
    db.commit()
    db.refresh(user)
    return user_out(user)
