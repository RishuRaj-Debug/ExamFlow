"""Single source of "now" so business rules and tests agree on time.

All timestamps are stored as naive *local* datetimes, which matches the values
browsers send from ``<input type="datetime-local">``.
"""
from datetime import datetime


def now() -> datetime:
    return datetime.now().replace(microsecond=0)


def iso(value):
    """Serialise a datetime as ``YYYY-MM-DDTHH:MM`` (or ``None``)."""
    return value.isoformat(timespec="minutes") if value else None


def human(value: datetime) -> str:
    """Friendly text used inside notifications, e.g. ``Thu 10 Dec, 02:30 PM``."""
    return value.strftime("%a %d %b, %I:%M %p")
