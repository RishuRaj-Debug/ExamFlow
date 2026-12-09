"""Rubric-based scoring.

When an exam has a rubric, the total is the weighted average of each
criterion's score (as a fraction of its maximum), scaled to the exam's total
marks. Without a rubric the examiner types the total directly.
"""
from ..errors import Conflict, ValidationError
from ..extensions import db
from ..models import Booking, BookingStatus, CriterionScore, Exam, Result, User
from ..utils.clock import human, now
from .notify import notify, record

GRADE_BANDS = ((90, "A+"), (80, "A"), (70, "B"), (60, "C"), (50, "D"))


def percentage(score: float, total: int) -> float:
    return round(score / total * 100, 1) if total else 0.0


def letter_grade(pct: float, pass_pct: int) -> str:
    if pct < pass_pct:
        return "F"
    for floor, letter in GRADE_BANDS:
        if pct >= floor:
            return letter
    return "E"


def weighted_total(exam: Exam, scores: dict[int, float]) -> float:
    weights = exam.weight_total
    if not weights:
        return 0.0
    blended = sum((scores[c.id] / c.max_score) * c.weight for c in exam.criteria) / weights
    return round(blended * exam.total_marks, 2)


def save_result(booking: Booking, grader: User, payload: dict) -> Result:
    if booking.status not in (BookingStatus.CONFIRMED, BookingStatus.COMPLETED):
        raise Conflict("Only attended bookings can be graded.")
    if not booking.slot.has_started():
        raise Conflict("You can grade this booking once the session has started.")

    exam = booking.exam
    feedback = (payload.get("feedback") or "").strip() or None
    if feedback and len(feedback) > 4000:
        raise ValidationError({"feedback": "Feedback must be 4000 characters or fewer."})

    errors, scores, comments = {}, {}, {}
    if exam.criteria:
        submitted = {}
        for item in payload.get("scores") or []:
            if isinstance(item, dict) and "criterion_id" in item:
                submitted[int(item["criterion_id"])] = item
        for criterion in exam.criteria:
            key = f"criterion_{criterion.id}"
            item = submitted.get(criterion.id)
            if item is None or item.get("score") in (None, ""):
                errors[key] = "Score required."
                continue
            try:
                value = float(item["score"])
            except (TypeError, ValueError):
                errors[key] = "Must be a number."
                continue
            if not 0 <= value <= criterion.max_score:
                errors[key] = f"Must be between 0 and {criterion.max_score}."
                continue
            scores[criterion.id] = value
            comments[criterion.id] = (item.get("comment") or "").strip()[:400] or None
        if errors:
            raise ValidationError(errors)
        total = weighted_total(exam, scores)
    else:
        try:
            total = float(payload.get("total_score"))
        except (TypeError, ValueError):
            raise ValidationError({"total_score": "Enter the total score."}) from None
        if not 0 <= total <= exam.total_marks:
            raise ValidationError({"total_score": f"Must be between 0 and {exam.total_marks}."})

    result = booking.result
    if result is None:
        result = Result(booking=booking, total_score=total)
        db.session.add(result)
    result.total_score = total
    result.feedback = feedback
    result.graded_by = grader
    result.updated_at = now()

    existing = {s.criterion_id: s for s in result.scores}
    for criterion_id, value in scores.items():
        row = existing.get(criterion_id)
        if row is None:
            row = CriterionScore(criterion_id=criterion_id, score=value)
            result.scores.append(row)
        row.score = value
        row.comment = comments.get(criterion_id)

    booking.status = BookingStatus.COMPLETED
    record(grader, "result.saved", f"{grader.full_name} graded {booking.student.full_name} for {exam.title}")
    if result.is_published:
        notify(booking.student, "Result updated", f"Your result for {exam.title} was revised.",
               link="/student/results", tone="info")
    return result


def publish_results(results: list[Result], actor: User) -> int:
    count = 0
    stamp = now()
    for result in results:
        if result.is_published:
            continue
        result.published_at = stamp
        exam = result.booking.exam
        pct = percentage(result.total_score, exam.total_marks)
        notify(
            result.booking.student,
            "Result published",
            f"{exam.title}: {result.total_score:g}/{exam.total_marks} ({pct:g}%).",
            link="/student/results",
            tone="success",
        )
        count += 1
    if count:
        record(actor, "result.published", f"{actor.full_name} published {count} result(s) on {human(stamp)}")
    return count
