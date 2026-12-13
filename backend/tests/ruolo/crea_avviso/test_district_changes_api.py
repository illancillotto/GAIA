"""HTTP layer of the register of district changes."""

from collections.abc import Iterator
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from .fixtures_parcels import add_parcel, add_ruolo_avviso, add_ruolo_parcel
from .test_api import ADMIN, VIEWER, _api, _engine, _headers

URL = "/ruolo/crea-avviso/eccezioni-distretto"
DECISION = {"stato": "confermata", "motivo": "Linea d'acqua dal 35"}


@pytest.fixture
def api() -> Iterator[SimpleNamespace]:
    engine = _engine()
    with Session(engine) as db:
        parcel = add_parcel(db, particella="955", num_distretto="35")
        for anno, code in ((2018, "8"), (2019, "35")):
            avviso = add_ruolo_avviso(db, anno, nominativo=f"N{anno}")
            add_ruolo_parcel(db, avviso, "1", "955", cat_particella_id=parcel.id, distretto=code)
        db.commit()
    yield from _api(engine)
    engine.dispose()


def test_viewer_reads_but_only_editors_refresh_and_decide(api) -> None:
    viewer = _headers(VIEWER)
    assert api.client.get(URL, headers=viewer).json() == {"total": 0, "items": []}
    assert api.client.post(f"{URL}/aggiorna", headers=viewer).status_code == 403
    response = api.client.post(
        f"{URL}/decisioni", json={**DECISION, "ids": [str(uuid4())]}, headers=viewer
    )
    assert response.status_code == 403


def test_refresh_list_groups_and_decide(api) -> None:
    refreshed = api.client.post(f"{URL}/aggiorna").json()
    assert refreshed == {"nuove": 1, "aggiornate": 0, "rimosse": 0, "da_confermare": 1}
    (group,) = api.client.get(f"{URL}/gruppi", params={"stato": "da_confermare"}).json()
    assert (group["comune"], group["distretto_da"], group["distretto_a"]) == (
        "Oristano",
        "08",
        "35",
    )
    page = api.client.get(URL, params={"stato": "da_confermare", "comune": "Oristano"}).json()
    assert page["total"] == 1 and page["items"][0]["anno_a"] == 2019

    block = {"comune": "Oristano", "distretto_da": "08", "distretto_a": "35"}
    response = api.client.post(f"{URL}/decisioni", json={**DECISION, "gruppo": block})
    assert response.json() == {"decise": 1}
    (item,) = api.client.get(URL, params={"stato": "confermata"}).json()["items"]
    assert (item["motivo"], item["deciso_da"]) == ("Linea d'acqua dal 35", ADMIN)

    missing = api.client.post(f"{URL}/decisioni", json={**DECISION, "gruppo": block})
    assert missing.status_code == 404
    assert api.sessions[-1].rollback.called


def test_bad_requests_are_rejected(api) -> None:
    assert api.client.get(URL, params={"stato": "altro"}).status_code == 422
    assert api.client.get(URL, params={"limit": 501}).status_code == 422
    response = api.client.post(f"{URL}/decisioni", json={**DECISION, "motivo": "no"})
    assert response.status_code == 422
