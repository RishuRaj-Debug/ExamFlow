"""Turn models into JSON-ready dictionaries.

Kept separate from the models so each endpoint can decide how much detail
(and which private fields) a viewer gets.
"""
from ..models import BookingStatus, ExamKind, Role
from ..services.booking_rules import student_can_change
from ..services.grading import letter_grade, percentage
from ..utils.clock import iso, now


def user_brief(user):
    if user is None:
        return None
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "initials": user.initials,
        "department": user.department,
    }


def user_full(user):
    data = user_brief(user)
    data.update(
        status=user.status,
        phone=user.phone,
        bio=user.bio,
        created_at=iso(user.created_at),
        last_login_at=iso(user.last_login_at),
    )
    return data


def course_brief(course):
    return {"id": course.id, "code": course.code, "title": course.title, "accent": course.accent}


def course_out(course):
    data = course_brief(course)
    data.update(
        summary=course.summary,
        credits=course.credits,
        is_active=course.is_active,
        exam_count=len(course.exams),
        created_at=iso(course.created_at),
    )
    return data


def criterion_out(criterion):
    return {
        "id": criterion.id,
        "title": criterion.title,
        "max_score": criterion.max_score,
        "weight": criterion.weight,
        "guidance": criterion.guidance,
        "position": criterion.position,
    }


def exam_brief(exam, at=None):
    return {
        "id": exam.id,
        "title": exam.title,
        "kind": exam.kind,
        "kind_label": ExamKind.LABELS.get(exam.kind, exam.kind),
        "phase": exam.phase(at),
        "total_marks": exam.total_marks,
        "duration_minutes": exam.duration_minutes,
        "course": course_brief(exam.course),
    }


def exam_stats(exam):
    bookings = [b for s in exam.slots for b in s.bookings]
    active = [b for b in bookings if b.status in BookingStatus.HOLDS_SEAT]
    graded = [b for b in active if b.result is not None]
    return {
        "sessions": len(exam.slots),
        "capacity": sum(s.capacity for s in exam.slots),
        "booked": len(active),
        "absent": sum(1 for b in active if b.status == BookingStatus.ABSENT),
        "graded": len(graded),
        "published": sum(1 for b in graded if b.result.is_published),
    }


def exam_out(exam, *, viewer=None, at=None, detail=False):
    at = at or now()
    data = exam_brief(exam, at)
    data.update(
        examiner=user_brief(exam.examiner),
        pass_percentage=exam.pass_percentage,
        state=exam.state,
        slot_opens_at=iso(exam.slot_opens_at),
        slot_closes_at=iso(exam.slot_closes_at),
        booking_opens_at=iso(exam.booking_opens_at),
        booking_closes_at=iso(exam.booking_closes_at),
        criteria_count=len(exam.criteria),
        stats=exam_stats(exam),
    )
    if detail:
        data["instructions"] = exam.instructions
        data["criteria"] = [criterion_out(c) for c in exam.criteria]
        data["rubric_locked"] = any(b.result is not None for s in exam.slots for b in s.bookings)

    if viewer is not None and viewer.role == Role.STUDENT:
        future = [s for s in exam.slots if not s.has_started(at)]
        data["open_seats"] = sum(s.seats_left for s in future)
        data["bookable"] = exam.booking_window_open(at) and data["open_seats"] > 0
        mine = next(
            (b for s in exam.slots for b in s.bookings
             if b.student_id == viewer.id and b.status in BookingStatus.HOLDS_SEAT),
            None,
        )
        data["my_booking"] = booking_brief(mine, at) if mine else None
    return data


def slot_out(slot, *, at=None, with_exam=False):
    at = at or now()
    data = {
        "id": slot.id,
        "exam_id": slot.exam_id,
        "starts_at": iso(slot.starts_at),
        "ends_at": iso(slot.ends_at),
        "capacity": slot.capacity,
        "seats_taken": slot.seats_taken,
        "seats_left": slot.seats_left,
        "location": slot.location,
        "notes": slot.notes,
        "examiner": user_brief(slot.examiner),
        "has_started": slot.has_started(at),
        "has_ended": slot.has_ended(at),
    }
    if with_exam:
        data["exam"] = exam_brief(slot.exam, at)
    return data


def result_out(result, *, detail=False):
    exam = result.booking.exam
    pct = percentage(result.total_score, exam.total_marks)
    data = {
        "id": result.id,
        "total_score": result.total_score,
        "total_marks": exam.total_marks,
        "percentage": pct,
        "grade": letter_grade(pct, exam.pass_percentage),
        "passed": pct >= exam.pass_percentage,
        "published": result.is_published,
        "published_at": iso(result.published_at),
        "updated_at": iso(result.updated_at),
    }
    if detail:
        by_criterion = {s.criterion_id: s for s in result.scores}
        data["feedback"] = result.feedback
        data["graded_by"] = user_brief(result.graded_by)
        data["scores"] = [
            {
                **criterion_out(c),
                "criterion_id": c.id,
                "score": by_criterion[c.id].score if c.id in by_criterion else None,
                "comment": by_criterion[c.id].comment if c.id in by_criterion else None,
            }
            for c in exam.criteria
        ]
    return data


def booking_brief(booking, at=None):
    return {
        "id": booking.id,
        "reference": booking.reference,
        "status": booking.status,
        "slot_id": booking.slot_id,
        "starts_at": iso(booking.slot.starts_at),
        "ends_at": iso(booking.slot.ends_at),
    }


def booking_out(booking, *, viewer, at=None):
    at = at or now()
    data = {
        "id": booking.id,
        "reference": booking.reference,
        "status": booking.status,
        "created_at": iso(booking.created_at),
        "reschedule_count": booking.reschedule_count,
        "cancelled_at": iso(booking.cancelled_at),
        "cancel_reason": booking.cancel_reason,
        "slot": slot_out(booking.slot, at=at),
        "exam": exam_brief(booking.exam, at),
        "student": user_brief(booking.student),
        "result": None,
    }
    result = booking.result
    if result is not None and (viewer.role != Role.STUDENT or result.is_published):
        data["result"] = result_out(result)
    if viewer.role == Role.STUDENT:
        data["can_change"] = student_can_change(booking, at)
    else:
        data["needs_grading"] = (
            booking.status == BookingStatus.CONFIRMED and result is None and booking.slot.has_started(at)
        )
    return data


def page_meta(page):
    return {"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages}
