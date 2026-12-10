from fastapi import APIRouter, Depends, HTTPException
from pymongo.database import Database

from ..database import get_db
from ..security import current_user
from ..services import iso_dt

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("")
def list_notifications(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    rows = list(db.notifications.find({"user_id": user["id"]}).sort("created_at", -1).limit(30))
    unread = db.notifications.count_documents({"user_id": user["id"], "is_read": False})
    return {
        "unread_count": unread,
        "items": [
            {**{k: v for k, v in n.items() if k != "_id"}, "created_at": iso_dt(n.get("created_at"))}
            for n in rows
        ],
    }


@router.patch("/{notification_id}/read")
def mark_read(notification_id: int, user: dict = Depends(current_user), db: Database = Depends(get_db)):
    res = db.notifications.update_one({"id": notification_id, "user_id": user["id"]}, {"$set": {"is_read": True}})
    if res.matched_count == 0:
        raise HTTPException(404, "Notification not found")
    return {"is_read": True}


@router.post("/read-all")
def mark_all_read(user: dict = Depends(current_user), db: Database = Depends(get_db)):
    db.notifications.update_many({"user_id": user["id"], "is_read": False}, {"$set": {"is_read": True}})
    return {"ok": True}
