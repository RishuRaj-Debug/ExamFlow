"""Booking, cancelling and moving seats between sessions."""
from datetime import datetime

from sqlalchemy import select

from ..errors import BadRequest, Conflict
from ..extensions import db
from ..models import Booking, BookingStatus, Role, Slot, User
from ..utils.clock import human, now
from .notify import notify, record


def active_booking_for(student_id: int, exam_id: int, *, exclude_id: int | None = None):
    stmt = (
        select(Booking)
        .join(Slot)
        .where(
            Booking.student_id == student_id,
            Slot.exam_id == exam_id,
            Booking.status.in_(BookingStatus.HOLDS_SEAT),
        )
    )
    if exclude_id:
        stmt = stmt.where(Booking.id != exclude_id)
    return db.session.scalars(stmt).first()


def assert_bookable(slot: Slot, at: datetime):
    exam = slot.exam
    if not exam.booking_window_open(at):
        raise Conflict("Booking for this exam isn't open right now.")
    if slot.has_started(at):
        raise Conflict("This session has already started.")
    if slot.seats_left <= 0:
        raise Conflict("This session is fully booked. Please choose another one.")


def student_can_change(booking: Booking, at: datetime) -> bool:
    """Students may cancel or move a booking while booking is open and before it starts."""
    return (
        booking.status == BookingStatus.CONFIRMED
        and booking.result is None
        and booking.exam.booking_window_open(at)
        and not booking.slot.has_started(at)
    )


def create_booking(student: User, slot: Slot) -> Booking:
    at = now()
    assert_bookable(slot, at)
    if active_booking_for(student.id, slot.exam_id):
        raise Conflict("You already hold a seat for this exam. Reschedule it instead.")

    booking = Booking(student=student, slot=slot)
    db.session.add(booking)
    db.session.flush()  # assigns the reference code

    exam = slot.exam
    notify(
        student,
        "Booking confirmed",
        f"{exam.title} · {human(slot.starts_at)}. Your reference is {booking.reference}.",
        link="/student/bookings",
        tone="success",
    )
    record(student, "booking.created", f"{student.full_name} booked {exam.title} ({booking.reference})")
    return booking


def cancel_booking(booking: Booking, actor: User, reason: str | None = None) -> Booking:
    if booking.status != BookingStatus.CONFIRMED:
        raise Conflict("Only confirmed bookings can be cancelled.")
    if booking.result is not None:
        raise Conflict("This booking has already been graded.")

    at = now()
    if actor.role == Role.STUDENT and not student_can_change(booking, at):
        raise Conflict("This booking can no longer be cancelled online. Please contact the exam office.")

    booking.status = BookingStatus.CANCELLED
    booking.cancelled_at = at
    booking.cancel_reason = reason

    exam = booking.exam
    if actor.id != booking.student_id:
        notify(
            booking.student,
            "Booking cancelled",
            f"Your seat for {exam.title} on {human(booking.slot.starts_at)} was cancelled by the exam office."
            + (f" Reason: {reason}" if reason else ""),
            link="/student/bookings",
            tone="warning",
        )
    record(actor, "booking.cancelled", f"{actor.full_name} cancelled {booking.reference} for {exam.title}")
    return booking


def move_booking(booking: Booking, target: Slot, actor: User) -> Booking:
    if booking.status != BookingStatus.CONFIRMED or booking.result is not None:
        raise Conflict("Only upcoming, ungraded bookings can be rescheduled.")
    if target.id == booking.slot_id:
        raise BadRequest("Pick a different session.")
    if target.exam_id != booking.slot.exam_id:
        raise BadRequest("The new session belongs to a different exam.")

    at = now()
    if actor.role == Role.STUDENT:
        if not student_can_change(booking, at):
            raise Conflict("This booking can no longer be rescheduled online.")
        assert_bookable(target, at)
    else:
        if target.has_started(at):
            raise Conflict("Pick a session that hasn't started yet.")
        if target.seats_left <= 0:
            raise Conflict("That session is already full.")

    previous = booking.slot
    booking.slot = target
    booking.reschedule_count += 1

    exam = target.exam
    if actor.id != booking.student_id:
        notify(
            booking.student,
            "Your session was moved",
            f"{exam.title} moved from {human(previous.starts_at)} to {human(target.starts_at)}.",
            link="/student/bookings",
            tone="warning",
        )
    else:
        notify(
            booking.student,
            "Booking rescheduled",
            f"{exam.title} is now on {human(target.starts_at)}.",
            link="/student/bookings",
            tone="success",
        )
    record(actor, "booking.moved", f"{actor.full_name} moved {booking.reference} to {human(target.starts_at)}")
    return booking
