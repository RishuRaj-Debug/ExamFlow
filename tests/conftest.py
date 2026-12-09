"""Shared fixtures: a fresh in-memory app per test plus small helpers."""
from datetime import timedelta

import pytest

from examflow import create_app
from examflow.config import TestConfig
from examflow.extensions import db
from examflow.models import AccountStatus, Course, Role, User
from examflow.utils.clock import now

PASSWORD = "Testing123"


@pytest.fixture
def app():
    app = create_app(TestConfig)
    with app.app_context():
        yield app
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    return app.test_client()


class Api:
    """Thin wrapper around the Flask test client that speaks JSON and remembers tokens."""

    def __init__(self, client):
        self.client = client
        self.tokens = {}

    def call(self, method, path, as_=None, json=None, **kwargs):
        headers = kwargs.pop("headers", {})
        if as_ is not None:
            headers["Authorization"] = f"Bearer {self.tokens[as_]}"
        return self.client.open(f"/api/v1{path}", method=method, json=json, headers=headers, **kwargs)

    def get(self, path, as_=None, **kw):
        return self.call("GET", path, as_, **kw)

    def post(self, path, json=None, as_=None, **kw):
        return self.call("POST", path, as_, json=json if json is not None else {}, **kw)

    def put(self, path, json=None, as_=None, **kw):
        return self.call("PUT", path, as_, json=json, **kw)

    def patch(self, path, json=None, as_=None, **kw):
        return self.call("PATCH", path, as_, json=json, **kw)

    def delete(self, path, as_=None, **kw):
        return self.call("DELETE", path, as_, **kw)

    def login(self, key, email, password=PASSWORD):
        res = self.post("/auth/login", {"email": email, "password": password})
        assert res.status_code == 200, res.get_json()
        self.tokens[key] = res.get_json()["token"]
        return res.get_json()["user"]


@pytest.fixture
def api(client):
    return Api(client)


@pytest.fixture
def make_user(app):
    counter = {"n": 0}

    def _make(role=Role.STUDENT, name=None, status=AccountStatus.ACTIVE, **extra):
        counter["n"] += 1
        name = name or f"{role.title()} {counter['n']}"
        user = User(full_name=name, email=f"{role}{counter['n']}@example.test", role=role, status=status,
                    department=extra.pop("department", "Testing"), phone=extra.pop("phone", "000"), **extra)
        user.set_password(PASSWORD)
        db.session.add(user)
        db.session.commit()
        return user

    return _make


@pytest.fixture
def world(api, make_user):
    """An admin, two examiners, two students and a course, all signed in."""
    people = {
        "admin": make_user(Role.ADMIN, "Ada Admin"),
        "examiner": make_user(Role.EXAMINER, "Eve Examiner"),
        "other_examiner": make_user(Role.EXAMINER, "Oscar Other"),
        "student": make_user(Role.STUDENT, "Sam Student"),
        "student2": make_user(Role.STUDENT, "Tia Student"),
    }
    for key, user in people.items():
        api.login(key, user.email)
    course = Course(code="CS101", title="Intro to Testing", accent="#0ea5e9")
    db.session.add(course)
    db.session.commit()
    people["course"] = course
    return people


def iso(dt):
    return dt.replace(second=0, microsecond=0).isoformat(timespec="minutes")


@pytest.fixture
def open_exam(api, world):
    """A published exam whose session setup and booking windows are both open now."""
    t = now()
    res = api.post("/exams", {
        "course_id": world["course"].id,
        "examiner_id": world["examiner"].id,
        "title": "Testing Viva",
        "kind": "viva",
        "duration_minutes": 30,
        "total_marks": 50,
        "pass_percentage": 40,
        "slot_opens_at": iso(t - timedelta(days=2)),
        "slot_closes_at": iso(t + timedelta(days=5)),
        "booking_opens_at": iso(t - timedelta(days=1)),
        "booking_closes_at": iso(t + timedelta(days=6)),
        "state": "published",
    }, as_="admin")
    assert res.status_code == 201, res.get_json()
    return res.get_json()
