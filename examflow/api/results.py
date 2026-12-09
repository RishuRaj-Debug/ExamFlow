"""Grading and result publishing."""
from statistics import mean

from sqlalchemy import or_, select

from ..errors import Forbidden, NotFound
from ..extensions import db
from ..models import Booking, BookingStatus, Exam, Result, Role, Slot
from ..services.grading import percentage, publish_results, save_result
from ..utils.clock import now
from .bookings import visible_booking
from .common import api_bp, body
from .guards import auth_required, me
from .serializers import booking_out, course_brief, exam_brief, result_out


def require_grader(booking: Booking):
    user = me()
    if user.role == Role.ADMIN:
        return
    if user.role == Role.EXAMINER and (booking.slot.examiner_id == user.id or booking.exam.examiner_id == user.id):
        return
    raise Forbidden("Only the exam's examiner can grade this booking.")


@api_bp.get("/bookings/<int:booking_id>/result")
@auth_required()
def get_result(booking_id):
    """The result for a booking with a per-criterion breakdown."""
    booking = visible_booking(booking_id)
    result = booking.result
    if result is None or (me().role == Role.STUDENT and not result.is_published):
        raise NotFound("No result yet.")
    return result_out(result, detail=True)


@api_bp.put("/bookings/<int:booking_id>/result")
@auth_required(*Role.STAFF)
def put_result(booking_id):
    """Create or update a grade.

    Body: {"scores": [{"criterion_id": 1, "score": 8, "comment": "..."}], "feedback": "..."}
    or {"total_score": 72} when the exam has no rubric.
    """
    booking = visible_booking(booking_id)
    require_grader(booking)
    result = save_result(booking, me(), body())
    db.session.commit()
    return result_out(result, detail=True)


@api_bp.post("/bookings/<int:booking_id>/result/publish")
@auth_required(*Role.STAFF)
def publish_result(booking_id):
    """Release a saved grade to the student."""
    booking = visible_booking(booking_id)
    require_grader(booking)
    if booking.result is None:
        raise NotFound("Save a grade before publishing it.")
    publish_results([booking.result], me())
    db.session.commit()
    return result_out(booking.result, detail=True)


@api_bp.get("/grading/queue")
@auth_required(*Role.STAFF)
def grading_queue():
    """Bookings waiting for a grade, graded-but-unpublished, and recently published."""
    user, at = me(), now()
    stmt = select(Booking).join(Slot).join(Exam).where(Slot.starts_at <= at)
    if user.role == Role.EXAMINER:
        stmt = stmt.where(or_(Slot.examiner_id == user.id, Exam.examiner_id == user.id))
    stmt = stmt.order_by(Slot.starts_at.desc())

    to_grade, unpublished, published = [], [], []
    for booking in db.session.scalars(stmt):
        if booking.status == BookingStatus.CONFIRMED and booking.result is None:
            to_grade.append(booking)
        elif booking.result is not None and not booking.result.is_published:
            unpublished.append(booking)
        elif booking.result is not None:
            published.append(booking)
    published.sort(key=lambda b: b.result.published_at, reverse=True)

    def rows(items):
        return [booking_out(b, viewer=user, at=at) for b in items]

    return {"to_grade": rows(to_grade), "unpublished": rows(unpublished), "published": rows(published[:25])}


@api_bp.get("/me/results")
@auth_required(Role.STUDENT)
def my_results():
    """Your published results with class averages for comparison."""
    user = me()
    stmt = (
        select(Result).join(Booking).join(Slot)
        .where(Booking.student_id == user.id, Result.published_at.is_not(None))
        .order_by(Slot.starts_at.desc())
    )
    items, pcts = [], []
    for result in db.session.scalars(stmt):
        booking = result.booking
        exam = booking.exam
        peers = [
            percentage(b.result.total_score, exam.total_marks)
            for s in exam.slots for b in s.bookings
            if b.result is not None and b.result.is_published
        ]
        row = result_out(result, detail=True)
        pcts.append(row["percentage"])
        items.append({
            "booking_id": booking.id,
            "reference": booking.reference,
            "session_at": booking.slot.starts_at.isoformat(timespec="minutes"),
            "exam": exam_brief(exam),
            "course": course_brief(exam.course),
            "class_average": round(mean(peers), 1) if peers else None,
            "result": row,
        })
    summary = {
        "count": len(pcts),
        "average": round(mean(pcts), 1) if pcts else None,
        "best": max(pcts) if pcts else None,
        "passed": sum(1 for i in items if i["result"]["passed"]),
    }
    return {"summary": summary, "items": items}
