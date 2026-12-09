from datetime import datetime
from typing import Optional

from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from werkzeug.security import check_password_hash, generate_password_hash

from ..extensions import db
from .base import TimestampMixin
from .enums import AccountStatus, Role


class User(TimestampMixin, db.Model):
    """Every person on the platform. ``role`` decides what they can do."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16), index=True)
    status: Mapped[str] = mapped_column(String(16), default=AccountStatus.ACTIVE)
    department: Mapped[Optional[str]] = mapped_column(String(120))
    phone: Mapped[Optional[str]] = mapped_column(String(32))
    bio: Mapped[Optional[str]] = mapped_column(Text)
    last_login_at: Mapped[Optional[datetime]]

    bookings: Mapped[list["Booking"]] = relationship(back_populates="student")
    assigned_exams: Mapped[list["Exam"]] = relationship(back_populates="examiner")
    slots: Mapped[list["Slot"]] = relationship(back_populates="examiner")
    notifications: Mapped[list["Notification"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    def set_password(self, raw: str) -> None:
        self.password_hash = generate_password_hash(raw)

    def check_password(self, raw: str) -> bool:
        return check_password_hash(self.password_hash, raw)

    @property
    def initials(self) -> str:
        words = [w for w in self.full_name.replace(".", " ").split() if w.lower() not in {"dr", "prof", "mr", "ms", "mrs"}]
        letters = "".join(w[0] for w in words[:2]) or self.full_name[:1]
        return letters.upper()

    @property
    def is_admin(self) -> bool:
        return self.role == Role.ADMIN

    @property
    def is_examiner(self) -> bool:
        return self.role == Role.EXAMINER

    @property
    def is_student(self) -> bool:
        return self.role == Role.STUDENT

    def __repr__(self):  # pragma: no cover
        return f"<User {self.id} {self.email} {self.role}>"
