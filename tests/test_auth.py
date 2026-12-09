from examflow.models import Role

from .conftest import PASSWORD


def test_student_can_register_and_sign_in(api):
    res = api.post("/auth/register", {
        "full_name": "Nina New", "email": "Nina@Example.test", "password": PASSWORD, "role": "student",
    })
    assert res.status_code == 201
    body = res.get_json()
    assert body["pending"] is False
    assert body["user"]["email"] == "nina@example.test"  # emails are normalised

    user = api.login("nina", "nina@example.test")
    assert user["role"] == Role.STUDENT
    me = api.get("/auth/me", as_="nina").get_json()
    assert me["full_name"] == "Nina New"


def test_examiner_waits_for_approval(api, world):
    res = api.post("/auth/register", {
        "full_name": "Paul Pending", "email": "paul@example.test", "password": PASSWORD,
        "role": "examiner", "department": "Physics", "phone": "12345",
    })
    assert res.status_code == 201 and res.get_json()["pending"] is True

    blocked = api.post("/auth/login", {"email": "paul@example.test", "password": PASSWORD})
    assert blocked.status_code == 403
    assert blocked.get_json()["error"]["code"] == "pending_approval"

    pending = api.get("/users?status=pending", as_="admin").get_json()["items"]
    paul = next(u for u in pending if u["email"] == "paul@example.test")
    assert api.post(f"/users/{paul['id']}/approve", as_="admin").status_code == 200
    assert api.login("paul", "paul@example.test")["status"] == "active"


def test_registration_validates_every_field(api):
    res = api.post("/auth/register", {"full_name": "X", "email": "nope", "password": "short", "role": "examiner"})
    assert res.status_code == 422
    fields = res.get_json()["error"]["fields"]
    assert {"full_name", "email"} <= set(fields)


def test_weak_password_is_rejected(api):
    res = api.post("/auth/register", {"full_name": "Weak Pass", "email": "w@example.test",
                                      "password": "onlyletters", "role": "student"})
    assert res.status_code == 422
    assert "password" in res.get_json()["error"]["fields"]


def test_duplicate_email_is_rejected(api, world):
    res = api.post("/auth/register", {"full_name": "Copy Cat", "email": world["student"].email,
                                      "password": PASSWORD, "role": "student"})
    assert res.status_code in (409, 422)


def test_wrong_password_and_missing_token(api, world):
    bad = api.post("/auth/login", {"email": world["student"].email, "password": "Wrong12345"})
    assert bad.status_code == 401
    assert bad.get_json()["error"]["code"] == "bad_credentials"

    anon = api.get("/auth/me")
    assert anon.status_code == 401
    assert "message" in anon.get_json()["error"]


def test_profile_update_and_password_change(api, world):
    res = api.patch("/auth/me", {"full_name": "Sam Renamed", "email": world["student"].email, "bio": "Hi"}, as_="student")
    assert res.status_code == 200 and res.get_json()["full_name"] == "Sam Renamed"

    wrong = api.post("/auth/me/password", {"current_password": "Nope12345", "new_password": "Brand1New"}, as_="student")
    assert wrong.status_code == 422
    ok = api.post("/auth/me/password", {"current_password": PASSWORD, "new_password": "Brand1New"}, as_="student")
    assert ok.status_code == 200
    api.login("again", world["student"].email, "Brand1New")


def test_suspended_users_cannot_sign_in(api, world):
    assert api.post(f"/users/{world['student2'].id}/suspend", as_="admin").status_code == 200
    res = api.post("/auth/login", {"email": world["student2"].email, "password": PASSWORD})
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "suspended"
