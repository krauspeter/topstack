"""Fachlogik der Terminumfrage (TC-185, TC-187, TC-189)."""

from datetime import UTC, datetime, timedelta

import pytest

from topstack.domain import poll

T0 = datetime(2026, 12, 27, 18, 0, tzinfo=UTC)


def test_tally_and_score():
    t = poll.tally(["yes", "yes", "maybe", "no"])
    assert (t.yes, t.maybe, t.no) == (2, 1, 1)
    assert t.score == 2.5


def test_tally_rejects_unknown_answer():
    with pytest.raises(ValueError):
        poll.tally(["vielleicht"])


def test_best_option_counts_maybe_half():
    options = {"a": T0, "b": T0 + timedelta(days=1)}
    answers = {"a": ["yes", "yes", "no"], "b": ["yes", "maybe", "maybe", "maybe"]}
    assert poll.best_option(options, answers) == "b"  # 2,5 gegen 2


def test_best_option_tie_prefers_earlier():
    options = {"late": T0 + timedelta(days=7), "early": T0}
    answers = {"late": ["yes", "yes"], "early": ["yes", "maybe", "maybe"]}
    assert poll.best_option(options, answers) == "early"


def test_best_option_none_without_yes_or_maybe():
    assert poll.best_option({"a": T0}, {"a": ["no", "no"]}) is None
    assert poll.best_option({"a": T0}, {}) is None


def test_too_few_below_four():
    assert poll.too_few(3)
    assert not poll.too_few(4)


def test_max_ten_options():
    assert poll.can_add_option(9)
    assert not poll.can_add_option(10)


def test_best_set_most_votes_then_earliest():
    sets = {"DSK": T0, "MKM": T0 + timedelta(minutes=5), "OTJ": T0 + timedelta(minutes=9)}
    assert poll.best_set(sets, ["MKM", "DSK", "MKM"]) == "MKM"
    assert poll.best_set(sets, ["OTJ", "DSK"]) == "DSK"
    assert poll.best_set(sets, []) is None


def test_clean_trims_and_limits():
    assert poll.clean("  bei   Ben  ", 80) == "bei Ben"
    assert poll.clean("   ", 80) is None
    assert poll.clean(None, 80) is None
    assert poll.clean("x" * 100, 10) == "x" * 10


def test_when_in_german_time():
    assert poll.when(T0) == "So 27.12. · 19:00"  # Winterzeit: UTC+1
    assert poll.when(datetime(2027, 7, 3, 17, 30, tzinfo=UTC)) == "Sa 03.07. · 19:30"


@pytest.mark.parametrize(
    ("guest", "expected"),
    [
        ("Benni", "bennikr"),
        ("Dani", "daniela.schmitt"),
        ("Ben K", "Ben"),
        ("anna", "Anna Schmidt"),
        ("Gustav", None),
        ("Al", None),  # zu kurz für einen Vergleich
        ("Chrissi", "Chris"),
        ("Dana", None),
    ],
)
def test_similar_member(guest, expected):  # TC-202
    members = ["bennikr", "daniela.schmitt", "Ben", "Anna Schmidt", "Chris", "Al"]
    assert poll.similar_member(guest, members) == expected
