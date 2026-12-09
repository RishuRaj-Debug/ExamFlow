from datetime import datetime
from typing import Optional

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..extensions import db
from ..utils.clock import now
from .base import TimestampMixin
from .enums import ExamPhase, ExamState


class Exam(TimestampMixin, db.Model):
    """An assessment (viva, practical, demo...) that students book a session for.

    Two time windows drive its life cycle:

    * the *slot window* – examiners publish sessions
    * the *booking window* – students reserve a seat in one session
    """

    __tablename__ = "exams"

    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"))
    examiner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(140))
    kind: Mapped[str] = mapped_column(String(24))
    instructions: Mapped[Optional[str]] = mapped_column(Text)
    duration_minutes: Mapped[int]
    total_marks: Mapped[int]
    pass_percentage: Mapped[int] = mapped_column(default=40)
    slot_opens_at: Mapped[datetime]
    slot_closes_at: Mapped[datetime]
    booking_opens_at: Mapped[datetime]
    booking_closes_at: Mapped[datetime]
    state: Mapped[str] = mapped_column(String(16), default=ExamState.DRAFT)

    course: Mapped["Course"] = relationship(back_populates="exams")
    examiner: Mapped[Optional["User"]] = relationship(back_populates="assigned_exams")
    criteria: Mapped[list["Criterion"]] = relationship(
        back_populates="exam", order_by="Criterion.position", cascade="all, delete-orphan"
    )
    slots: Mapped[list["Slot"]] = relationship(back_populates="exam", order_by="Slot.starts_at")

    # ----- life cycle -------------------------------------------------
    def phase(self, at: Optional[datetime] = None) -> str:
        at = at or now()
        if self.state == ExamState.DRAFT:
            return ExamPhase.DRAFT
        if self.state == ExamState.ARCHIVED:
            return ExamPhase.ARCHIVED
        if self.booking_opens_at <= at <= self.booking_closes_at:
            return ExamPhase.BOOKING
        if self.slot_opens_at <= at <= self.slot_closes_at:
            return ExamPhase.SCHEDULING
        if at < self.slot_opens_at:
            return ExamPhase.UPCOMING
        if at < self.booking_opens_at:
            return ExamPhase.AWAITING
        return ExamPhase.EVALUATION

    def is_published(self) -> bool:
        return self.state == ExamState.PUBLISHED

    def slot_window_open(self, at: Optional[datetime] = None) -> bool:
        at = at or now()
        return self.is_published() and self.slot_opens_at <= at <= self.slot_closes_at

    def booking_window_open(self, at: Optional[datetime] = None) -> bool:
        at = at or now()
        return self.is_published() and self.booking_opens_at <= at <= self.booking_closes_at

    @property
    def weight_total(self) -> float:
        return sum(c.weight for c in self.criteria)


class Criterion(db.Model):
    """One line of an exam's marking rubric."""

    __tablename__ = "criteria"

    id: Mapped[int] = mapped_column(primary_key=True)
    exam_id: Mapped[int] = mapped_column(ForeignKey("exams.id"))
    title: Mapped[str] = mapped_column(String(120))
    max_score: Mapped[int]
    weight: Mapped[float] = mapped_column(default=1.0)
    guidance: Mapped[Optional[str]] = mapped_column(Text)
    position: Mapped[int] = mapped_column(default=0)

    exam: Mapped["Exam"] = relationship(back_populates="criteria")
