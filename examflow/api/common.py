from flask import Blueprint, request

from ..errors import NotFound
from ..extensions import db

api_bp = Blueprint("api", __name__, url_prefix="/api/v1")


def body() -> dict:
    """The JSON request body (an empty dict when missing or malformed)."""
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def fetch(model, ident, label="Item"):
    obj = db.session.get(model, ident)
    if obj is None:
        raise NotFound(f"{label} not found.")
    return obj


def arg_int(name, default=None, *, lo=None, hi=None):
    raw = request.args.get(name, "")
    try:
        value = int(raw)
    except ValueError:
        return default
    if lo is not None:
        value = max(value, lo)
    if hi is not None:
        value = min(value, hi)
    return value
