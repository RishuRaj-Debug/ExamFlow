import secrets
from datetime import datetime
from typing import Optional

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..extensions import db
from .base import TimestampMixin
from .enums import BookingStatus

_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I confusion


def make_reference() -> str:
    return "EF-" + "".join(secrets.choice(_ALPHABET) for _ in range(6))


class Booking(TimestampMixin, db.Model):
    """A student's seat in a session. Rescheduling moves it to another slot."""

    __tablename__ = "bookings"

    id: Mapped[int] = mapped_column(primary_key=True)
    reference: Mapped[str] = mapped_column(String(12), unique=True, default=make_reference)
    slot_id: Mapped[int] = mapped_column(ForeignKey("slots.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    status: Mapped[str] = mapped_column(String(16), default=BookingStatus.CONFIRMED)
    reschedule_count: Mapped[int] = mapped_column(default=0)
    cancelled_at: Mapped[Optional[datetime]]
    cancel_reason: Mapped[Optional[str]] = mapped_column(String(240))

    slot: Mapped["Slot"] = relationship(back_populates="bookings")
    student: Mapped["User"] = relationship(back_populates="bookings")
    result: Mapped[Optional["Result"]] = relationship(
        back_populates="booking", cascade="all, delete-orphan", uselist=False
    )

    @property
    def exam(self):
        return self.slot.exam

    @property
    def is_active(self) -> bool:
        return self.status in BookingStatus.HOLDS_SEAT
