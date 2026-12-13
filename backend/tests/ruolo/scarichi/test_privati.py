"""Years charged to private payers only: synthetic data from conftest."""

from tests.ruolo.scarichi.conftest import PERSON, ROADS, TOWN

WHY = {"reason": "prova"}
PRIVATE = [
    {"tax_code": TOWN, "category": "comune"},
    {"tax_code": ROADS, "category": "ente"},
    {"tax_code": PERSON.lower(), "category": "privato"},
]


def _prepared(api, year=2021):
    call = api.call
    call("POST", "/years", json={"year": year})
    call("POST", f"/imports/{api.upload(year)['id']}/confirm")
    patch = {"act_reference": "Atto finto", "scope": "private", **WHY}
    call("PATCH", f"/years/{year}", json=patch)
    call("POST", f"/years/{year}/verify", json={"reason": "controllato"})
    return call


def test_private_year_charges_private_payers_only(api):
    call = _prepared(api)
    preview = call("POST", "/years/2021/simulate", json={})
    assert preview["scope"] == "private" and preview["unclassified"] == 3
    assert preview["charged"] == "0" and preview["allocated"] == "2000"
    outcome = call("POST", "/runs", json={"years": [2021]})["items"][0]
    assert "3 contribuenti da classificare" in outcome["error"]

    summary = call("PUT", "/years/2021/classification", json={"items": PRIVATE, **WHY})
    assert summary["unclassified"] == 0 and summary["scope"] == "private"
    preview = call("POST", "/years/2021/simulate", json={"amount": "1000"})
    assert preview["charged"] == "60" and preview["unclassified"] == 0
    assert {row["tax_code"]: row["private"] for row in preview["payers"]}[PERSON] is True

    run = call("POST", "/runs", json={"years": [2021]})["items"][0]["run"]
    detail = call("GET", f"/runs/{run['id']}")
    assert [payer["tax_code"] for payer in detail["payers"]] == [PERSON]
    assert (detail["allocated"], detail["uncharged"], detail["residual"]) == ("120", "1880", "0.00")
    assert detail["inputs"]["scope"] == "private"

    # A changed decision invalidates the calculation.
    change = {"items": [{"tax_code": ROADS, "category": "privato"}], **WHY}
    call("PUT", "/years/2021/classification", json=change)
    approve = call("POST", f"/runs/{run['id']}/approve", 409, json={"reason": "ok"})
    assert "ricalcolare" in approve["detail"]
    run = call("POST", "/runs", json={"years": [2021]})["items"][0]["run"]
    assert call("POST", f"/runs/{run['id']}/approve", json={"reason": "ok"})["allocated"] == "920"

    notice = {"tax_code": TOWN, "years": [2021], "layout": "separate"}
    assert "nessun riparto" in call("POST", "/notices", 409, json=notice)["detail"]
    history = call("GET", "/years/2021/audit")["items"]
    assert any(item["entity"] == f"payer:{ROADS}" for item in history)


def test_classification_and_scope_are_validated(api):
    call = _prepared(api, 2022)
    unknown = {"items": [{"tax_code": "00000000099", "category": "privato"}], **WHY}
    call("PUT", "/years/2022/classification", 404, json=unknown)
    wrong = {"items": [{"tax_code": TOWN, "category": "pubblico"}], **WHY}
    call("PUT", "/years/2022/classification", 422, json=wrong)
    call("PUT", "/years/2022/classification", 422, json={"items": [], **WHY})
    call("PATCH", "/years/2022", 422, json={"scope": "pubblici", **WHY})
    call("PATCH", "/years/2022", 409, json={"scope": None, **WHY})
    call("PATCH", "/years/2022", json={"scope": "all", **WHY})
    preview = call("POST", "/years/2022/simulate", json={})
    assert preview["charged"] == preview["allocated"] == "2000" and preview["unclassified"] == 0
    run = call("POST", "/runs", json={"years": [2022]})["items"][0]["run"]
    detail = call("GET", f"/runs/{run['id']}")
    assert len(detail["payers"]) == 3 and detail["uncharged"] == "0"


def test_a_decision_reaches_the_open_years_of_the_same_payer(api):
    call = _prepared(api, 2021)
    for year in (2022, 2023):
        call("POST", "/years", json={"year": year})
        call("POST", f"/years/{year}/copy", json={"source_year": 2021, "parts": ["payers"]})
    call("PATCH", "/years/2022", json={"closed": True, **WHY})

    def categories(year):
        rows = call("GET", f"/years/{year}")["payer_rows"]
        return {row["tax_code"]: row["category"] for row in rows}

    call("PUT", "/years/2021/classification", json={"items": PRIVATE, **WHY})
    expected = {TOWN: "comune", ROADS: "ente", PERSON: "privato"}
    assert categories(2021) == categories(2023) == expected
    assert set(categories(2022).values()) == {None}

    # A correction moves together with the years that shared the earlier decision.
    fix = {"items": [{"tax_code": ROADS, "category": "privato"}], **WHY}
    call("PUT", "/years/2023/classification", json=fix)
    assert categories(2021)[ROADS] == "privato"

    # A different decision already taken in another year is kept.
    call("PATCH", "/years/2022", json={"closed": False, **WHY})
    back = {"items": [{"tax_code": ROADS, "category": "ente"}], **WHY}
    assert call("PUT", "/years/2022/classification", json=back)["unclassified"] == 2
    assert categories(2022)[ROADS] == "ente" and categories(2021)[ROADS] == "privato"
    preview = call("POST", "/years/2021/simulate", json={})
    assert {row["tax_code"]: row["category"] for row in preview["payers"]}[ROADS] == "privato"
