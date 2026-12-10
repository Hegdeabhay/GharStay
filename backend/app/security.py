from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from .config import SECRET_KEY
from .database import get_db

bearer = HTTPBearer(auto_error=False)


def hash_secret(value: str) -> str:
    return bcrypt.hashpw(value.encode(), bcrypt.gensalt()).decode()


def verify_secret(value: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(value.encode(), hashed.encode())
    except ValueError:
        return False


def create_token(user: dict) -> str:
    payload = {"sub": str(user["id"]), "exp": datetime.now(timezone.utc) + timedelta(days=7)}
    return jwt.encode(payload, SECRET_KEY, algorithm="HS256")


def optional_user(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Database = Depends(get_db)
) -> dict | None:
    if not cred:
        return None
    try:
        payload = jwt.decode(cred.credentials, SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    return db.users.find_one({"id": int(payload["sub"])})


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
