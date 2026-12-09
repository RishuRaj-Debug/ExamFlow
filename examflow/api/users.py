"""Account administration (admins only)."""
from flask import request
from sqlalchemy import func, or_, select

from ..errors import BadRequest, Conflict, ValidationError
from ..extensions import db
from ..models import AccountStatus, BookingStatus, Role, User
from ..services.grading import percentage
from ..services.notify import notify, record
from ..utils.validation import Choice, Email, Schema, Str
from .auth import find_by_email, password_problem
from .common import api_bp, arg_int, body, fetch
from .guards import auth_required, me
from .serializers import booking_out, exam_out, page_meta, user_full


class NewUserIn(Schema):
    full_name = Str(min_len=2, max_len=120)
    email = Email()
    password = Str(strip=False, max_len=128)
    role = Choice(Role.ALL)
    department = Str(required=False, max_len=120)
    phone = Str(required=False, max_len=32)

    @classmethod
    def check(cls, data, *, partial=False):
        problem = password_problem(data["password"])
        if problem:
            raise ValidationError({"password": problem})
        if data["role"] == Role.EXAMINER and not data.get("department"):
            raise ValidationError({"department": "Examiners need a department."})


def admin_row(user: User) -> dict:
    row = user_full(user)
    if user.role == Role.STUDENT:
        active = [b for b in user.bookings if b.status in BookingStatus.HOLDS_SEAT]
        published = [b.result for b in active if b.result and b.result.is_published]
        scores = [percentage(r.total_score, r.booking.exam.total_marks) for r in published]
        row["stats"] = {
            "bookings": len(active),
            "results": len(published),
            "average": round(sum(scores) / len(scores), 1) if scores else None,
        }
    elif user.role == Role.EXAMINER:
        row["stats"] = {"exams": len(user.assigned_exams), "sessions": len(user.slots)}
    else:
        row["stats"] = {}
    return row


@api_bp.get("/users")
@auth_required(Role.ADMIN)
def list_users():
    """Search accounts. Filters: q, role, status, page, per_page."""
    stmt = select(User).order_by(User.created_at.desc(), User.id.desc())
    role = request.args.get("role")
    status = request.args.get("status")
    q = request.args.get("q", "").strip().lower()
    if role in Role.ALL:
        stmt = stmt.where(User.role == role)
    if status in AccountStatus.ALL:
        stmt = stmt.where(User.status == status)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(
            func.lower(User.full_name).like(like),
            func.lower(User.email).like(like),
            func.lower(func.coalesce(User.department, "")).like(like),
        ))
    page = db.paginate(stmt, page=arg_int("page", 1, lo=1),
                       per_page=arg_int("per_page", 12, lo=1, hi=100), error_out=False)

    count = lambda *conds: db.session.scalar(select(func.count(User.id)).where(*conds))  # noqa: E731
    counts = {
        "all": count(),
        Role.STUDENT: count(User.role == Role.STUDENT),
        Role.EXAMINER: count(User.role == Role.EXAMINER),
        Role.ADMIN: count(User.role == Role.ADMIN),
        AccountStatus.PENDING: count(User.status == AccountStatus.PENDING),
        AccountStatus.SUSPENDED: count(User.status == AccountStatus.SUSPENDED),
    }
    return {"items": [admin_row(u) for u in page.items], "meta": page_meta(page), "counts": counts}


@api_bp.post("/users")
@auth_required(Role.ADMIN)
def create_user():
    """Create an active account for any role."""
    data = NewUserIn.load(body())
    if find_by_email(data["email"]):
        raise Conflict("An account with this email already exists.", fields={"email": "Already registered."})
    user = User(
        full_name=data["full_name"], email=data["email"], role=data["role"],
        department=data.get("department"), phone=data.get("phone"), status=AccountStatus.ACTIVE,
    )
    user.set_password(data["password"])
    db.session.add(user)
    record(me(), "user.created", f"{me().full_name} created {user.role} account for {user.full_name}")
    db.session.commit()
    return admin_row(user), 201


@api_bp.get("/users/<int:user_id>")
@auth_required(Role.ADMIN)
def user_detail(user_id):
    """One account with its recent bookings or assigned exams."""
    user = fetch(User, user_id, "User")
    data = admin_row(user)
    if user.role == Role.STUDENT:
        recent = sorted(user.bookings, key=lambda b: b.slot.starts_at, reverse=True)[:10]
        data["bookings"] = [booking_out(b, viewer=me()) for b in recent]
    elif user.role == Role.EXAMINER:
        data["exams"] = [exam_out(e) for e in user.assigned_exams]
    return data


def _set_status(user: User, status: str, verb: str):
    if user.id == me().id:
        raise BadRequest("You can't change the status of your own account.")
    if user.role == Role.ADMIN and status == AccountStatus.SUSPENDED:
        raise BadRequest("Administrator accounts can't be suspended here.")
    user.status = status
    record(me(), verb, f"{me().full_name} {verb.split('.')[1]} {user.full_name}")


@api_bp.post("/users/<int:user_id>/approve")
@auth_required(Role.ADMIN)
def approve_user(user_id):
    """Approve a pending examiner application."""
    user = fetch(User, user_id, "User")
    if user.status != AccountStatus.PENDING:
        raise Conflict("Only pending accounts can be approved.")
    _set_status(user, AccountStatus.ACTIVE, "user.approved")
    notify(user, "Welcome aboard!", "Your examiner account has been approved. You can now sign in.",
           link="/examiner", tone="success")
    db.session.commit()
    return admin_row(user)


@api_bp.post("/users/<int:user_id>/suspend")
@auth_required(Role.ADMIN)
def suspend_user(user_id):
    """Block an account from signing in."""
    user = fetch(User, user_id, "User")
    if user.status != AccountStatus.ACTIVE:
        raise Conflict("Only active accounts can be suspended.")
    _set_status(user, AccountStatus.SUSPENDED, "user.suspended")
    db.session.commit()
    return admin_row(user)


@api_bp.post("/users/<int:user_id>/reactivate")
@auth_required(Role.ADMIN)
def reactivate_user(user_id):
    """Restore a suspended account."""
    user = fetch(User, user_id, "User")
    if user.status != AccountStatus.SUSPENDED:
        raise Conflict("Only suspended accounts can be reactivated.")
    _set_status(user, AccountStatus.ACTIVE, "user.reactivated")
    notify(user, "Account reactivated", "Your account is active again.", tone="success")
    db.session.commit()
    return admin_row(user)


@api_bp.delete("/users/<int:user_id>")
@auth_required(Role.ADMIN)
def reject_application(user_id):
    """Reject (delete) a pending examiner application."""
    user = fetch(User, user_id, "User")
    if user.status != AccountStatus.PENDING:
        raise Conflict("Only pending applications can be rejected. Suspend active accounts instead.")
    record(me(), "user.rejected", f"{me().full_name} rejected the application from {user.full_name}")
    db.session.delete(user)
    db.session.commit()
    return {"ok": True}


@api_bp.get("/examiners")
@auth_required(Role.ADMIN)
def examiner_options():
    """Active examiners, for assignment pickers."""
    rows = db.session.scalars(
        select(User).where(User.role == Role.EXAMINER, User.status == AccountStatus.ACTIVE)
        .order_by(User.full_name)
    ).all()
    return {"items": [{"id": u.id, "full_name": u.full_name, "department": u.department,
                       "initials": u.initials, "exams": len(u.assigned_exams)} for u in rows]}
