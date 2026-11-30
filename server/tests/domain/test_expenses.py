"""Fachlogik der Ausgaben (TC-194, TC-195, TC-196)."""

import itertools
import random

import pytest

from topstack.domain import expenses as ex
from topstack.domain.expenses import Split, Transfer


def everyone(*names: str) -> dict[str, int | None]:
    return dict.fromkeys(names)


def test_equal_split_to_the_cent_and_rotating():  # TC-194
    first = ex.divide(1000, Split.EQUAL, everyone("a", "b", "c"), offset=0)
    assert first == {"a": 334, "b": 333, "c": 333}
    assert ex.divide(1000, Split.EQUAL, everyone("a", "b", "c"), offset=1)["b"] == 334
    assert ex.divide(1000, Split.EQUAL, everyone("a", "b", "c"), offset=3) == first


def test_pizza_for_three_of_four():  # TC-194
    out = ex.divide(2999, Split.EQUAL, everyone("anna", "ben", "chris"))
    assert sum(out.values()) == 2999 and "dana" not in out


def test_exact_amounts_must_add_up():
    assert ex.divide(1000, Split.EXACT, {"a": 700, "b": 300}) == {"a": 700, "b": 300}
    with pytest.raises(ex.Invalid, match="1,00 € fehlen"):
        ex.divide(1000, Split.EXACT, {"a": 700, "b": 200})
    with pytest.raises(ex.Invalid, match="0,50 € sind zu viel"):
        ex.divide(1000, Split.EXACT, {"a": 700, "b": 350})


def test_shares_and_percent():
    assert ex.divide(900, Split.SHARES, {"a": 2, "b": 1, "c": 0}) == {"a": 600, "b": 300, "c": 0}
    assert ex.divide(999, Split.PERCENT, {"a": 5000, "b": 5000}) == {"a": 500, "b": 499}
    with pytest.raises(ex.Invalid, match="100"):
        ex.divide(999, Split.PERCENT, {"a": 5000, "b": 4000})
    with pytest.raises(ex.Invalid):
        ex.divide(999, Split.SHARES, {"a": 0, "b": 0})


@pytest.mark.parametrize("amount", [0, -5, ex.MAX_AMOUNT + 1])
def test_amount_limits(amount):
    with pytest.raises(ex.Invalid):
        ex.divide(amount, Split.EQUAL, everyone("a"))


def test_missing_or_negative_values():
    with pytest.raises(ex.Invalid):
        ex.divide(100, Split.EXACT, {"a": 100, "b": None})
    with pytest.raises(ex.Invalid):
        ex.divide(100, Split.EXACT, {"a": 150, "b": -50})
    with pytest.raises(ex.Invalid):
        ex.divide(100, Split.EQUAL, {})


def test_any_split_keeps_every_cent():
    rng = random.Random(7)
    for _ in range(300):
        names = [f"p{i}" for i in range(rng.randint(1, 8))]
        amount = rng.randint(1, 20_000)
        shares = {n: rng.randint(0, 5) for n in names}
        shares[names[0]] += 1
        for split, values in ((Split.EQUAL, everyone(*names)), (Split.SHARES, shares)):
            out = ex.divide(amount, split, values, offset=rng.randint(0, 9))
            assert sum(out.values()) == amount and min(out.values()) >= 0


def test_three_payers_four_people():  # TC-195
    shares = [
        ex.divide(a, Split.EQUAL, everyone("a", "b", "c", "d"), i)
        for i, a in enumerate((8000, 2350, 1199))
    ]
    owed = [item for s in shares for item in s.items()]
    saldo = ex.balances([("a", 8000), ("b", 2350), ("c", 1199)], owed, [])
    assert sum(saldo.values()) == 0
    moves = ex.transfers(saldo)
    assert len(moves) <= 3
    assert not any(ex.balances([], [], moves)[p] + saldo[p] for p in saldo)


def test_pairs_settle_among_themselves():  # TC-195
    # Gierig wären es drei Überweisungen, mit Gruppen nur zwei
    saldo = {"a": 500, "b": -500, "c": 300, "d": -300}
    assert ex.transfers(saldo) == [Transfer("b", "a", 500), Transfer("d", "c", 300)]
    mixed = {"a": 600, "b": 400, "c": -700, "d": -300, "e": 300, "f": -300}
    assert len(ex.transfers(mixed)) == 4


def fewest(saldo: dict[str, int]) -> int:
    """Kleinste Zahl durch Probieren aller Aufteilungen in Nullsummen-Gruppen."""
    people = [p for p in saldo if saldo[p]]

    def groups(rest: tuple[str, ...]) -> int:
        if not rest:
            return 0
        best = 1
        for size in range(1, len(rest)):
            for tail in itertools.combinations(rest[1:], size - 1):
                part = (rest[0], *tail)
                if sum(saldo[p] for p in part) == 0:
                    best = max(best, 1 + groups(tuple(p for p in rest if p not in part)))
        return best

    return len(people) - groups(tuple(people))


def test_never_more_transfers_than_needed():
    rng = random.Random(3)
    for _ in range(60):
        saldo = {f"p{i}": rng.randint(-4, 4) * 100 for i in range(6)}
        saldo["p0"] -= sum(saldo.values())
        moves = ex.transfers(saldo)
        after = ex.balances([], [], moves)
        assert all(saldo[p] + after.get(p, 0) == 0 for p in saldo)
        assert len(moves) == fewest(saldo)


def test_many_people_still_settle():
    saldo = {f"p{i:02d}": (-1) ** i * (i + 1) for i in range(20)}
    saldo["p00"] -= sum(saldo.values())
    after = ex.balances([], [], ex.transfers(saldo))
    assert all(saldo[p] + after.get(p, 0) == 0 for p in saldo)


def test_settled_transfers_reduce_the_balance():  # TC-196
    owed = ex.divide(3000, Split.EQUAL, everyone("a", "b", "c")).items()
    saldo = ex.balances([("a", 3000)], owed, [Transfer("b", "a", 1000)])
    assert saldo == {"a": 1000, "b": 0, "c": -1000}
    assert ex.transfers(saldo) == [Transfer("c", "a", 1000)]


def test_paypal():  # TC-196
    for text in ("AnnaB", "@AnnaB", "paypal.me/AnnaB", "https://www.paypal.me/AnnaB/"):
        assert ex.paypal_name(text) == "AnnaB"
    assert ex.paypal_name("  ") is None and ex.paypal_name(None) is None
    for bad in ("Anna B", "anna@example.org", "https://evil.example/AnnaB", "a" * 21):
        with pytest.raises(ex.Invalid):
            ex.paypal_name(bad)
    assert ex.paypal_url("AnnaB", 1205) == "https://paypal.me/AnnaB/12.05EUR"
    assert ex.euro(1205) == "12,05 €"
