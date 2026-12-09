"""The demo data must load cleanly and every demo role must land on a working dashboard."""
import pytest

from examflow.seed import seed_demo_data


@pytest.fixture
def seeded(app):
    seed_demo_data()
    return app


@pytest.mark.parametrize("role", ["admin", "examiner", "student"])
def test_demo_logins_reach_their_dashboard(seeded, api, role):
    res = api.post("/auth/demo", {"role": role})
    assert res.status_code == 200, res.get_json()
    api.tokens[role] = res.get_json()["token"]
    dash = api.get(f"/dashboard/{role}", as_=role)
    assert dash.status_code == 200
    assert dash.get_json()["kpis"]


def test_seed_covers_every_phase(seeded, api):
    api.tokens["admin"] = api.post("/auth/demo", {"role": "admin"}).get_json()["token"]
    phases = {e["phase"] for e in api.get("/exams", as_="admin").get_json()["items"]}
    assert {"draft", "booking", "evaluation", "archived"} <= phases


def test_cli_seed_command(app):
    runner = app.test_cli_runner()
    result = runner.invoke(args=["seed", "--reset"])
    assert result.exit_code == 0, result.output
