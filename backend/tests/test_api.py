"""End-to-end API tests. Needs PostgreSQL+PostGIS and Redis; use a throwaway database:
DATABASE_URL=postgresql+psycopg://gharstay:gharstay@localhost:5432/gharstay_test pytest
"""
import os
import random
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

if "test" not in os.getenv("DATABASE_URL", ""):
    pytest.skip("Set DATABASE_URL to a database with 'test' in its name", allow_module_level=True)

from app import cache  # noqa: E402
from app.config import today_ist  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(engine)
    cache.client.flushdb()
    with TestClient(app) as c:
        yield c


def login(client, phone):
    assert client.post("/api/auth/send-otp", json={"phone": phone}).status_code == 200
    res = client.post("/api/auth/verify-otp", json={"phone": phone, "otp": "123456"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def new_phone():
    return f"7{random.randint(0, 999_999_999):09d}"


def day(n):
    return (today_ist() + timedelta(days=n)).isoformat()


def test_seed_and_filters(client):
    assert len(client.get("/api/listings").json()) == 30
    raj = client.get("/api/listings", params={"state": "Rajasthan"}).json()
    assert len(raj) == 4
    cheap = client.get("/api/listings", params={"max_price": 1500}).json()
    assert cheap and all(l["price_per_night"] <= 1500 for l in cheap)
    assert [l["city"] for l in client.get("/api/listings", params={"city": "jaip"}).json()] == ["Jaipur"]
    assert all(l["category"] == "desert" for l in client.get("/api/listings?category=desert").json())
    assert all(l["food_type"] == "jain" for l in client.get("/api/listings?food=jain").json())
    assert len(client.get("/api/listings?region=northeast").json()) == 2
    near = client.get("/api/listings?lat=26.91&lng=75.79&radius_km=30").json()
    assert [l["city"] for l in near] == ["Jaipur"]
    assert len(client.get("/api/experiences?state=Kerala").json()) == 1


def test_public_location_is_approximate(client):
    listing = client.get("/api/listings/1").json()
    assert "address" not in listing and "pincode" not in listing
    assert (listing["latitude"], listing["longitude"]) != (26.9239, 75.8267)
    assert abs(listing["latitude"] - 26.9239) < 0.0045


def test_bad_otp(client):
    phone = new_phone()
    client.post("/api/auth/send-otp", json={"phone": phone})
    assert client.post("/api/auth/verify-otp", json={"phone": phone, "otp": "000000"}).status_code == 400


def test_booking_flow(client):
    guest, other = login(client, new_phone()), login(client, new_phone())
    body = {"listing_id": 1, "check_in": day(10), "check_out": day(12), "guests": 2, "payment_method": "upi"}
    res = client.post("/api/bookings", json=body, headers=guest)
    assert res.status_code == 201, res.text
    booking = res.json()["booking"]
    assert booking["total_price"] == 5250 and booking["status"] == "pending"
    assert "host_phone" not in booking and "address" not in booking["listing"]
    assert client.post("/api/bookings", json=body, headers=other).status_code == 409
    assert client.get(f"/api/bookings/{booking['id']}", headers=other).status_code == 404
    paid = client.post(f"/api/bookings/{booking['id']}/pay", json={}, headers=guest).json()
    assert paid["status"] == "confirmed" and paid["host_phone"] and paid["listing"]["address"]
    assert client.post(f"/api/bookings/{booking['id']}/messages", json={"message": "Namaste"},
                       headers=guest).status_code == 201
    host = login(client, "9800000000")
    dash = client.get("/api/host/dashboard", headers=host).json()
    assert dash["earnings"]["upcoming"] == 4500
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest).json()["status"] == "cancelled"
    assert client.post("/api/bookings", json=body, headers=other).status_code == 201


def test_host_adds_listing_and_blocks_dates(client):
    host = login(client, new_phone())
    listing = {
        "title": "Konark Village Home", "description": "A quiet village home close to the Sun Temple.",
        "city": "Konark", "state": "Odisha", "pincode": "752111", "address": "1 Temple Road",
        "latitude": 19.8876, "longitude": 86.0945, "price_per_night": 1100, "max_guests": 4,
        "property_type": "homestay", "category": "temple", "food_type": "veg",
        "images": ["https://example.com/a.jpg"], "languages": ["Odia"],
    }
    assert client.post("/api/listings", json=listing, headers=host).status_code == 403
    assert client.post("/api/host/become", json={"name": "Test Host", "state": "Odisha"},
                       headers=host).status_code == 200
    res = client.post("/api/listings", json=listing, headers=host)
    assert res.status_code == 201, res.text
    new_id = res.json()["id"]
    assert client.get("/api/listings").json()[0]["id"] == new_id
    assert client.put("/api/host/calendar", json={"listing_id": new_id, "day": day(5), "blocked": True},
                      headers=host).status_code == 200
    guest = login(client, new_phone())
    body = {"listing_id": new_id, "check_in": day(5), "check_out": day(6), "guests": 1,
            "payment_method": "pay_at_property"}
    assert client.post("/api/bookings", json=body, headers=guest).status_code == 409


def test_review_needs_completed_stay_and_admin_is_protected(client):
    guest = login(client, "9000000001")
    review = {"listing_id": 1, "rating": 5, "comment": "Lovely stay"}
    assert client.post("/api/reviews", json=review, headers=guest).status_code == 201
    assert client.post("/api/reviews", json=review, headers=guest).status_code == 409
    assert client.post("/api/reviews", json=review, headers=login(client, new_phone())).status_code == 403
    assert client.get("/api/admin/dashboard", headers=guest).status_code == 403
    data = client.get("/api/admin/dashboard", headers=login(client, "9000000000")).json()
    assert data["total_bookings"] >= 30 and data["states"] and data["pending_kyc"]


def test_upload_rejects_non_images(client):
    guest = login(client, new_phone())
    res = client.post("/api/uploads", files={"file": ("x.jpg", b"<script>", "image/jpeg")}, headers=guest)
    assert res.status_code == 415
