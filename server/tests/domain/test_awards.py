"""Awards eines Turniers (Phase 5, AP-9), je Award mit erfundenen Ereignissen."""

from datetime import UTC, datetime, timedelta

from topstack.domain.awards import Entry, Game, Life, MatchResult, compute

T0 = datetime(2026, 12, 27, 19, 0, tzinfo=UTC)


def at(seconds: float) -> datetime:
    return T0 + timedelta(seconds=seconds)


def game(a="Anna", b="Ben", winner="Anna", minutes=10, lives=(), rolls=(), start=0):
    return Game(
        a,
        b,
        winner,
        20,
        at(start),
        at(start + minutes * 60),
        [Life(p, d, at(start + s)) for p, d, s in lives],
        list(rolls),
    )


def kinds(awards, kind):
    return sorted((a.player, a.details) for a in awards if a.kind == kind)


def players(awards, kind):
    return sorted(a.player for a in awards if a.kind == kind)


def test_phoenix_from_five_or_less():
    g = game(lives=[("Anna", -16, 60), ("Anna", 3, 120), ("Ben", -20, 300)])
    assert kinds(compute([g], [], []), "phoenix") == [("Anna", {"low": 4})]
    g = game(lives=[("Anna", -14, 60), ("Ben", -20, 300)])  # Tiefstand 6: kein Phönix
    assert players(compute([g], [], []), "phoenix") == []


def test_undone_events_are_not_passed_in_and_lowest_counts_once():
    games = [
        game(lives=[("Anna", -15, 60), ("Ben", -20, 300)]),
        game(lives=[("Anna", -17, 60), ("Ben", -20, 300)], start=1000),
    ]
    assert kinds(compute(games, [], []), "phoenix") == [("Anna", {"low": 3})]


def test_tremble_with_exactly_one_life():
    g = game(lives=[("Anna", -19, 60), ("Ben", -20, 300)])
    assert players(compute([g], [], []), "tremble") == ["Anna"]
    g = game(lives=[("Anna", -18, 60), ("Ben", -20, 300)])
    assert players(compute([g], [], []), "tremble") == []


def test_blitz_shortest_won_game_from_three_minutes():
    games = [
        game(minutes=2, winner="Anna"),  # Fehlstart, zählt nicht
        game("Chris", "Dana", winner="Dana", minutes=6, start=500),
        game("Eli", "Finn", winner="Eli", minutes=9, start=1000),
    ]
    assert kinds(compute(games, [], []), "blitz") == [
        ("Dana", {"seconds": 360, "against": "Chris"})
    ]


def test_marathon_both_players_of_the_longest_game():
    games = [game(minutes=12), game("Chris", "Dana", winner=None, minutes=41, start=100)]
    assert players(compute(games, [], []), "marathon") == ["Chris", "Dana"]


def test_hammer_sums_hits_within_five_seconds():
    lives = [("Ben", -1, 10 + i) for i in range(7)]  # 7 Abzüge in 7 Sekunden: ein Schlag
    lives += [("Ben", -3, 100), ("Ben", -3, 200)]  # zwei einzelne Schläge
    lives += [("Anna", -5, 300)]
    awards = compute([game(lives=lives)], [], [])
    assert kinds(awards, "hammer") == [("Anna", {"amount": 7, "victim": "Ben"})]


def test_hammer_gain_breaks_a_burst():
    lives = [("Ben", -4, 10), ("Ben", 2, 11), ("Ben", -4, 12), ("Anna", -5, 300)]
    assert kinds(compute([game(lives=lives)], [], []), "hammer") == [
        ("Ben", {"amount": 5, "victim": "Anna"})
    ]


def test_unbeaten_allows_draws():
    matches = [
        MatchResult("Anna", "Ben", 2, 0),
        MatchResult("Anna", "Chris", 1, 1),
        MatchResult("Ben", "Chris", 0, 2),
    ]
    assert kinds(compute([], matches, []), "unbeaten") == [
        ("Anna", {"matches": 2}),
        ("Chris", {"matches": 2}),
    ]


def test_lucky_and_unlucky_need_three_rolls():
    rolls = [("Anna", 15), ("Ben", 4)]
    tie_then_win = [("Anna", 7), ("Ben", 7), ("Anna", 18), ("Ben", 2)]
    games = [
        game(rolls=rolls),
        game(rolls=tie_then_win, start=1000),
        game(rolls=rolls, start=2000),
    ]
    awards = compute(games, [], [])
    assert kinds(awards, "lucky") == [("Anna", {"rolls": 3})]
    assert kinds(awards, "unlucky") == [("Ben", {"rolls": 3})]
    assert players(compute(games[:2], [], []), "lucky") == []


def test_rainbow_and_purist():
    entries = [
        Entry("Anna", "WUBR", 3),
        Entry("Ben", "G", 1),
        Entry("Chris", "WUBRG", 4),
        Entry("Dana", "U", 2),
        Entry("Eli", None, 5),
    ]
    awards = compute([], [], entries)
    assert kinds(awards, "rainbow") == [("Anna", {"colors": "WUBR"})]
    assert kinds(awards, "purist") == [("Ben", {"colors": "G"})]


def test_disabled_kinds_and_order():
    g = game(lives=[("Anna", -19, 60), ("Ben", -20, 300)])
    matches = [MatchResult("Anna", "Ben", 2, 0)]
    awards = compute([g], matches, [], off=["tremble"])
    assert [a.kind for a in awards] == [
        "phoenix",
        "unbeaten",
        "blitz",
        "marathon",
        "marathon",
        "hammer",
    ]


def test_best_of_last_three_needs_two_of_three():
    from topstack.domain.awards import best_of_last

    newest_first = [
        {"Anna": 1, "Ben": 2, "Chris": 3},
        {"Anna": 2, "Ben": 1, "Dana": 1},  # Dana nur einmal dabei: zählt nicht
        {"Anna": 1, "Ben": 3, "Chris": 1},
        {"Chris": 1},  # vierter: schon zu alt
    ]
    holders, places = best_of_last(newest_first)
    assert holders == ["Anna"]
    assert places["Anna"] == [1, 2, 1] and places["Dana"] == [1]
    assert best_of_last([{"Anna": 1, "Ben": 2}]) == ([], {"Anna": [1], "Ben": [2]})
    tie, _ = best_of_last([{"Anna": 1, "Ben": 2}, {"Anna": 2, "Ben": 1}])
    assert tie == ["Anna", "Ben"]
