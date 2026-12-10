import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from .config import SECRET_KEY
from .database import get_db, next_id
from .models import now_utc

bearer = HTTPBearer(auto_error=False)

ACCESS_TOKEN_MINUTES = 30


def max_session_days(role: str) -> int:
    return 3 if role == "guest" else 30


def hash_secret(value: str) -> str:
    return bcrypt.hashpw(value.encode(), bcrypt.gensalt()).decode()


def verify_secret(value: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(value.encode(), hashed.encode())
    except ValueError:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_access_token(user: dict, session_id: int | None = None) -> str:
    payload: dict = {
        "sub": str(user["id"]),
        "role": user.get("role", "guest"),
        "type": "access",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_MINUTES),
    }
    if session_id is not None:
        payload["sid"] = session_id
    return jwt.encode(payload, SECRET_KEY, algorithm="HS256")


def create_token(user: dict) -> str:
    """Backward-compatible helper returning an access token."""
    return create_access_token(user)


def create_session(db: Database, user: dict, remember_me: bool = True, user_agent: str = "", ip: str = "") -> tuple[str, str, int]:
    role = user.get("role", "guest")
    days = max_session_days(role) if remember_me else min(1, max_session_days(role))
    refresh_token = secrets.token_urlsafe(48)
    session_id = next_id("sessions")
    now = now_utc()
    db.sessions.insert_one({
        "id": session_id,
        "user_id": user["id"],
        "refresh_token_hash": hash_token(refresh_token),
        "role": role,
        "user_agent": user_agent[:200],
        "ip": ip[:64],
        "expires_at": now + timedelta(days=days),
        "revoked_at": None,
        "created_at": now,
    })
    access_token = create_access_token(user, session_id=session_id)
    return access_token, refresh_token, session_id


def revoke_all_sessions(db: Database, user_id: int):
    db.sessions.update_many(
        {"user_id": user_id, "revoked_at": None},
        {"$set": {"revoked_at": now_utc()}},
    )


def optional_user(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Database = Depends(get_db)
) -> dict | None:
    if not cred:
        return None
    try:
        payload = jwt.decode(cred.credentials, SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    sid = payload.get("sid")
    if sid is not None:
        sess = db.sessions.find_one({"id": int(sid)})
        if not sess or sess.get("revoked_at") is not None or sess["expires_at"] < datetime.now(timezone.utc):
            return None
    user = db.users.find_one({"id": int(payload["sub"])})
    if not user or user.get("status") == "suspended":
        return None
    if sid is not None:
        user = {**user, "_session_id": int(sid)}
    return user


def current_user(user: dict | None = Depends(optional_user)) -> dict:
    if not user:
        raise HTTPException(401, "Please log in")
    return user


def host_user(user: dict = Depends(current_user)) -> dict:
    if user.get("role") not in ("host", "property_manager", "admin"):
        raise HTTPException(403, "Host account required")
    return user


def manager_user(user: dict = Depends(current_user)) -> dict:
    if user.get("role") not in ("property_manager", "admin"):
        raise HTTPException(403, "Property manager account required")
    if user.get("role") != "admin" and not user.get("email_verified"):
        raise HTTPException(403, "Please verify your email to access Manager Dashboard")
    return user


def admin_user(user: dict = Depends(current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(403, "Admin only")
    return user
