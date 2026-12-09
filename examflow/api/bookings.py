"""Seat reservations."""
from flask import Response, request
from sqlalchemy import func, or_, select

from ..errors import Conflict, Forbidden, NotFound
from ..extensions import db
from ..models import Booking, BookingStatus, Exam, Role, Slot, User
from ..services import booking_rules
from ..services.notify import record
from ..utils.clock import now
from ..utils.exporting import booking_calendar
from ..utils.validation import Int, Schema, Str
from .common import api_bp, arg_int, body, fetch
from .guards import auth_required, me
from .serializers import booking_out, exam_out, page_meta


class BookIn(Schema):
    slot_id = Int(min=1)


class CancelIn(Schema):
    reason = Str(required=False, max_len=240)


def visible_booking(booking_id: int) -> Booking:
    """Load a booking the current user is allowed to see."""
    booking = fetch(Booking, booking_id, "Booking")
    user = me()
    if user.role == Role.STUDENT and booking.student_id != user.id:
        raise NotFound("Booking not found.")
    if user.role == Role.EXAMINER and booking.slot.examiner_id != user.id and booking.exam.examiner_id != user.id:
        raise NotFound("Booking not found.")
    return booking


@api_bp.get("/bookings")
@auth_required()
def list_bookings():
    """Bookings visible to you.

    Students: ?scope=upcoming|past|all. Staff: ?q=, ?status=, ?exam_id=, ?page=.
    """
    user, at = me(), now()
    stmt = select(Booking).join(Slot).join(Exam).join(User, Booking.student_id == User.id)

    if user.role == Role.STUDENT:
        stmt = stmt.where(Booking.student_id == user.id)
        scope = request.args.get("scope", "all")
        if scope == "upcoming":
            stmt = stmt.where(Slot.ends_at >= at, Booking.status == BookingStatus.CONFIRMED)
        elif scope == "past":
            stmt = stmt.where(or_(Slot.ends_at < at, Booking.status != BookingStatus.CONFIRMED))
        stmt = stmt.order_by(Slot.starts_at.desc())
        return {"items": [booking_out(b, viewer=user, at=at) for b in db.session.scalars(stmt)]}

    if user.role == Role.EXAMINER:
        stmt = stmt.where(or_(Slot.examiner_id == user.id, Exam.examiner_id == user.id))
    if request.args.get("status") in BookingStatus.ALL:
        stmt = stmt.where(Booking.status == request.args["status"])
    if request.args.get("exam_id", "").isdigit():
        stmt = stmt.where(Slot.exam_id == int(request.args["exam_id"]))
    q = request.args.get("q", "").strip().lower()
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(func.lower(User.full_name).like(like), func.lower(User.email).like(like),
                              func.lower(Booking.reference).like(like), func.lower(Exam.title).like(like)))
    stmt = stmt.order_by(Slot.starts_at.desc(), Booking.id.desc())
    page = db.paginate(stmt, page=arg_int("page", 1, lo=1),
                       per_page=arg_int("per_page", 15, lo=1, hi=100), error_out=False)
    return {"items": [booking_out(b, viewer=user, at=at) for b in page.items], "meta": page_meta(page)}


@api_bp.post("/bookings")
@auth_required(Role.STUDENT)
def create_booking():
    """Book a seat in a session."""
    data = BookIn.load(body())
    slot = fetch(Slot, data["slot_id"], "Session")
    booking = booking_rules.create_booking(me(), slot)
    db.session.commit()
    return booking_out(booking, viewer=me()), 201


@api_bp.get("/bookings/<int:booking_id>")
@auth_required()
def booking_detail(booking_id):
    """One booking, including the exam rubric for grading screens."""
    booking = visible_booking(booking_id)
    data = booking_out(booking, viewer=me())
    data["exam_detail"] = exam_out(booking.exam, detail=True)
    return data


@api_bp.post("/bookings/<int:booking_id>/cancel")
@auth_required(Role.STUDENT, Role.ADMIN)
def cancel_booking(booking_id):
    """Cancel a booking. Body: {"reason": "optional"}."""
    booking = visible_booking(booking_id)
    data = CancelIn.load(body())
    booking_rules.cancel_booking(booking, me(), data.get("reason"))
    db.session.commit()
    return booking_out(booking, viewer=me())


@api_bp.post("/bookings/<int:booking_id>/reschedule")
@auth_required(Role.STUDENT, Role.ADMIN)
def reschedule_booking(booking_id):
    """Move a booking to another session of the same exam. Body: {"slot_id": 12}."""
    booking = visible_booking(booking_id)
    data = BookIn.load(body())
    target = fetch(Slot, data["slot_id"], "Session")
    booking_rules.move_booking(booking, target, me())
    db.session.commit()
    return booking_out(booking, viewer=me())


@api_bp.post("/bookings/<int:booking_id>/attendance")
@auth_required(*Role.STAFF)
def mark_attendance(booking_id):
    """Mark a student absent or present. Body: {"present": false}."""
    booking = visible_booking(booking_id)
    user = me()
    if user.role == Role.EXAMINER and booking.slot.examiner_id != user.id:
        raise Forbidden("Only the session's examiner can record attendance.")
    if not booking.slot.has_started():
        raise Conflict("Attendance opens when the session starts.")
    if booking.result is not None:
        raise Conflict("This booking is already graded.")
    present = bool(body().get("present", True))
    if booking.status not in (BookingStatus.CONFIRMED, BookingStatus.ABSENT):
        raise Conflict("Attendance can't be changed for this booking.")
    booking.status = BookingStatus.CONFIRMED if present else BookingStatus.ABSENT
    record(user, "booking.attendance",
           f"{user.full_name} marked {booking.student.full_name} {'present' if present else 'absent'}")
    db.session.commit()
    return booking_out(booking, viewer=user)


@api_bp.get("/bookings/<int:booking_id>/calendar.ics")
@auth_required(Role.STUDENT)
def booking_ics(booking_id):
    """Download the session as an iCalendar file."""
    booking = visible_booking(booking_id)
    return Response(
        booking_calendar(booking),
        mimetype="text/calendar",
        headers={"Content-Disposition": f'attachment; filename="{booking.reference}.ics"'},
    )
