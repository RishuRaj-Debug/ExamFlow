"""Session planning helpers: overlap checks and batch generation."""
from datetime import date, datetime, time, timedelta

from sqlalchemy import select

from ..extensions import db
from ..models import Slot

MAX_BATCH = 40


def find_overlap(examiner_id: int, starts: datetime, ends: datetime, *, ignore_id: int | None = None):
    stmt = select(Slot).where(
        Slot.examiner_id == examiner_id,
        Slot.starts_at < ends,
        Slot.ends_at > starts,
    )
    if ignore_id:
        stmt = stmt.where(Slot.id != ignore_id)
    return db.session.scalars(stmt).first()


def plan_sessions(day: date, first: time, last: time, length_min: int, gap_min: int):
    """Split ``first``–``last`` on ``day`` into back-to-back sessions."""
    cursor = datetime.combine(day, first)
    stop = datetime.combine(day, last)
    plan = []
    while cursor + timedelta(minutes=length_min) <= stop and len(plan) < MAX_BATCH:
        end = cursor + timedelta(minutes=length_min)
        plan.append((cursor, end))
        cursor = end + timedelta(minutes=gap_min)
    return plan
