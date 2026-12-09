"""Years charged to private payers only: synthetic data from conftest."""

from tests.ruolo.scarichi.conftest import PERSON, ROADS, TOWN

WHY = {"reason": "prova"}
PRIVATE = [
    {"tax_code": TOWN, "private": False},
    {"tax_code": ROADS, "private": False},
    {"tax_code": PERSON.lower(), "private": True},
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
    change = {"items": [{"tax_code": ROADS, "private": True}], **WHY}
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
    unknown = {"items": [{"tax_code": "00000000099", "private": True}], **WHY}
    call("PUT", "/years/2022/classification", 404, json=unknown)
    call("PUT", "/years/2022/classification", 422, json={"items": [], **WHY})
    call("PATCH", "/years/2022", 422, json={"scope": "pubblici", **WHY})
    call("PATCH", "/years/2022", 409, json={"scope": None, **WHY})
    call("PATCH", "/years/2022", json={"scope": "all", **WHY})
    preview = call("POST", "/years/2022/simulate", json={})
    assert preview["charged"] == preview["allocated"] == "2000" and preview["unclassified"] == 0
    run = call("POST", "/runs", json={"years": [2022]})["items"][0]["run"]
    detail = call("GET", f"/runs/{run['id']}")
    assert len(detail["payers"]) == 3 and detail["uncharged"] == "0"
