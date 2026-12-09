from typing import Optional

from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..extensions import db
from .base import TimestampMixin


class Course(TimestampMixin, db.Model):
    __tablename__ = "courses"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(140))
    summary: Mapped[Optional[str]] = mapped_column(Text)
    credits: Mapped[Optional[int]]
    is_active: Mapped[bool] = mapped_column(default=True)
    accent: Mapped[str] = mapped_column(String(7), default="#6366f1")

    exams: Mapped[list["Exam"]] = relationship(back_populates="course")
