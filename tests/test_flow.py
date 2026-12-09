"""End-to-end: rubric → sessions → booking → grading → publishing."""
from datetime import timedelta

from examflow.extensions import db
from examflow.models import Slot
from examflow.utils.clock import now

from .conftest import iso


def add_session(api, exam_id, as_="examiner", hours=24, capacity=2):
    start = now() + timedelta(hours=hours)
    res = api.post("/slots", {"exam_id": exam_id, "starts_at": iso(start), "capacity": capacity,
                              "location": "Room 1"}, as_=as_)
    assert res.status_code == 201, res.get_json()
    return res.get_json()


def test_examiner_builds_rubric(api, open_exam):
    exam_id = open_exam["id"]
    for title, max_score, weight in [("Concepts", 10, 2), ("Communication", 10, 1)]:
        res = api.post(f"/exams/{exam_id}/criteria", {"title": title, "max_score": max_score, "weight": weight}, as_="examiner")
        assert res.status_code == 201, res.get_json()

    criteria = api.get(f"/exams/{exam_id}", as_="examiner").get_json()["criteria"]
    assert [c["title"] for c in criteria] == ["Concepts", "Communication"]

    reordered = api.put(f"/exams/{exam_id}/criteria/order", {"ids": [c["id"] for c in reversed(criteria)]}, as_="examiner")
    assert reordered.status_code == 200
    assert [c["title"] for c in reordered.get_json()["items"]] == ["Communication", "Concepts"]

    # Another examiner may not touch it.
    assert api.post(f"/exams/{exam_id}/criteria", {"title": "Nope", "max_score": 5}, as_="other_examiner").status_code in (403, 404)


def test_batch_sessions_and_overlap_detection(api, open_exam):
    day = (now() + timedelta(days=2)).date().isoformat()
    res = api.post("/slots/batch", {"exam_id": open_exam["id"], "day": day, "first_start": "09:00",
                                    "last_end": "11:00", "capacity": 3, "location": "Lab"}, as_="examiner")
    assert res.status_code == 201, res.get_json()
    assert len(res.get_json()["created"]) == 4  # four 30-minute sessions
    assert res.get_json()["skipped"] == 0

    clash = api.post("/slots", {"exam_id": open_exam["id"], "starts_at": f"{day}T09:15", "capacity": 2}, as_="examiner")
    assert clash.status_code == 409


def test_booking_rules(api, world, open_exam):
    slot = add_session(api, open_exam["id"], capacity=1)
    spare = add_session(api, open_exam["id"], hours=30, capacity=3)

    booked = api.post("/bookings", {"slot_id": slot["id"]}, as_="student")
    assert booked.status_code == 201, booked.get_json()
    booking = booked.get_json()
    assert booking["reference"].startswith("EF-") and booking["can_change"] is True

    # One active booking per exam, and full sessions are refused.
    assert api.post("/bookings", {"slot_id": spare["id"]}, as_="student").status_code == 409
    assert api.post("/bookings", {"slot_id": slot["id"]}, as_="student2").status_code == 409

    # Reschedule frees the original seat.
    moved = api.post(f"/bookings/{booking['id']}/reschedule", {"slot_id": spare["id"]}, as_="student")
    assert moved.status_code == 200 and moved.get_json()["reschedule_count"] == 1
    assert api.post("/bookings", {"slot_id": slot["id"]}, as_="student2").status_code == 201

    # Students only see their own bookings.
    assert api.get(f"/bookings/{booking['id']}", as_="student2").status_code in (403, 404)

    # Calendar export.
    ics = api.get(f"/bookings/{booking['id']}/calendar.ics", as_="student")
    assert ics.status_code == 200 and b"BEGIN:VCALENDAR" in ics.data

    cancelled = api.post(f"/bookings/{booking['id']}/cancel", {"reason": "Clash"}, as_="student")
    assert cancelled.status_code == 200 and cancelled.get_json()["status"] == "cancelled"
    assert api.post("/bookings", {"slot_id": spare["id"]}, as_="student").status_code == 201


def test_grading_and_publishing(api, world, open_exam):
    exam_id = open_exam["id"]
    c1 = api.post(f"/exams/{exam_id}/criteria", {"title": "Concepts", "max_score": 10, "weight": 3}, as_="examiner").get_json()
    c2 = api.post(f"/exams/{exam_id}/criteria", {"title": "Clarity", "max_score": 20, "weight": 1}, as_="examiner").get_json()
    slot = add_session(api, exam_id)
    booking = api.post("/bookings", {"slot_id": slot["id"]}, as_="student").get_json()

    early = api.put(f"/bookings/{booking['id']}/result", {"scores": []}, as_="examiner")
    assert early.status_code == 409  # session hasn't happened yet

    # Pretend the session took place an hour ago.
    row = db.session.get(Slot, slot["id"])
    row.starts_at, row.ends_at = now() - timedelta(hours=2), now() - timedelta(hours=1)
    db.session.commit()

    queue = api.get("/grading/queue", as_="examiner").get_json()
    assert [b["id"] for b in queue["to_grade"]] == [booking["id"]]

    missing = api.put(f"/bookings/{booking['id']}/result", {"scores": [{"criterion_id": c1["id"], "score": 8}]}, as_="examiner")
    assert missing.status_code == 422 and f"criterion_{c2['id']}" in missing.get_json()["error"]["fields"]

    saved = api.put(f"/bookings/{booking['id']}/result", {
        "scores": [{"criterion_id": c1["id"], "score": 8}, {"criterion_id": c2["id"], "score": 10, "comment": "Rushed"}],
        "feedback": "Solid understanding.",
    }, as_="examiner")
    assert saved.status_code == 200, saved.get_json()
    result = saved.get_json()
    # (8/10 * 3 + 10/20 * 1) / 4 = 0.725 → 36.25 of 50 marks
    assert result["total_score"] == 36.25
    assert result["percentage"] == 72.5 and result["grade"] == "B" and result["published"] is False

    # Students can't see a draft grade.
    assert api.get(f"/bookings/{booking['id']}/result", as_="student").status_code == 404
    assert api.get("/me/results", as_="student").get_json()["items"] == []

    # Other examiners can't grade it.
    assert api.post(f"/bookings/{booking['id']}/result/publish", as_="other_examiner").status_code in (403, 404)

    published = api.post(f"/bookings/{booking['id']}/result/publish", as_="examiner")
    assert published.status_code == 200 and published.get_json()["published"] is True

    mine = api.get("/me/results", as_="student").get_json()
    assert mine["summary"]["count"] == 1 and mine["items"][0]["result"]["grade"] == "B"
    assert mine["items"][0]["result"]["feedback"] == "Solid understanding."

    notes = api.get("/notifications", as_="student").get_json()
    assert any("result" in n["title"].lower() for n in notes["items"])

    csv = api.get(f"/exams/{exam_id}/results.csv", as_="examiner")
    assert csv.status_code == 200 and b"Sam Student" in csv.data

    analytics = api.get(f"/exams/{exam_id}/analytics", as_="examiner")
    assert analytics.status_code == 200


def test_mark_absent(api, world, open_exam):
    slot = add_session(api, open_exam["id"])
    booking = api.post("/bookings", {"slot_id": slot["id"]}, as_="student").get_json()
    row = db.session.get(Slot, slot["id"])
    row.starts_at, row.ends_at = now() - timedelta(hours=2), now() - timedelta(hours=1)
    db.session.commit()

    res = api.post(f"/bookings/{booking['id']}/attendance", {"present": False}, as_="examiner")
    assert res.status_code == 200 and res.get_json()["status"] == "absent"
    assert api.put(f"/bookings/{booking['id']}/result", {"total_score": 10}, as_="examiner").status_code == 409


def test_dashboards(api, world, open_exam):
    add_session(api, open_exam["id"])
    assert api.get("/dashboard/admin", as_="admin").get_json()["kpis"]["exams"] == 1
    assert api.get("/dashboard/examiner", as_="examiner").get_json()["kpis"]["upcoming_sessions"] == 1
    student = api.get("/dashboard/student", as_="student").get_json()
    assert student["kpis"]["open_exams"] == 1 and student["open_exams"][0]["bookable"] is True
