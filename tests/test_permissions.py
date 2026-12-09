import pytest


@pytest.mark.parametrize("path", ["/dashboard/admin", "/users", "/activity"])
def test_students_cannot_reach_admin_endpoints(api, world, path):
    res = api.get(path, as_="student")
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "forbidden"


def test_only_admins_create_exams_and_courses(api, world):
    assert api.post("/courses", {"code": "X1", "title": "Nope course"}, as_="examiner").status_code == 403
    assert api.post("/exams", {}, as_="student").status_code == 403


def test_examiners_only_see_their_exams(api, world, open_exam):
    assert [e["id"] for e in api.get("/exams", as_="examiner").get_json()["items"]] == [open_exam["id"]]
    assert api.get("/exams", as_="other_examiner").get_json()["items"] == []
    assert api.get(f"/exams/{open_exam['id']}", as_="other_examiner").status_code in (403, 404)


def test_students_never_see_drafts(api, world, open_exam):
    api.patch(f"/exams/{open_exam['id']}", {"state": "draft"}, as_="admin")
    assert api.get("/exams", as_="student").get_json()["items"] == []


def test_exam_windows_are_validated(api, world):
    res = api.post("/exams", {
        "course_id": world["course"].id, "title": "Backwards", "kind": "viva", "duration_minutes": 20,
        "total_marks": 10, "slot_opens_at": "2030-01-10T09:00", "slot_closes_at": "2030-01-05T09:00",
        "booking_opens_at": "2030-01-12T09:00", "booking_closes_at": "2030-01-11T09:00",
    }, as_="admin")
    assert res.status_code == 422
    assert {"slot_closes_at", "booking_closes_at"} <= set(res.get_json()["error"]["fields"])


def test_api_index_and_errors(client, api):
    index = api.get("/").get_json()
    assert index["endpoint_count"] > 40
    assert {s["name"] for s in index["sections"]} >= {"auth", "exams", "bookings", "slots"}

    missing = client.get("/api/v1/does-not-exist")
    assert missing.status_code == 404 and missing.is_json

    page = client.get("/student/exams")
    assert page.status_code == 200 and b'id="app"' in page.data


def test_health_and_meta(api):
    assert api.get("/health").get_json()["status"] == "ok"
    meta = api.get("/meta").get_json()
    assert meta["name"] and "stats" in meta
