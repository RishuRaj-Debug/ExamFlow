import pytest

from examflow.services.grading import letter_grade, percentage


@pytest.mark.parametrize("pct, grade", [
    (95, "A+"), (90, "A+"), (85, "A"), (72.5, "B"), (60, "C"), (55, "D"), (45, "E"), (39.9, "F"),
])
def test_letter_grades(pct, grade):
    assert letter_grade(pct, pass_pct=40) == grade


def test_pass_mark_overrides_band():
    assert letter_grade(55, pass_pct=60) == "F"


def test_percentage_rounds_and_handles_zero():
    assert percentage(36.25, 50) == 72.5
    assert percentage(1, 3) == 33.3
    assert percentage(5, 0) == 0.0
