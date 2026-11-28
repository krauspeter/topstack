"""Ruhe im Match (Phase 5, AP-13, N-06): was wartet und wie die Sammelnachricht aussieht."""

from dataclasses import dataclass

#: Kommen auch im Match: Rundenstart („Du bist dran“, „Neue Runde“) und Abbruch beantragt
NEVER_HOLD = frozenset({"your_turn", "new_round", "cancel_requested"})


@dataclass(frozen=True)
class Held:
    title: str
    body: str
    url: str


def summary(held: list[Held]) -> Held | None:
    """Eine Nachricht für alles, was während des Matches kam; die neueste Adresse gewinnt."""
    if not held:
        return None
    if len(held) == 1:
        h = held[0]
        return Held(f"Während deines Matches: {h.title}", h.body, h.url)
    titles = list(dict.fromkeys(h.title for h in held))
    shown = ", ".join(titles[:3]) + (f" und {len(titles) - 3} weitere" if len(titles) > 3 else "")
    return Held(f"Während deines Matches: {len(held)} Nachrichten", shown, held[-1].url)
