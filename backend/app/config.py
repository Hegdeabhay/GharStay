import os
from datetime import date, datetime
from zoneinfo import ZoneInfo

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
MONGODB_DB = os.getenv("MONGODB_DB", "gharstay")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
DEMO_MODE = os.getenv("DEMO_MODE", "true").lower() == "true"
SECRET_KEY = os.getenv("SECRET_KEY") or "dev-only-secret-change-me-before-deploying-1234"
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
AUTO_APPROVE_LISTINGS = os.getenv("AUTO_APPROVE_LISTINGS", "true").lower() == "true"
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "")
EMAIL_FROM = os.getenv("EMAIL_FROM", "hegdeaigal@gmail.com")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

if not DEMO_MODE and SECRET_KEY.startswith("dev-only"):
    raise RuntimeError("Set SECRET_KEY when DEMO_MODE=false")

RAZORPAY_ENABLED = bool(RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)
# Only test keys are accepted while the app is in demo mode.
if DEMO_MODE and RAZORPAY_KEY_ID and not RAZORPAY_KEY_ID.startswith("rzp_test_"):
    raise RuntimeError("DEMO_MODE only accepts Razorpay test keys (rzp_test_...)")


def today_ist() -> date:
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()
