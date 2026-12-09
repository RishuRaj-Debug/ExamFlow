from datetime import datetime

from sqlalchemy.orm import Mapped, mapped_column

from ..utils.clock import now


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(default=now)
