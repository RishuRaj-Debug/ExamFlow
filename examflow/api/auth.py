"""Sign up, sign in and self-service profile endpoints."""
import re

from flask import current_app
from flask_jwt_extended import create_access_token
from sqlalchemy import func, select

from ..errors import BadRequest, Conflict, Forbidden, NotFound, Unauthorized, ValidationError
from ..extensions import db
from ..models import AccountStatus, Role, User
from ..services.notify import notify_admins, record
from ..utils.clock import now
from ..utils.validation import Choice, Email, Schema, Str
from .common import api_bp, body
from .guards import auth_required, me
from .serializers import user_full


def password_problem(password: str) -> str | None:
    if len(password) < 8:
        return "Use at least 8 characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "Mix letters and at least one number."
    return None


class RegisterIn(Schema):
    full_name = Str(min_len=2, max_len=120)
    email = Email()
    password = Str(strip=False, max_len=128)
    role = Choice((Role.STUDENT, Role.EXAMINER))
    department = Str(required=False, max_len=120)
    phone = Str(required=False, max_len=32)

    @classmethod
    def check(cls, data, *, partial=False):
        errors = {}
        problem = password_problem(data["password"])
        if problem:
            errors["password"] = problem
        if data["role"] == Role.EXAMINER:
            if not data.get("department"):
                errors["department"] = "Examiners must name their department."
            if not data.get("phone"):
                errors["phone"] = "Examiners must share a contact number."
        if errors:
            raise ValidationError(errors)


class LoginIn(Schema):
    email = Email()
    password = Str(strip=False)


class ProfileIn(Schema):
    full_name = Str(min_len=2, max_len=120)
    email = Email()
    phone = Str(required=False, max_len=32)
    department = Str(required=False, max_len=120)
    bio = Str(required=False, max_len=600)


class PasswordIn(Schema):
    current_password = Str(strip=False)
    new_password = Str(strip=False, max_len=128)


def find_by_email(email: str):
    return db.session.scalar(select(User).where(func.lower(User.email) == email.lower()))


def ensure_can_sign_in(user: User):
    if user.status == AccountStatus.PENDING:
        raise Forbidden("Your examiner account is waiting for admin approval.", code="pending_approval")
    if user.status == AccountStatus.SUSPENDED:
        raise Forbidden("This account is suspended. Please contact the exam office.", code="suspended")


def session_payload(user: User) -> dict:
    token = create_access_token(identity=str(user.id), additional_claims={"role": user.role})
    user.last_login_at = now()
    db.session.commit()
    return {"token": token, "user": user_full(user)}


@api_bp.post("/auth/register")
def register():
    """Create a student account (signed in immediately) or an examiner application."""
    data = RegisterIn.load(body())
    if find_by_email(data["email"]):
        raise Conflict("An account with this email already exists.",
                       fields={"email": "This email is already registered."})

    is_examiner = data["role"] == Role.EXAMINER
    user = User(
        full_name=data["full_name"],
        email=data["email"],
        role=data["role"],
        department=data.get("department"),
        phone=data.get("phone"),
        status=AccountStatus.PENDING if is_examiner else AccountStatus.ACTIVE,
    )
    user.set_password(data["password"])
    db.session.add(user)
    db.session.flush()

    if is_examiner:
        notify_admins(
            "Examiner awaiting approval",
            f"{user.full_name} ({user.department}) applied for an examiner account.",
            link="/admin/users?status=pending",
            tone="warning",
        )
        record(user, "user.applied", f"{user.full_name} applied to become an examiner")
        db.session.commit()
        return {
            "pending": True,
            "message": "Application received! You can sign in once an administrator approves it.",
        }, 201

    record(user, "user.registered", f"{user.full_name} joined as a student")
    return {"pending": False, **session_payload(user)}, 201


@api_bp.post("/auth/login")
def login():
    """Exchange email + password for a bearer token."""
    data = LoginIn.load(body())
    user = find_by_email(data["email"])
    if user is None or not user.check_password(data["password"]):
        raise Unauthorized("That email and password combination didn't work.", code="bad_credentials")
    ensure_can_sign_in(user)
    return session_payload(user)


@api_bp.post("/auth/demo")
def demo_login():
    """Sign in as a built-in demo account (only when DEMO_MODE is on)."""
    if not current_app.config.get("DEMO_MODE"):
        raise NotFound("Demo mode is turned off.")
    role = body().get("role")
    email = current_app.config["DEMO_ACCOUNTS"].get(role)
    if not email:
        raise BadRequest("Pick admin, examiner or student.")
    user = find_by_email(email)
    if user is None:
        raise NotFound("Demo data isn't loaded. Run: flask --app run seed")
    ensure_can_sign_in(user)
    return session_payload(user)


@api_bp.get("/auth/me")
@auth_required()
def whoami():
    """The signed-in user's profile."""
    return user_full(me())


@api_bp.patch("/auth/me")
@auth_required()
def update_profile():
    """Update your name, email, phone, department or bio."""
    user = me()
    data = ProfileIn.load(body(), partial=True)
    if "email" in data and data["email"] != user.email:
        other = find_by_email(data["email"])
        if other and other.id != user.id:
            raise Conflict("That email is already in use.", fields={"email": "Already in use."})
    if user.role == Role.EXAMINER and "department" in data and not data["department"]:
        raise ValidationError({"department": "Examiners must keep a department on file."})
    for key, value in data.items():
        setattr(user, key, value)
    db.session.commit()
    return user_full(user)


@api_bp.post("/auth/me/password")
@auth_required()
def change_password():
    """Change your password (requires the current one)."""
    user = me()
    data = PasswordIn.load(body())
    if not user.check_password(data["current_password"]):
        raise ValidationError({"current_password": "That isn't your current password."})
    problem = password_problem(data["new_password"])
    if problem:
        raise ValidationError({"new_password": problem})
    user.set_password(data["new_password"])
    record(user, "user.password", f"{user.full_name} changed their password")
    db.session.commit()
    return {"ok": True}
