"""In-app notifications and the audit trail. Callers commit the session."""
from sqlalchemy import select

from ..extensions import db
from ..models import AccountStatus, Activity, Notification, Role, User


def notify(users, title: str, message: str, *, link: str | None = None, tone: str = "info"):
    if users is None:
        return
    if isinstance(users, User):
        users = [users]
    for user in users:
        db.session.add(Notification(user=user, title=title, message=message, link=link, tone=tone))


def notify_admins(title: str, message: str, **kw):
    admins = db.session.scalars(
        select(User).where(User.role == Role.ADMIN, User.status == AccountStatus.ACTIVE)
    ).all()
    notify(admins, title, message, **kw)


def record(actor: User | None, verb: str, summary: str):
    db.session.add(Activity(actor=actor, verb=verb, summary=summary))
