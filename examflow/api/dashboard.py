"""Role-specific dashboard summaries – one request per screen."""
from collections import Counter
from datetime import timedelta
from statistics import mean

from sqlalchemy import func, or_, select

from ..extensions import db
from ..models import (
    AccountStatus, Activity, Booking, BookingStatus, Course, Exam, ExamPhase, ExamState, Result, Role, Slot,
    User,
)
from ..services.grading import percentage
from ..utils.clock import iso, now
from .common import api_bp, arg_int
from .guards import auth_required, me
from .serializers import booking_out, exam_out, slot_out, user_brief, user_full


def activity_out(item: Activity):
    return {"id": item.id, "verb": item.verb, "summary": item.summary,
            "actor": user_brief(item.actor), "created_at": iso(item.created_at)}


def count(model_col, *conds):
    return db.session.scalar(select(func.count(model_col)).where(*conds))


@api_bp.get("/dashboard/admin")
@auth_required(Role.ADMIN)
def admin_dashboard():
    """Platform-wide KPIs, trends and pending work."""
    at = now()
    exams = db.session.scalars(select(Exam)).all()
    phases = Counter(e.phase(at) for e in exams)

    future_slots = db.session.scalars(
        select(Slot).join(Exam).where(Slot.starts_at > at, Exam.state == ExamState.PUBLISHED)
        .order_by(Slot.starts_at)
    ).all()

    start = (at - timedelta(days=13)).replace(hour=0, minute=0, second=0)
    created = db.session.scalars(select(Booking.created_at).where(Booking.created_at >= start)).all()
    per_day = Counter(c.date() for c in created)
    trend = [{"date": (start + timedelta(days=i)).date().isoformat(),
              "count": per_day.get((start + timedelta(days=i)).date(), 0)} for i in range(14)]

    pending = db.session.scalars(
        select(User).where(User.status == AccountStatus.PENDING).order_by(User.created_at)
    ).all()
    activity = db.session.scalars(select(Activity).order_by(Activity.created_at.desc()).limit(8)).all()

    live = [e for e in exams if e.phase(at) == ExamPhase.BOOKING]
    top = sorted(live, key=lambda e: sum(s.seats_taken for s in e.slots), reverse=True)[:4]

    return {
        "kpis": {
            "students": count(User.id, User.role == Role.STUDENT),
            "examiners": count(User.id, User.role == Role.EXAMINER, User.status == AccountStatus.ACTIVE),
            "pending_examiners": len(pending),
            "courses": count(Course.id, Course.is_active.is_(True)),
            "exams": len(exams),
            "live_exams": len(live),
            "active_bookings": count(Booking.id, Booking.status == BookingStatus.CONFIRMED),
            "results_published": count(Result.id, Result.published_at.is_not(None)),
            "seat_capacity": sum(s.capacity for s in future_slots),
            "seats_booked": sum(s.seats_taken for s in future_slots),
        },
        "bookings_trend": trend,
        "phases": [{"phase": p, "count": phases.get(p, 0)} for p in ExamPhase.ALL if phases.get(p)],
        "pending_examiners": [user_full(u) for u in pending],
        "upcoming_sessions": [slot_out(s, at=at, with_exam=True) for s in future_slots[:6]],
        "live_exams": [exam_out(e, at=at) for e in top],
        "activity": [activity_out(a) for a in activity],
    }


@api_bp.get("/dashboard/examiner")
@auth_required(Role.EXAMINER)
def examiner_dashboard():
    """Your sessions, grading queue and assigned exams."""
    user, at = me(), now()
    exams = db.session.scalars(
        select(Exam).where(Exam.examiner_id == user.id, Exam.state != ExamState.ARCHIVED)
        .order_by(Exam.booking_opens_at.desc())
    ).all()
    upcoming = db.session.scalars(
        select(Slot).where(Slot.examiner_id == user.id, Slot.ends_at >= at).order_by(Slot.starts_at)
    ).all()
    started = db.session.scalars(
        select(Booking).join(Slot).join(Exam)
        .where(or_(Slot.examiner_id == user.id, Exam.examiner_id == user.id), Slot.starts_at <= at)
        .order_by(Slot.starts_at)
    ).all()
    to_grade = [b for b in started if b.status == BookingStatus.CONFIRMED and b.result is None]
    unpublished = [b for b in started if b.result is not None and not b.result.is_published]

    return {
        "kpis": {
            "exams": len(exams),
            "upcoming_sessions": len(upcoming),
            "students_booked": sum(s.seats_taken for s in upcoming),
            "to_grade": len(to_grade),
            "unpublished": len(unpublished),
        },
        "next_session": slot_out(upcoming[0], at=at, with_exam=True) if upcoming else None,
        "sessions": [slot_out(s, at=at, with_exam=True) for s in upcoming[:6]],
        "queue": [booking_out(b, viewer=user, at=at) for b in to_grade[:6]],
        "exams": [exam_out(e, at=at) for e in exams],
    }


@api_bp.get("/dashboard/student")
@auth_required(Role.STUDENT)
def student_dashboard():
    """Your next exam, bookings, results trend and open exams."""
    user, at = me(), now()
    bookings = sorted(user.bookings, key=lambda b: b.slot.starts_at)
    upcoming = [b for b in bookings if b.status == BookingStatus.CONFIRMED and not b.slot.has_ended(at)]
    published = [b for b in bookings if b.result is not None and b.result.is_published]
    pcts = [percentage(b.result.total_score, b.exam.total_marks) for b in published]

    booked_exam_ids = {b.slot.exam_id for b in bookings if b.status in BookingStatus.HOLDS_SEAT}
    open_exams = [
        e for e in db.session.scalars(
            select(Exam).join(Course).where(Exam.state == ExamState.PUBLISHED, Course.is_active.is_(True))
        )
        if e.booking_window_open(at) and e.id not in booked_exam_ids
    ]
    open_exams.sort(key=lambda e: e.booking_closes_at)

    return {
        "kpis": {
            "open_exams": len(open_exams),
            "upcoming": len(upcoming),
            "completed": len(published),
            "average": round(mean(pcts), 1) if pcts else None,
        },
        "next_booking": booking_out(upcoming[0], viewer=user, at=at) if upcoming else None,
        "upcoming": [booking_out(b, viewer=user, at=at) for b in upcoming[:5]],
        "results": [booking_out(b, viewer=user, at=at) for b in reversed(published[-4:])],
        "open_exams": [exam_out(e, viewer=user, at=at) for e in open_exams[:4]],
        "trend": [
            {"label": b.exam.course.code, "title": b.exam.title, "date": iso(b.slot.starts_at),
             "percentage": percentage(b.result.total_score, b.exam.total_marks)}
            for b in published[-8:]
        ],
    }


@api_bp.get("/activity")
@auth_required(Role.ADMIN)
def activity_feed():
    """The audit trail, newest first. ?limit= up to 200."""
    limit = arg_int("limit", 50, lo=1, hi=200)
    rows = db.session.scalars(select(Activity).order_by(Activity.created_at.desc()).limit(limit)).all()
    return {"items": [activity_out(a) for a in rows]}
