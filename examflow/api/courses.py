"""Course catalogue."""
from flask import request
from sqlalchemy import func, or_, select

from ..errors import Conflict
from ..extensions import db
from ..models import Course, Role
from ..services.notify import record
from ..utils.validation import Bool, Color, Int, Schema, Str
from .common import api_bp, body, fetch
from .guards import auth_required, me
from .serializers import course_out


class CourseIn(Schema):
    code = Str(min_len=2, max_len=20)
    title = Str(min_len=3, max_len=140)
    summary = Str(required=False, max_len=1000)
    credits = Int(required=False, min=1, max=20)
    is_active = Bool(default=True)
    accent = Color(default="#6366f1")


def _code_taken(code: str, ignore_id=None) -> bool:
    stmt = select(Course.id).where(func.upper(Course.code) == code.upper())
    if ignore_id:
        stmt = stmt.where(Course.id != ignore_id)
    return db.session.scalar(stmt) is not None


@api_bp.get("/courses")
@auth_required()
def list_courses():
    """All courses (students only see active ones). Filter with ?q=."""
    stmt = select(Course).order_by(Course.code)
    if me().role == Role.STUDENT:
        stmt = stmt.where(Course.is_active.is_(True))
    q = request.args.get("q", "").strip().lower()
    if q:
        stmt = stmt.where(or_(func.lower(Course.code).like(f"%{q}%"), func.lower(Course.title).like(f"%{q}%")))
    return {"items": [course_out(c) for c in db.session.scalars(stmt)]}


@api_bp.post("/courses")
@auth_required(Role.ADMIN)
def create_course():
    """Add a course."""
    data = CourseIn.load(body())
    data["code"] = data["code"].upper()
    if _code_taken(data["code"]):
        raise Conflict("That course code already exists.", fields={"code": "Already in use."})
    course = Course(**data)
    db.session.add(course)
    record(me(), "course.created", f"{me().full_name} added course {course.code}")
    db.session.commit()
    return course_out(course), 201


@api_bp.get("/courses/<int:course_id>")
@auth_required()
def course_detail(course_id):
    """One course."""
    return course_out(fetch(Course, course_id, "Course"))


@api_bp.patch("/courses/<int:course_id>")
@auth_required(Role.ADMIN)
def update_course(course_id):
    """Edit a course."""
    course = fetch(Course, course_id, "Course")
    data = CourseIn.load(body(), partial=True)
    if "code" in data:
        data["code"] = data["code"].upper()
        if _code_taken(data["code"], ignore_id=course.id):
            raise Conflict("That course code already exists.", fields={"code": "Already in use."})
    for key, value in data.items():
        setattr(course, key, value)
    db.session.commit()
    return course_out(course)


@api_bp.delete("/courses/<int:course_id>")
@auth_required(Role.ADMIN)
def delete_course(course_id):
    """Delete a course that has no exams."""
    course = fetch(Course, course_id, "Course")
    if course.exams:
        raise Conflict("This course still has exams. Archive it (set inactive) instead.")
    record(me(), "course.deleted", f"{me().full_name} deleted course {course.code}")
    db.session.delete(course)
    db.session.commit()
    return {"ok": True}
