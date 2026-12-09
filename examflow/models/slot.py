from datetime import datetime
from typing import Optional

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..extensions import db
from ..utils.clock import now
from .base import TimestampMixin
from .enums import BookingStatus


class Slot(TimestampMixin, db.Model):
    """A session run by one examiner that several students can book into.

    Availability is *computed* from live bookings instead of being stored, so
    seat counts can never drift out of sync.
    """

    __tablename__ = "slots"

    id: Mapped[int] = mapped_column(primary_key=True)
    exam_id: Mapped[int] = mapped_column(ForeignKey("exams.id"), index=True)
    examiner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    starts_at: Mapped[datetime] = mapped_column(index=True)
    ends_at: Mapped[datetime]
    capacity: Mapped[int]
    location: Mapped[Optional[str]] = mapped_column(String(160))
    notes: Mapped[Optional[str]] = mapped_column(Text)

    exam: Mapped["Exam"] = relationship(back_populates="slots")
    examiner: Mapped["User"] = relationship(back_populates="slots")
    bookings: Mapped[list["Booking"]] = relationship(back_populates="slot")

    @property
    def active_bookings(self):
        return [b for b in self.bookings if b.status in BookingStatus.HOLDS_SEAT]

    @property
    def seats_taken(self) -> int:
        return len(self.active_bookings)

    @property
    def seats_left(self) -> int:
        return max(self.capacity - self.seats_taken, 0)

    def has_started(self, at: Optional[datetime] = None) -> bool:
        return self.starts_at <= (at or now())

    def has_ended(self, at: Optional[datetime] = None) -> bool:
        return self.ends_at <= (at or now())
