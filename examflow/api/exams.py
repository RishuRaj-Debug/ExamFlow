"""Exams, their marking rubric, analytics and exports."""
from statistics import mean, median

from flask import Response, request
from sqlalchemy import func, or_, select

from ..errors import BadRequest, Conflict, Forbidden, NotFound, ValidationError
from ..extensions import db
from ..models import (
    AccountStatus, BookingStatus, Course, Criterion, Exam, ExamKind, ExamPhase, ExamState, Role, User,
)
from ..services.grading import letter_grade, percentage, publish_results
from ..services.notify import notify, record
from ..utils.clock import iso, now
from ..utils.exporting import csv_text
from ..utils.validation import Choice, DateTime, Float, Int, Schema, Str
from .common import api_bp, body, fetch
from .guards import auth_required, me
from .serializers import booking_out, criterion_out, exam_out, slot_out


class ExamIn(Schema):
    course_id = Int(min=1)
    examiner_id = Int(required=False, min=1)
    title = Str(min_len=3, max_len=140)
    kind = Choice(ExamKind.ALL)
    instructions = Str(required=False, max_len=4000)
    duration_minutes = Int(min=5, max=600)
    total_marks = Int(min=1, max=1000)
    pass_percentage = Int(min=0, max=100, default=40)
    slot_opens_at = DateTime()
    slot_closes_at = DateTime()
    booking_opens_at = DateTime()
    booking_closes_at = DateTime()
    state = Choice(ExamState.ALL, default=ExamState.DRAFT)


class CriterionIn(Schema):
    title = Str(min_len=2, max_len=120)
    max_score = Int(min=1, max=1000)
    weight = Float(min=0.01, max=100, default=1.0)
    guidance = Str(required=False, max_len=1000)


# ---------------------------------------------------------------- helpers
def load_exam_for(user: User, exam_id: int) -> Exam:
    exam = fetch(Exam, exam_id, "Exam")
    if user.role == Role.EXAMINER and exam.examiner_id != user.id:
        raise NotFound("Exam not found.")
    if user.role == Role.STUDENT and exam.state != ExamState.PUBLISHED:
        raise NotFound("Exam not found.")
    return exam


def require_staff_for(user: User, exam: Exam):
    if user.role == Role.ADMIN or (user.role == Role.EXAMINER and exam.examiner_id == user.id):
        return
    raise Forbidden()


def check_windows(exam: Exam):
    errors = {}
    if exam.slot_closes_at <= exam.slot_opens_at:
        errors["slot_closes_at"] = "Must be after session setup opens."
    if exam.booking_closes_at <= exam.booking_opens_at:
        errors["booking_closes_at"] = "Must be after booking opens."
    if exam.booking_opens_at < exam.slot_opens_at:
        errors["booking_opens_at"] = "Booking can't open before session setup starts."
    if exam.booking_closes_at < exam.slot_closes_at and "booking_closes_at" not in errors:
        errors["booking_closes_at"] = "Booking must stay open until session setup closes."
    if errors:
        raise ValidationError(errors)


def resolve_examiner(examiner_id):
    if examiner_id is None:
        return None
    user = db.session.get(User, examiner_id)
    if user is None or user.role != Role.EXAMINER or user.status != AccountStatus.ACTIVE:
        raise ValidationError({"examiner_id": "Choose an active examiner."})
    return user


def rubric_locked(exam: Exam) -> bool:
    return any(b.result is not None for s in exam.slots for b in s.bookings)


def graded_bookings(exam: Exam):
    return [b for s in exam.slots for b in s.bookings
            if b.result is not None and b.status == BookingStatus.COMPLETED]


# ---------------------------------------------------------------- exams
@api_bp.get("/exams")
@auth_required()
def list_exams():
    """Exams visible to you. Filters: q, course_id, kind, phase (comma list), state."""
    user, at = me(), now()
    stmt = select(Exam).join(Course).order_by(Exam.booking_opens_at.desc(), Exam.id.desc())
    if user.role == Role.EXAMINER:
        stmt = stmt.where(Exam.examiner_id == user.id)
    elif user.role == Role.STUDENT:
        stmt = stmt.where(Exam.state == ExamState.PUBLISHED, Course.is_active.is_(True))

    q = request.args.get("q", "").strip().lower()
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(func.lower(Exam.title).like(like), func.lower(Course.code).like(like),
                              func.lower(Course.title).like(like)))
    if request.args.get("course_id", "").isdigit():
        stmt = stmt.where(Exam.course_id == int(request.args["course_id"]))
    if request.args.get("kind") in ExamKind.ALL:
        stmt = stmt.where(Exam.kind == request.args["kind"])
    if request.args.get("state") in ExamState.ALL and user.role != Role.STUDENT:
        stmt = stmt.where(Exam.state == request.args["state"])

    rows = [exam_out(e, viewer=user, at=at) for e in db.session.scalars(stmt)]
    phases = {p for p in request.args.get("phase", "").split(",") if p in ExamPhase.ALL}
    if phases:
        rows = [r for r in rows if r["phase"] in phases]
    return {"items": rows}


@api_bp.post("/exams")
@auth_required(Role.ADMIN)
def create_exam():
    """Create an exam (starts as a draft unless state=published)."""
    data = ExamIn.load(body())
    fetch(Course, data["course_id"], "Course")
    examiner = resolve_examiner(data.pop("examiner_id", None))
    exam = Exam(**data, examiner=examiner)
    check_windows(exam)
    if exam.state == ExamState.PUBLISHED and examiner is None:
        raise ValidationError({"examiner_id": "Assign an examiner before publishing."})
    db.session.add(exam)
    if examiner:
        notify(examiner, "New exam assigned", f"You're the examiner for {exam.title}.",
               link="/examiner/exams", tone="info")
    record(me(), "exam.created", f"{me().full_name} created {exam.title}")
    db.session.commit()
    return exam_out(exam, detail=True), 201


@api_bp.get("/exams/<int:exam_id>")
@auth_required()
def exam_detail(exam_id):
    """One exam with its rubric."""
    user = me()
    exam = load_exam_for(user, exam_id)
    return exam_out(exam, viewer=user, detail=True)


@api_bp.patch("/exams/<int:exam_id>")
@auth_required(Role.ADMIN)
def update_exam(exam_id):
    """Edit an exam, assign an examiner, or change its state."""
    exam = fetch(Exam, exam_id, "Exam")
    data = ExamIn.load(body(), partial=True)
    if "course_id" in data:
        fetch(Course, data["course_id"], "Course")
    previous_examiner = exam.examiner
    if "examiner_id" in data:
        exam.examiner = resolve_examiner(data.pop("examiner_id"))
    if "total_marks" in data and data["total_marks"] != exam.total_marks and rubric_locked(exam):
        raise Conflict("Total marks can't change after grading has started.")
    for key, value in data.items():
        setattr(exam, key, value)
    check_windows(exam)
    if exam.state == ExamState.PUBLISHED and exam.examiner is None:
        raise ValidationError({"examiner_id": "Assign an examiner before publishing."})

    if exam.examiner is not None and exam.examiner is not previous_examiner:
        notify(exam.examiner, "New exam assigned", f"You're the examiner for {exam.title}.",
               link="/examiner/exams", tone="info")
    record(me(), "exam.updated", f"{me().full_name} updated {exam.title}")
    db.session.commit()
    return exam_out(exam, detail=True)


@api_bp.delete("/exams/<int:exam_id>")
@auth_required(Role.ADMIN)
def delete_exam(exam_id):
    """Delete an exam that has no sessions yet."""
    exam = fetch(Exam, exam_id, "Exam")
    if exam.slots:
        raise Conflict("This exam already has sessions. Archive it instead.")
    record(me(), "exam.deleted", f"{me().full_name} deleted {exam.title}")
    db.session.delete(exam)
    db.session.commit()
    return {"ok": True}


# ---------------------------------------------------------------- rubric
@api_bp.post("/exams/<int:exam_id>/criteria")
@auth_required(*Role.STAFF)
def add_criterion(exam_id):
    """Add a rubric criterion."""
    exam = load_exam_for(me(), exam_id)
    require_staff_for(me(), exam)
    if rubric_locked(exam):
        raise Conflict("The rubric is locked because grading has started.")
    data = CriterionIn.load(body())
    criterion = Criterion(**data, position=len(exam.criteria))
    exam.criteria.append(criterion)
    db.session.commit()
    return criterion_out(criterion), 201


@api_bp.patch("/criteria/<int:criterion_id>")
@auth_required(*Role.STAFF)
def update_criterion(criterion_id):
    """Edit a rubric criterion (score/weight are locked once grading starts)."""
    criterion = fetch(Criterion, criterion_id, "Criterion")
    require_staff_for(me(), criterion.exam)
    data = CriterionIn.load(body(), partial=True)
    if rubric_locked(criterion.exam):
        changed = [k for k in ("max_score", "weight") if k in data and data[k] != getattr(criterion, k)]
        if changed:
            raise Conflict("Scores and weights are locked because grading has started.")
    for key, value in data.items():
        setattr(criterion, key, value)
    db.session.commit()
    return criterion_out(criterion)


@api_bp.delete("/criteria/<int:criterion_id>")
@auth_required(*Role.STAFF)
def delete_criterion(criterion_id):
    """Remove a rubric criterion."""
    criterion = fetch(Criterion, criterion_id, "Criterion")
    exam = criterion.exam
    require_staff_for(me(), exam)
    if rubric_locked(exam):
        raise Conflict("The rubric is locked because grading has started.")
    exam.criteria.remove(criterion)
    for index, item in enumerate(exam.criteria):
        item.position = index
    db.session.commit()
    return {"ok": True}


@api_bp.put("/exams/<int:exam_id>/criteria/order")
@auth_required(*Role.STAFF)
def reorder_criteria(exam_id):
    """Reorder the rubric. Body: {"ids": [3, 1, 2]}."""
    exam = load_exam_for(me(), exam_id)
    require_staff_for(me(), exam)
    ids = body().get("ids") or []
    lookup = {c.id: c for c in exam.criteria}
    if sorted(ids) != sorted(lookup):
        raise BadRequest("Send every criterion id exactly once.")
    for index, cid in enumerate(ids):
        lookup[cid].position = index
    db.session.commit()
    db.session.refresh(exam)
    return {"items": [criterion_out(c) for c in exam.criteria]}


# ---------------------------------------------------------------- sessions & roster
@api_bp.get("/exams/<int:exam_id>/slots")
@auth_required()
def exam_slots(exam_id):
    """Sessions for an exam. Students only get sessions that haven't started."""
    user, at = me(), now()
    exam = load_exam_for(user, exam_id)
    slots = exam.slots
    if user.role == Role.STUDENT:
        slots = [s for s in slots if not s.has_started(at)]
    items = []
    for slot in slots:
        row = slot_out(slot, at=at)
        if user.role == Role.STUDENT:
            row["is_mine"] = any(b.student_id == user.id and b.is_active for b in slot.bookings)
        items.append(row)
    return {"items": items}


@api_bp.get("/exams/<int:exam_id>/roster")
@auth_required(*Role.STAFF)
def exam_roster(exam_id):
    """Every booking for the exam with grading status. Add ?include_cancelled=1 for all."""
    user = me()
    exam = load_exam_for(user, exam_id)
    include_cancelled = request.args.get("include_cancelled") == "1"
    at = now()
    rows = [
        booking_out(b, viewer=user, at=at)
        for s in exam.slots for b in s.bookings
        if include_cancelled or b.status != BookingStatus.CANCELLED
    ]
    rows.sort(key=lambda r: (r["slot"]["starts_at"], r["student"]["full_name"]))
    return {"items": rows}


# ---------------------------------------------------------------- results
@api_bp.get("/exams/<int:exam_id>/analytics")
@auth_required(*Role.STAFF)
def exam_analytics(exam_id):
    """Score distribution, averages and per-criterion performance."""
    exam = load_exam_for(me(), exam_id)
    graded = graded_bookings(exam)
    pcts = [percentage(b.result.total_score, exam.total_marks) for b in graded]

    buckets = [0] * 10
    for value in pcts:
        buckets[min(int(value // 10), 9)] += 1
    distribution = [
        {"label": f"{i * 10}-{i * 10 + 9}" if i < 9 else "90-100", "count": buckets[i]} for i in range(10)
    ]

    grades = {}
    for value in pcts:
        letter = letter_grade(value, exam.pass_percentage)
        grades[letter] = grades.get(letter, 0) + 1

    criteria = []
    for criterion in exam.criteria:
        values = [s.score / criterion.max_score * 100 for b in graded for s in b.result.scores
                  if s.criterion_id == criterion.id]
        criteria.append({"id": criterion.id, "title": criterion.title,
                         "average": round(mean(values), 1) if values else None})

    return {
        "count": len(pcts),
        "average": round(mean(pcts), 1) if pcts else None,
        "median": round(median(pcts), 1) if pcts else None,
        "highest": max(pcts) if pcts else None,
        "lowest": min(pcts) if pcts else None,
        "pass_rate": round(sum(p >= exam.pass_percentage for p in pcts) / len(pcts) * 100, 1) if pcts else None,
        "distribution": distribution,
        "grades": grades,
        "criteria": criteria,
    }


@api_bp.post("/exams/<int:exam_id>/results/publish")
@auth_required(*Role.STAFF)
def publish_exam_results(exam_id):
    """Publish every graded-but-unpublished result for this exam."""
    exam = load_exam_for(me(), exam_id)
    require_staff_for(me(), exam)
    count = publish_results([b.result for b in graded_bookings(exam)], me())
    db.session.commit()
    return {"published": count}


@api_bp.get("/exams/<int:exam_id>/results.csv")
@auth_required(*Role.STAFF)
def export_results(exam_id):
    """Download the result sheet as CSV."""
    exam = load_exam_for(me(), exam_id)
    header = ["Reference", "Student", "Email", "Session", "Status", "Score", "Out of",
              "Percentage", "Grade", "Published"]
    rows = []
    for slot in exam.slots:
        for b in slot.bookings:
            if b.status == BookingStatus.CANCELLED:
                continue
            r = b.result
            pct = percentage(r.total_score, exam.total_marks) if r else ""
            rows.append([
                b.reference, b.student.full_name, b.student.email, iso(slot.starts_at).replace("T", " "),
                b.status, r.total_score if r else "", exam.total_marks, pct,
                letter_grade(pct, exam.pass_percentage) if r else "",
                "yes" if r and r.is_published else "no",
            ])
    filename = f"{exam.course.code}-{exam.id}-results.csv".lower()
    return Response(csv_text(header, rows), mimetype="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})
