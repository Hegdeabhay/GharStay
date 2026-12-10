import secrets

from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from ..database import get_db, next_id
from ..email_service import send_email
from ..models import now_utc
from ..schemas import TicketIn, TicketMessageIn, TicketStatusIn
from ..security import admin_user, current_user
from ..services import iso_dt

router = APIRouter(prefix="/api", tags=["support"])


def _ticket_out(t: dict) -> dict:
    data = {k: v for k, v in t.items() if k != "_id"}
    data["created_at"] = iso_dt(t.get("created_at"))
    data["updated_at"] = iso_dt(t.get("updated_at"))
    return data


def _get_ticket(db: Database, ticket_id: int, user: dict) -> dict:
    t = db.support_tickets.find_one({"id": ticket_id})
    if not t or (t["user_id"] != user["id"] and user.get("role") != "admin"):
        raise HTTPException(404, "Support ticket not found")
    return t


@router.get("/support/tickets")
def list_tickets(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    q = {} if user.get("role") == "admin" else {"user_id": user["id"]}
    rows = list(db.support_tickets.find(q).sort("id", -1))
    return [_ticket_out(t) for t in rows]


@router.post("/support/tickets", status_code=201)
def create_ticket(body: TicketIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    tid = next_id("support_tickets")
    code = f"GS-TKT-{tid:05d}-{secrets.token_hex(2).upper()}"
    now = now_utc()
    ticket = {
        "id": tid,
        "ticket_code": code,
        "user_id": user["id"],
        "user_name": user.get("name", ""),
        "role": user.get("role", "guest"),
        "status": "Open",
        "admin_notes": "",
        "created_at": now,
        "updated_at": now,
        **body.model_dump(),
    }
    db.support_tickets.insert_one(ticket)
    for adm in db.users.find({"role": "admin"}):
        db.notifications.insert_one({
            "id": next_id("notifications"),
            "user_id": adm["id"],
            "type": "support_ticket",
            "title": f"New Support Ticket {code}",
            "message": f"{user.get('name', 'User')}: {body.subject}",
            "is_read": False,
            "link": "/admin/dashboard",
            "created_at": now,
        })
    return _ticket_out(ticket)


@router.get("/support/tickets/{ticket_id}/messages")
def ticket_messages(ticket_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    _get_ticket(db, ticket_id, user)
    rows = list(db.support_messages.find({"ticket_id": ticket_id}).sort("id", 1))
    return [{**{k: v for k, v in m.items() if k != "_id"}, "created_at": iso_dt(m.get("created_at"))} for m in rows]


@router.post("/support/tickets/{ticket_id}/messages", status_code=201)
def add_ticket_message(ticket_id: int, body: TicketMessageIn, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    t = _get_ticket(db, ticket_id, user)
    msg = {
        "id": next_id("support_messages"),
        "ticket_id": ticket_id,
        "sender_id": user["id"],
        "sender_role": user.get("role", "guest"),
        "sender_name": user.get("name", "User"),
        "message": body.message.strip(),
        "created_at": now_utc(),
    }
    db.support_messages.insert_one(msg)
    db.support_tickets.update_one({"id": ticket_id}, {"$set": {"updated_at": now_utc()}})
    if user.get("role") == "admin" and t["user_id"] != user["id"]:
        db.notifications.insert_one({
            "id": next_id("notifications"),
            "user_id": t["user_id"],
            "type": "support_reply",
            "title": f"Reply on Ticket {t['ticket_code']}",
            "message": body.message.strip()[:120],
            "is_read": False,
            "link": "/support",
            "created_at": now_utc(),
        })
    return {**{k: v for k, v in msg.items() if k != "_id"}, "created_at": iso_dt(msg["created_at"])}


@router.patch("/admin/support/tickets/{ticket_id}", dependencies=[Depends(admin_user)])
def update_ticket_status(ticket_id: int, body: TicketStatusIn, admin: dict = Depends(admin_user), db: Database = Depends(get_db)):
    t = db.support_tickets.find_one({"id": ticket_id})
    if not t:
        raise HTTPException(404, "Ticket not found")
    db.support_tickets.update_one(
        {"id": ticket_id},
        {"$set": {"status": body.status, "admin_notes": body.admin_notes, "updated_at": now_utc()}},
    )
    db.admin_logs.insert_one({
        "id": next_id("admin_logs"),
        "admin_id": admin["id"],
        "action": "update_ticket_status",
        "target_type": "support_ticket",
        "target_id": ticket_id,
        "reason": body.admin_notes or body.status,
        "created_at": now_utc(),
    })
    db.notifications.insert_one({
        "id": next_id("notifications"),
        "user_id": t["user_id"],
        "type": "support_status",
        "title": f"Ticket {t['ticket_code']} → {body.status}",
        "message": body.admin_notes or f"Status updated to {body.status}",
        "is_read": False,
        "link": "/support",
        "created_at": now_utc(),
    })
    owner = db.users.find_one({"id": t["user_id"]})
    if owner and owner.get("email"):
        send_email(owner["email"], f"Support Ticket {t['ticket_code']} Updated: {body.status}", f"Status: {body.status}\nNotes: {body.admin_notes}")
    return _ticket_out(db.support_tickets.find_one({"id": ticket_id}))
