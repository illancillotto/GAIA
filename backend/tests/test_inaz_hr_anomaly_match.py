from app.modules.presenze.services import inaz_hr_anomaly_match as am


def test_clock_and_code():
    assert am.clock(None) == "00:00"
    assert am.clock(450) == "07:30"
    assert am.gaia_code({"anomaliagiornata": "TMBU-Manca timbratura"}) == "TMBU"
    assert am.gaia_code({}) == ""


def test_compare_anomalies(monkeypatch):
    monkeypatch.setattr(am, "SAMPLE", 1)
    rows = [
        ("10", "2026-10-01", "OREM", 450, 480, False),
        ("10", "2026-10-02", "TMBU", None, None, False),
        ("10", "2026-10-03", "TMBE", None, None, False),
        ("10", "2026-10-04", "OREM", None, None, False),
        ("20", "2026-10-01", "OREM", None, None, False),
        ("10", "2026-10-01", "STRNA", 840, 900, True),
        ("10", None, "OREM", None, None, False),
        ("10", "2026-10-01", "", None, None, False),
    ]
    gaia_rows = [
        {
            "collaboratore": "a",
            "giorno": "2026-10-01",
            "codice": "OREM",
            "dalle": "07:30",
            "alle": "08:00",
        },
        {
            "collaboratore": "a",
            "giorno": "2026-10-02",
            "codice": "TMBU",
            "dalle": "00:00",
            "alle": "00:01",
        },
        {
            "collaboratore": "a",
            "giorno": "2026-10-05",
            "codice": "OREM",
            "dalle": "00:00",
            "alle": "00:00",
        },
        {
            "collaboratore": "z",
            "giorno": "2026-10-01",
            "codice": "OREM",
            "dalle": "00:00",
            "alle": "00:00",
        },
    ]
    gaia_days = {("10", f"2026-10-0{n}") for n in (1, 2, 3, 5)}
    report = am.compare_anomalies(rows, gaia_rows, {"a": "10", "b": "11"}, gaia_days)
    assert report["giorni"] == {"uguali": 1, "diversi": 3}
    assert report["codici"] == {
        "OREM:entrambi": 1,
        "OREM:solo_gaia": 1,
        "TMBE:solo_inaz": 1,
        "TMBU:entrambi": 1,
    }
    assert report["intervalli"] == {"uguali": 1, "diversi": 1}
    assert report["nascoste_self_service"] == {"STRNA": 1}
    assert report["righe_non_valide"] == 2
    assert report["giorni_inaz_senza_giornaliera"] == {"collegato": 1, "non_collegato": 1}
    assert report["campione_giorni_diversi"] == [
        {
            "rapporto": "10",
            "giorno": "2026-10-02",
            "inaz": {"TMBU": ("00:00", "00:00")},
            "gaia": {"TMBU": ("00:00", "00:01")},
        }
    ]
