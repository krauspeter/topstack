"""Abstimmung „Spieler des Abends“ (Phase 5, AP-9), ohne Datenbank."""

from datetime import UTC, datetime

from topstack.domain.vote import closes_at, is_open, winners

END = datetime(2026, 12, 27, 22, 30, tzinfo=UTC)  # 23:30 deutscher Zeit


def test_open_until_six_or_everyone_voted():
    assert closes_at(END) == datetime(2026, 12, 28, 5, 0, tzinfo=UTC)
    assert is_open(END, END, eligible=4, voted=3)
    assert not is_open(END, END, eligible=4, voted=4)
    assert not is_open(END, datetime(2026, 12, 28, 5, 0, tzinfo=UTC), eligible=4, voted=1)
    assert not is_open(None, END, eligible=4, voted=0)
    assert not is_open(END, END, eligible=0, voted=0)


def test_winners_with_ties():
    assert winners(["Dana", "Eli", "Dana"]) == (["Dana"], 2)
    assert winners(["Dana", "Eli"]) == (["Dana", "Eli"], 1)
    assert winners([]) == ([], 0)
