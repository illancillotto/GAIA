"""Drafts for the selected years: the plan per payer, before any draft exists."""

from tests.ruolo.scarichi.conftest import CLASSIFIED, PERSON, ROADS, TOWN

WHY = {"reason": "prova"}


def _private(api, year):
    """A private-only year: everyone shares the cost, only PERSON is charged."""
    call = api.call
    call("POST", "/years", json={"year": year})
    call("POST", f"/imports/{api.upload(year)['id']}/confirm")
    call("PUT", f"/years/{year}/classification", json=CLASSIFIED)
    call("PATCH", f"/years/{year}", json={"scope": "private", **WHY})
    return api.approve(year)


def _plan(api, *years, layout="cumulative", expected=200, user=1):
    body = {"years": list(years), "layout": layout}
    return api.call("POST", "/notices/plan", expected, user=user, json=body)


def test_each_payer_gets_only_the_years_it_owes(api):
    _private(api, 2021)
    api.approved(2024)
    plan = _plan(api, 2024, 2021)
    assert plan["years"] == [2021, 2024] and plan["skipped"] == []
    rows = {item["tax_code"]: item for item in plan["items"]}
    assert rows[PERSON]["years"] == [2021, 2024] and rows[PERSON]["category"] == "privato"
    assert rows[TOWN]["years"] == [2024] and rows[TOWN]["category"] == "comune"
    assert rows[ROADS]["years"] == [2024]
    assert {item["state"] for item in plan["items"]} == {"new"}
    names = [item["name"] for item in plan["items"]]
    assert names == sorted(names, key=str.upper)

    separate = _plan(api, 2021, 2024, layout="separate")["items"]
    assert [item["years"] for item in separate if item["tax_code"] == PERSON] == [[2021], [2024]]
    assert _plan(api, 2022)["items"] == []


def test_plan_shows_drafts_already_made_holds_and_conflicts(api):
    call = api.call
    api.approved(2023)
    api.approved(2024)
    call("POST", "/notices", json={"tax_code": TOWN, "years": [2023, 2024], "layout": "cumulative"})
    call("POST", "/notices", json={"tax_code": PERSON, "years": [2023], "layout": "separate"})
    call(
        "PUT", f"/years/2024/payers/{ROADS}", json={"name": "Ente", "hold_reason": "riesame", **WHY}
    )
    plan = _plan(api, 2023, 2024)
    rows = {item["tax_code"]: item for item in plan["items"]}
    assert (rows[TOWN]["state"], rows[TOWN]["reason"]) == ("existing", None)
    assert rows[PERSON]["state"] == "conflict" and "già un avviso" in rows[PERSON]["reason"]
    assert rows[ROADS]["years"] == [2023] and rows[ROADS]["state"] == "new"
    assert [(row["tax_code"], "sospesa" in row["reason"]) for row in plan["skipped"]] == [
        (ROADS, True)
    ]
    assert len(call("GET", "/notices")["items"]) == 2  # the plan created nothing


def test_plan_needs_the_manage_permission_and_valid_input(api):
    _plan(api, 2024, expected=403, user=3)
    _plan(api, expected=422)
    _plan(api, 2024, layout="altro", expected=422)
