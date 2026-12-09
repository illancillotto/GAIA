from app.modules.presenze.services import inaz_hr_punch_match as pm


def test_collapse_keeps_first_read_of_a_burst():
    stamps = [
        (452, "E", "", "TR"),
        (450, "E", "", "TR"),
        (456, "E", "", "TR"),
        (460, "U", "", "TR"),
    ]
    kept, dropped = pm.collapse(stamps)
    assert [s[0] for s in kept] == [450, 456, 460]
    assert dropped == 1


def test_match_day_outcomes():
    kept = [
        (450, "E", "", "TR"),
        (600, "E", "U", "TR"),
        (700, "U", "U", "SW"),
        (800, "E", "", ""),
    ]
    gaia = [(451, "E"), (600, "U"), (900, "U")]
    assert pm.match_day(kept, gaia) == {
        "uguali": 1,
        "verso_assegnato": 1,
        "mancanti_in_gaia_SW": 1,
        "mancanti_in_gaia_senza_tipo": 1,
        "solo_gaia": 1,
    }


def test_compare_punches(monkeypatch):
    monkeypatch.setattr(pm, "SAMPLE", 1)
    stamps = [
        ("10", "2026-10-01", 450, "E", "", "TR"),
        ("10", "2026-10-02", 450, "E", "", "TR"),
        ("10", "2026-10-03", 450, "E", "", "TR"),
        ("10", "2026-10-04", 450, "E", "", "TR"),
        ("20", "2026-10-01", 450, "E", "", "TR"),
        ("10", None, 450, "E", "", "TR"),
        ("10", "2026-10-01", None, "E", "", "TR"),
    ]
    gaia_rows = [
        {"collaboratore": "a", "giorno": "2026-10-01", "entrata": 450, "uscita": None},
        {"collaboratore": "z", "giorno": "2026-10-01", "entrata": 450, "uscita": 500},
    ]
    gaia_days = {("10", "2026-10-01"), ("10", "2026-10-02"), ("10", "2026-10-03")}
    report = pm.compare_punches(stamps, gaia_rows, {"a": "10", "b": "11"}, gaia_days)
    assert report["giorni"] == {"uguali": 1, "diversi": 2}
    assert report["timbrature"] == {"uguali": 1, "mancanti_in_gaia_TR": 2}
    assert report["quota"] == 0.3333
    assert report["righe_non_valide"] == 2
    assert report["giorni_inaz_senza_giornaliera"] == {"collegato": 1, "non_collegato": 1}
    assert report["campione_giorni_diversi"] == [
        {"rapporto": "10", "giorno": "2026-10-02", "inaz": [(450, "E")], "gaia": []}
    ]


def test_compare_punches_without_data():
    report = pm.compare_punches([], [], {}, set())
    assert report["quota"] == 0.0
    assert report["giorni"] == {}
