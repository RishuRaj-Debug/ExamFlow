"""File exports: CSV result sheets and iCalendar (.ics) invites."""
import csv
import io

from .clock import now


def _ics_text(value: str) -> str:
    return (value or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _ics_time(moment) -> str:
    return moment.strftime("%Y%m%dT%H%M%S")


def booking_calendar(booking) -> str:
    slot, exam = booking.slot, booking.exam
    description = (
        f"Booking reference: {booking.reference}\n"
        f"Course: {exam.course.code} {exam.course.title}\n"
        f"Examiner: {slot.examiner.full_name}"
    )
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//ExamFlow//Bookings//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{booking.reference}@examflow",
        f"DTSTAMP:{_ics_time(now())}",
        f"DTSTART:{_ics_time(slot.starts_at)}",
        f"DTEND:{_ics_time(slot.ends_at)}",
        f"SUMMARY:{_ics_text(exam.title)}",
        f"LOCATION:{_ics_text(slot.location or 'To be announced')}",
        f"DESCRIPTION:{_ics_text(description)}",
        "BEGIN:VALARM",
        "TRIGGER:-PT30M",
        "ACTION:DISPLAY",
        "DESCRIPTION:Exam starts in 30 minutes",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return "\r\n".join(lines) + "\r\n"


def csv_text(header: list[str], rows: list[list]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(header)
    writer.writerows(rows)
    return buffer.getvalue()
