"""End-to-end API tests for GharStay (MongoDB + Redis).
Run against a throwaway test database:
MONGODB_DB=gharstay_test pytest
"""
import os
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

if "test" not in os.getenv("MONGODB_DB", ""):
    pytest.skip("Set MONGODB_DB to a database with 'test' in its name", allow_module_level=True)

from app import cache  # noqa: E402
from app.config import MONGODB_DB, today_ist  # noqa: E402
from app.database import client as mongo_client  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    mongo_client.drop_database(MONGODB_DB)
    cache.client.flushdb()
    with TestClient(app) as c:
        yield c


def login_email(client, email, password="password123"):
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def day(n):
    return (today_ist() + timedelta(days=n)).isoformat()


def test_seed_search_and_autocomplete(client):
    assert len(client.get("/api/listings").json()) == 30
    assert len(client.get("/api/listings", params={"state": "Rajasthan"}).json()) == 4
    assert [l["city"] for l in client.get("/api/listings", params={"city": "jaip"}).json()] == ["Jaipur"]
    assert len(client.get("/api/listings?region=northeast").json()) == 2
    near = client.get("/api/listings?lat=26.91&lng=75.79&radius_km=30").json()
    assert [l["city"] for l in near] == ["Jaipur"]
    assert len(client.get("/api/listings/autocomplete?q=Jaip").json()) >= 1
    assert len(client.get("/api/experiences?state=Kerala").json()) == 1


def test_public_location_is_approximate(client):
    listing = client.get("/api/listings/1").json()
    assert "address" not in listing and "pincode" not in listing
    assert (listing["latitude"], listing["longitude"]) != (26.9239, 75.8267)
    assert abs(listing["latitude"] - 26.9239) < 0.0045


def test_auth_password_policy_and_session_rotation(client):
    assert client.post("/api/auth/register", json={
        "name": "Weak", "email": "weak@test.in", "phone": "9876500001",
        "password": "weak", "role": "guest", "accept_terms": True,
    }).status_code == 422
    assert client.post("/api/auth/register", json={
        "name": "BadRole", "email": "adm@test.in", "phone": "9876500002",
        "password": "Strong@123", "role": "admin", "accept_terms": True,
    }).status_code == 422

    r = client.post("/api/auth/login", json={"email": "asha@gharstay.in", "password": "password123"})
    assert r.status_code == 200
    acc, ref = r.json()["access_token"], r.json()["refresh_token"]
    r2 = client.post("/api/auth/refresh", json={"refresh_token": ref})
    assert r2.status_code == 200 and r2.json()["refresh_token"] != ref
    assert client.post("/api/auth/refresh", json={"refresh_token": ref}).status_code == 401
    new_acc = r2.json()["access_token"]
    assert client.post("/api/auth/logout", headers={"Authorization": f"Bearer {new_acc}"}).status_code == 200
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {new_acc}"}).status_code == 401


def test_booking_qr_ticket_and_double_booking_prevented(client):
    guest = login_email(client, "asha@gharstay.in")
    other = login_email(client, "guest2@gharstay.in")
    body = {"listing_id": 2, "check_in": day(15), "check_out": day(17), "guests": 2, "payment_method": "upi"}
    res = client.post("/api/bookings", json=body, headers=guest)
    assert res.status_code == 201, res.text
    booking = res.json()["booking"]
    assert booking["status"] == "pending"
    assert client.post("/api/bookings", json=body, headers=other).status_code == 409
    assert client.get(f"/api/bookings/{booking['id']}", headers=other).status_code == 404

    paid = client.post(f"/api/bookings/{booking['id']}/pay", json={}, headers=guest).json()
    assert paid["status"] == "confirmed" and paid["host_phone"]
    ticket = client.get(f"/api/bookings/{booking['id']}/ticket", headers=guest).json()
    assert "<svg" in ticket["qr_svg"] and ticket["ticket_code"].startswith("GS-")
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=guest).json()["status"] == "cancelled"
    assert client.post("/api/bookings", json=body, headers=other).status_code == 201


def test_host_rooms_places_and_support(client):
    host = login_email(client, "host0@gharstay.in")
    admin = login_email(client, "admin@gharstay.in")
    guest = login_email(client, "asha@gharstay.in")

    # Wishlist & Guest Dashboard
    assert client.put("/api/wishlist/1", headers=guest).json()["saved"] is True
    assert client.get("/api/guest/dashboard", headers=guest).status_code == 200

    # Support ticket workflow
    tkt = client.post("/api/support/tickets", headers=guest, json={
        "category": "Booking problems", "subject": "Need receipt", "description": "Please share GST invoice for my stay."
    })
    assert tkt.status_code == 201
    tid = tkt.json()["id"]
    assert client.patch(f"/api/admin/support/tickets/{tid}", headers=admin, json={"status": "Resolved", "admin_notes": "Sent"}).status_code == 200

    # Host room & places
    rooms = client.get("/api/host/rooms", headers=host).json()
    assert len(rooms) >= 1
    assert len(client.get("/api/places/nearby?lat=26.92&lng=75.82&radius_km=50").json()) >= 1
    assert client.get("/api/admin/dashboard", headers=admin).status_code == 200
    assert client.get("/api/admin/dashboard", headers=guest).status_code == 403
