"""Exam sessions ("slots") – created by examiners, booked by students."""
from datetime import datetime, timedelta

from flask import request
from sqlalchemy import select

from ..errors import Conflict, Forbidden, ValidationError
from ..extensions import db
from ..models import Exam, ExamState, Role, Slot, User
from ..services.notify import record
from ..services.scheduling import find_overlap, plan_sessions
from ..utils.clock import human, now
from ..utils.validation import Date, DateTime, Int, Schema, Str, Time
from .common import api_bp, body, fetch
from .guards import auth_required, me
from .serializers import booking_out, slot_out


class SlotIn(Schema):
    exam_id = Int(min=1)
    starts_at = DateTime()
    ends_at = DateTime(required=False)
    capacity = Int(min=1, max=500)
    location = Str(required=False, max_len=160)
    notes = Str(required=False, max_len=500)
    examiner_id = Int(required=False, min=1)


class SlotPatch(Schema):
    starts_at = DateTime()
    ends_at = DateTime()
    capacity = Int(min=1, max=500)
    location = Str(required=False, max_len=160)
    notes = Str(required=False, max_len=500)


class BatchIn(Schema):
    exam_id = Int(min=1)
    day = Date()
    first_start = Time()
    last_end = Time()
    session_minutes = Int(required=False, min=5, max=600)
    gap_minutes = Int(min=0, max=120, default=0)
    capacity = Int(min=1, max=500)
    location = Str(required=False, max_len=160)


def can_manage_exam_slots(user: User, exam: Exam, at: datetime):
    """Admins can always add sessions to non-archived exams; examiners need the open window."""
    if exam.state == ExamState.ARCHIVED:
        raise Conflict("This exam is archived.")
    if user.role == Role.ADMIN:
        return
    if exam.examiner_id != user.id:
        raise Forbidden("You aren't the examiner for this exam.")
    if not exam.slot_window_open(at):
        raise Conflict(f"Session setup for this exam is closed. It runs "
                       f"{human(exam.slot_opens_at)} – {human(exam.slot_closes_at)}.")


def owned_slot(slot_id: int) -> Slot:
    slot = fetch(Slot, slot_id, "Session")
    user = me()
    if user.role == Role.EXAMINER and slot.examiner_id != user.id:
        raise Forbidden("This session belongs to another examiner.")
    return slot


def validate_times(exam: Exam, starts: datetime, ends: datetime, at: datetime):
    errors = {}
    if starts <= at:
        errors["starts_at"] = "Sessions must start in the future."
    if ends <= starts:
        errors["ends_at"] = "Must be after the start time."
    elif ends - starts < timedelta(minutes=exam.duration_minutes):
        errors["ends_at"] = f"Sessions must be at least {exam.duration_minutes} minutes long."
    if errors:
        raise ValidationError(errors)


@api_bp.get("/slots")
@auth_required(*Role.STAFF)
def list_slots():
    """Sessions for the schedule view. Filters: exam_id, scope=upcoming|past|all."""
    user, at = me(), now()
    stmt = select(Slot).order_by(Slot.starts_at)
    if user.role == Role.EXAMINER:
        stmt = stmt.where(Slot.examiner_id == user.id)
    if request.args.get("exam_id", "").isdigit():
        stmt = stmt.where(Slot.exam_id == int(request.args["exam_id"]))
    scope = request.args.get("scope", "upcoming")
    if scope == "upcoming":
        stmt = stmt.where(Slot.ends_at >= at)
    elif scope == "past":
        stmt = stmt.where(Slot.ends_at < at).order_by(None).order_by(Slot.starts_at.desc())
    return {"items": [slot_out(s, at=at, with_exam=True) for s in db.session.scalars(stmt)]}


@api_bp.post("/slots")
@auth_required(*Role.STAFF)
def create_slot():
    """Add one session. ends_at defaults to start + exam duration."""
    user, at = me(), now()
    data = SlotIn.load(body())
    exam = fetch(Exam, data["exam_id"], "Exam")
    can_manage_exam_slots(user, exam, at)

    examiner_id = user.id if user.role == Role.EXAMINER else (data.get("examiner_id") or exam.examiner_id)
    if examiner_id is None:
        raise ValidationError({"examiner_id": "Assign an examiner to the exam first."})
    examiner = fetch(User, examiner_id, "Examiner")
    if examiner.role != Role.EXAMINER:
        raise ValidationError({"examiner_id": "Choose an examiner."})

    starts = data["starts_at"]
    ends = data.get("ends_at") or starts + timedelta(minutes=exam.duration_minutes)
    validate_times(exam, starts, ends, at)
    clash = find_overlap(examiner.id, starts, ends)
    if clash:
        raise Conflict(f"Overlaps with another session at {human(clash.starts_at)}.")

    slot = Slot(exam=exam, examiner=examiner, starts_at=starts, ends_at=ends, capacity=data["capacity"],
                location=data.get("location"), notes=data.get("notes"))
    db.session.add(slot)
    record(user, "slot.created", f"{user.full_name} added a session for {exam.title} on {human(starts)}")
    db.session.commit()
    return slot_out(slot, at=at), 201


@api_bp.post("/slots/batch")
@auth_required(*Role.STAFF)
def create_slot_batch():
    """Generate back-to-back sessions across a time range on one day."""
    user, at = me(), now()
    data = BatchIn.load(body())
    exam = fetch(Exam, data["exam_id"], "Exam")
    can_manage_exam_slots(user, exam, at)
    examiner = user if user.role == Role.EXAMINER else exam.examiner
    if examiner is None:
        raise ValidationError({"exam_id": "Assign an examiner to the exam first."})

    length = data.get("session_minutes") or exam.duration_minutes
    if length < exam.duration_minutes:
        raise ValidationError({"session_minutes": f"Must be at least {exam.duration_minutes} minutes."})
    plan = plan_sessions(data["day"], data["first_start"], data["last_end"], length, data["gap_minutes"])
    if not plan:
        raise ValidationError({"last_end": "That range is too short for even one session."})

    created, skipped = [], 0
    for starts, ends in plan:
        if starts <= at or find_overlap(examiner.id, starts, ends):
            skipped += 1
            continue
        slot = Slot(exam=exam, examiner=examiner, starts_at=starts, ends_at=ends,
                    capacity=data["capacity"], location=data.get("location"))
        db.session.add(slot)
        db.session.flush()
        created.append(slot)
    if not created:
        raise Conflict("Every generated session was in the past or overlapped an existing one.")
    record(user, "slot.batch", f"{user.full_name} generated {len(created)} sessions for {exam.title}")
    db.session.commit()
    return {"created": [slot_out(s, at=at) for s in created], "skipped": skipped}, 201


@api_bp.patch("/slots/<int:slot_id>")
@auth_required(*Role.STAFF)
def update_slot(slot_id):
    """Edit a session. Times can only change while nobody is booked."""
    user, at = me(), now()
    slot = owned_slot(slot_id)
    exam = slot.exam
    data = SlotPatch.load(body(), partial=True)

    if "capacity" in data and data["capacity"] < slot.seats_taken:
        raise ValidationError({"capacity": f"{slot.seats_taken} students are already booked."})

    time_change = any(k in data and data[k] != getattr(slot, k) for k in ("starts_at", "ends_at"))
    if time_change:
        if slot.seats_taken:
            raise Conflict("Students are booked into this session. Move them before changing its time.")
        can_manage_exam_slots(user, exam, at)
        starts = data.get("starts_at", slot.starts_at)
        ends = data.get("ends_at", slot.ends_at)
        validate_times(exam, starts, ends, at)
        clash = find_overlap(slot.examiner_id, starts, ends, ignore_id=slot.id)
        if clash:
            raise Conflict(f"Overlaps with another session at {human(clash.starts_at)}.")

    for key, value in data.items():
        setattr(slot, key, value)
    db.session.commit()
    return slot_out(slot, at=at)


@api_bp.delete("/slots/<int:slot_id>")
@auth_required(*Role.STAFF)
def delete_slot(slot_id):
    """Delete a session that has never been booked."""
    slot = owned_slot(slot_id)
    if slot.bookings:
        raise Conflict("This session has booking history and can't be deleted.")
    record(me(), "slot.deleted", f"{me().full_name} removed a session for {slot.exam.title}")
    db.session.delete(slot)
    db.session.commit()
    return {"ok": True}


@api_bp.get("/slots/<int:slot_id>/roster")
@auth_required(*Role.STAFF)
def slot_roster(slot_id):
    """Students booked into a session."""
    slot = owned_slot(slot_id)
    at = now()
    rows = [booking_out(b, viewer=me(), at=at) for b in slot.bookings]
    rows.sort(key=lambda r: (r["status"] == "cancelled", r["student"]["full_name"]))
    return {"slot": slot_out(slot, at=at, with_exam=True), "items": rows}
