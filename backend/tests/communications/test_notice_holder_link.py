"""A notice with an invalid tax code is linked by hand to its anagrafica, then accepted."""

from uuid import UUID, uuid4

from sqlalchemy import select

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.services import notice_holder_link as service
from app.modules.utenze.models import AnagraficaAuditLog
from tests.communications.test_notice_cumulative import URL, _person, _seed_imported_source, _setup


def _unlinked(api, monkeypatch, code="M"):
    body = _setup(api, monkeypatch)
    AnagraficaAuditLog.__table__.create(api.engine, checkfirst=True)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        avviso = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0]))
        avviso.subject_id, avviso.codice_fiscale_raw = None, code
        holder = _person(db, "Luigi", 7)
        db.commit()
        return str(item.id), str(avviso.id), str(holder)


def _link(api, identity, subject):
    return api.client.post(f"{URL}/avvisi/{identity}/intestatario", json={"subject_id": subject})


def test_unlinked_notice_is_linked_and_audited(api, monkeypatch):
    item, avviso, holder = _unlinked(api, monkeypatch)
    assert "univoco collegato a Utenze" in api.client.get(f"{URL}/avvisi/{item}").json()["detail"]
    result = _link(api, item, holder)
    assert result.status_code == 200, result.text
    assert result.json() == {"subject_id": holder, "linked": [avviso]}
    detail = api.client.get(f"{URL}/avvisi/{item}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["subject_id"] == holder
    with api.session() as db:
        audit = db.scalar(
            select(AnagraficaAuditLog).where(AnagraficaAuditLog.action == service.ACTION)
        )
        assert str(audit.subject_id) == holder
        assert audit.changed_by_user_id == 1
        assert audit.diff_json["avvisi"] == [
            {"id": avviso, "codice_fiscale_raw": "M", "before": None}
        ]
    again = _link(api, item, holder)
    assert again.status_code == 409
    assert "già collegato a questa" in again.json()["detail"]


def test_link_refuses_valid_codes_other_holders_and_missing_records(api, monkeypatch):
    item, avviso, holder = _unlinked(api, monkeypatch, code="RSSMRA80A01H501U")
    assert "codice fiscale dell'avviso è valido" in _link(api, item, holder).json()["detail"]
    with api.session() as db:
        db.get(RuoloAvviso, UUID(avviso)).subject_id = _person(db, "Ugo", 8)
        db.commit()
    assert "un'altra anagrafica" in _link(api, item, holder).json()["detail"]
    assert _link(api, item, str(uuid4())).status_code == 404
    assert _link(api, str(uuid4()), holder).status_code == 404
    with api.session() as db:
        db.get(Item, UUID(item)).status = "archived"
        db.commit()
    assert "ancora disponibile" in _link(api, item, holder).json()["detail"]


def test_notice_without_registered_positions(api, monkeypatch):
    item, _, holder = _unlinked(api, monkeypatch)
    monkeypatch.setattr(service.sources, "_positions", lambda *_: [])
    assert "posizioni nel Registro" in _link(api, item, holder).json()["detail"]


def test_imported_ruolo_avviso_is_linked(api, monkeypatch):
    _, identity = _seed_imported_source(api, monkeypatch)
    AnagraficaAuditLog.__table__.create(api.engine, checkfirst=True)
    with api.session() as db:
        avviso = db.get(RuoloAvviso, UUID(identity))
        avviso.subject_id, avviso.codice_fiscale_raw = None, "C"
        holder = str(_person(db, "Luigi", 7))
        db.commit()
    result = _link(api, identity, holder)
    assert result.status_code == 200, result.text
    assert result.json()["linked"] == [identity]
