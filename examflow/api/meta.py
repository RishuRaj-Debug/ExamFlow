"""Public endpoints: health check, landing-page stats and a self-describing index."""
import inspect

from flask import current_app
from sqlalchemy import func, select

from ..extensions import db
from ..models import AccountStatus, Course, Exam, ExamState, Result, Role, Slot, User
from ..utils.clock import iso, now
from .common import api_bp


@api_bp.get("/health")
def health():
    """Liveness probe."""
    db.session.execute(select(1))
    return {"status": "ok", "time": iso(now())}


@api_bp.get("/meta")
def meta():
    """App name, version, demo flag and headline numbers for the landing page."""
    from .. import __version__

    def count(col, *conds):
        return db.session.scalar(select(func.count(col)).where(*conds))

    return {
        "name": current_app.config["APP_NAME"],
        "version": __version__,
        "demo_mode": bool(current_app.config.get("DEMO_MODE")),
        "server_time": iso(now()),
        "stats": {
            "courses": count(Course.id, Course.is_active.is_(True)),
            "exams": count(Exam.id, Exam.state == ExamState.PUBLISHED),
            "sessions": count(Slot.id),
            "students": count(User.id, User.role == Role.STUDENT, User.status == AccountStatus.ACTIVE),
            "results": count(Result.id, Result.published_at.is_not(None)),
        },
    }


@api_bp.get("/")
def index():
    """Machine-readable list of every endpoint, generated from the route table."""
    groups = {}
    for rule in sorted(current_app.url_map.iter_rules(), key=lambda r: r.rule):
        if not rule.endpoint.startswith("api."):
            continue
        view = current_app.view_functions[rule.endpoint]
        doc = inspect.getdoc(view) or ""
        path = rule.rule.replace("/api/v1", "") or "/"
        section = path.strip("/").split("/")[0] or "meta"
        if section in {"health", "meta", ""}:
            section = "meta"
        for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
            groups.setdefault(section, []).append({
                "method": method,
                "path": "/api/v1" + (path if path != "/" else "/"),
                "summary": doc.split("\n")[0],
                "details": "\n".join(doc.split("\n")[1:]).strip() or None,
                "access": getattr(view, "access", ["public"]),
            })
    order = ["auth", "dashboard", "users", "examiners", "courses", "exams", "criteria", "slots",
             "bookings", "grading", "me", "notifications", "activity", "meta"]
    sections = [{"name": name, "endpoints": groups[name]} for name in order if name in groups]
    sections += [{"name": n, "endpoints": e} for n, e in groups.items() if n not in order]
    return {
        "base_url": "/api/v1",
        "auth": "Send 'Authorization: Bearer <token>' from POST /api/v1/auth/login.",
        "sections": sections,
        "endpoint_count": sum(len(s["endpoints"]) for s in sections),
    }
