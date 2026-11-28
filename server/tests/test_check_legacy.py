"""Prüfskript für Altdaten-CSV (Phase 5, AP-4), nur erfundene Namen."""

from topstack.scripts.check_legacy import main, read, similar_names

TURNIERE = (
    "turnier_id;datum;set;spieler;platz\n"
    "T1;2016-03-12;SOI;Anna;1\n"
    "T1;2016-03-12;SOI;Ben;2\n"
    "T1;2016-03-12;SOI;Benn;3\n"
)
MATCHES = "turnier_id;runde;spieler_a;spieler_b;spiele_a;spiele_b\nT1;1;Anna;Ben;2;1\n"


def test_ok_with_similar_names(tmp_path, capsys):
    t = tmp_path / "turniere.csv"
    m = tmp_path / "matches.csv"
    # Excel speichert gern mit BOM
    t.write_bytes(b"\xef\xbb\xbf" + TURNIERE.encode())
    m.write_text(MATCHES, encoding="utf-8")
    assert main([str(t), str(m)]) == 0
    out = capsys.readouterr().out
    assert "1 Turniere von 12.03.2016 bis 12.03.2016, 3 Spieler, 1 Matches" in out
    assert "Ben  ~  Benn" in out
    assert "Keine Fehler" in out


def test_errors_and_windows_encoding(tmp_path, capsys):
    t = tmp_path / "turniere.csv"
    t.write_bytes("turnier_id;datum;set;spieler;platz\nT1;12.03.2016;SOI;Jörg;1\n".encode("cp1252"))
    assert read(t).endswith("Jörg;1\n")
    assert main([str(t)]) == 1
    assert "Zeile 2" in capsys.readouterr().out


def test_similar_names():
    assert similar_names(["Anna", "anna", "Chris"]) == [("Anna", "anna")]
