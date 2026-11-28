"""Sammelnachricht nach dem Match (Phase 5, AP-13)."""

from topstack.domain.quiet import NEVER_HOLD, Held, summary


def test_nothing_waiting():
    assert summary([]) is None


def test_single_message_keeps_its_text():
    s = summary([Held("Ergebnis korrigiert", "Ben hat korrigiert: 2:1.", "/turnier/1")])
    assert s == Held(
        "Während deines Matches: Ergebnis korrigiert", "Ben hat korrigiert: 2:1.", "/turnier/1"
    )


def test_many_messages_one_line():
    held = [Held(t, "…", f"/u{i}") for i, t in enumerate(["A", "B", "A", "C", "D", "E"])]
    s = summary(held)
    assert s is not None
    assert s.title == "Während deines Matches: 6 Nachrichten"
    assert s.body == "A, B, C und 2 weitere"
    assert s.url == "/u5"


def test_round_start_and_cancel_never_wait():
    assert {"your_turn", "new_round", "cancel_requested"} == NEVER_HOLD
