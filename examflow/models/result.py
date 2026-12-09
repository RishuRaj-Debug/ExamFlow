from datetime import datetime
from typing import Optional

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..extensions import db
from ..utils.clock import now
from .base import TimestampMixin


class Result(TimestampMixin, db.Model):
    """The grade for one booking. Students only see it once ``published_at`` is set."""

    __tablename__ = "results"

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), unique=True)
    graded_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"))
    total_score: Mapped[float]
    feedback: Mapped[Optional[str]] = mapped_column(Text)
    published_at: Mapped[Optional[datetime]]
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)

    booking: Mapped["Booking"] = relationship(back_populates="result")
    graded_by: Mapped[Optional["User"]] = relationship()
    scores: Mapped[list["CriterionScore"]] = relationship(
        back_populates="result", cascade="all, delete-orphan"
    )

    @property
    def is_published(self) -> bool:
        return self.published_at is not None


class CriterionScore(db.Model):
    __tablename__ = "criterion_scores"
    __table_args__ = (UniqueConstraint("result_id", "criterion_id", name="uq_score_per_criterion"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    result_id: Mapped[int] = mapped_column(ForeignKey("results.id"))
    criterion_id: Mapped[int] = mapped_column(ForeignKey("criteria.id"))
    score: Mapped[float]
    comment: Mapped[Optional[str]] = mapped_column(String(400))

    result: Mapped["Result"] = relationship(back_populates="scores")
    criterion: Mapped["Criterion"] = relationship()
