"""REST API, version 1 – everything lives under ``/api/v1``."""
from . import (  # noqa: F401  (importing registers the routes)
    auth,
    bookings,
    courses,
    dashboard,
    exams,
    meta,
    notifications,
    results,
    slots,
    users,
)
from .common import api_bp

__all__ = ["api_bp"]
