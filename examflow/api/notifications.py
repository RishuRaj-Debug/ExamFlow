"""In-app notification inbox."""
from flask import request
from sqlalchemy import func, select, update

from ..extensions import db
from ..models import Notification
from ..utils.clock import iso
from .common import api_bp, arg_int, fetch
from .guards import auth_required, me


def notification_out(n: Notification):
    return {"id": n.id, "title": n.title, "message": n.message, "tone": n.tone,
            "link": n.link, "is_read": n.is_read, "created_at": iso(n.created_at)}


def unread_count(user_id: int) -> int:
    return db.session.scalar(
        select(func.count(Notification.id)).where(Notification.user_id == user_id, Notification.is_read.is_(False))
    )


@api_bp.get("/notifications")
@auth_required()
def list_notifications():
    """Your notifications, newest first. ?unread=1 and ?limit= supported."""
    user = me()
    stmt = select(Notification).where(Notification.user_id == user.id)
    if request.args.get("unread") == "1":
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(arg_int("limit", 30, lo=1, hi=100))
    return {"items": [notification_out(n) for n in db.session.scalars(stmt)], "unread": unread_count(user.id)}


@api_bp.post("/notifications/<int:notification_id>/read")
@auth_required()
def read_notification(notification_id):
    """Mark one notification as read."""
    note = fetch(Notification, notification_id, "Notification")
    if note.user_id != me().id:
        return {"error": {"message": "Notification not found.", "code": "not_found"}}, 404
    note.is_read = True
    db.session.commit()
    return {"ok": True, "unread": unread_count(me().id)}


@api_bp.post("/notifications/read-all")
@auth_required()
def read_all_notifications():
    """Mark everything as read."""
    db.session.execute(
        update(Notification).where(Notification.user_id == me().id).values(is_read=True)
    )
    db.session.commit()
    return {"ok": True, "unread": 0}
