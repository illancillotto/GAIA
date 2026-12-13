from app.modules.presenze.services import inaz_hr_causal_fit as fit


def test_zero_days_do_not_count_and_tolerance_applies():
    assert fit.day_score(0.4, 0) == 0
    assert fit.day_score(391, 390) == 1
    assert fit.day_score(0, 390) == -1


def test_greedy_sum_stops_at_term_limit(monkeypatch):
    shared = [("1", "a"), ("1", "b")]
    # Each day is explained by one causale: greedy steps find the sum.
    moves = {("1", "a"): {"A": 15.0}, ("1", "b"): {"B": 15.0}}
    gaia = {key: {"x": 15} for key in shared}
    full = fit.fit_field("x", shared, moves, gaia)
    assert [t["causale"] for t in full["somma"]["termini"]] == ["A", "B"]
    assert fit.formula(full) == "A + B 1.0"
    monkeypatch.setattr(fit, "MAX_TERMS", 1)
    limited = fit.fit_field("x", shared, moves, gaia)
    assert limited["somma"] == {
        "termini": [{"causale": "A", "segno": "+"}],
        "uguali": 1,
        "diversi": 1,
        "quota": 0.5,
    }


def test_greedy_cannot_build_a_sum_no_single_term_improves():
    shared = [("1", "a")]
    moves = {("1", "a"): {"A": 10.0, "B": 5.0}}
    result = fit.fit_field("x", shared, moves, {shared[0]: {"x": 15}})
    assert result["somma"]["termini"] == []
