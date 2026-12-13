from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
    NoticeRecovery,
)
from app.modules.ruolo.router import router
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPaymentNotice,
    AnagraficaPerson,
    AnagraficaSubject,
)

from ..test_notice_register_api import _headers, _seed_auth

URL = "/ruolo/morosi"
TOMORROW = date.today() + timedelta(days=1)
SYNCED = datetime(2026, 12, 1, 4, tzinfo=UTC)


@pytest.fixture
def api():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        _seed_auth(connection)
    app = FastAPI()
    app.include_router(router, prefix="/ruolo")
    with Session(engine) as db, TestClient(app) as client:
        app.dependency_overrides[get_db] = lambda: db
        client.headers.update(_headers())
        yield SimpleNamespace(client=client, db=db)
    engine.dispose()


def _subject(db, code, name="ROSSI MARIO", *, company=False, **person):
    subject = AnagraficaSubject(
        id=uuid4(), subject_type="company" if company else "person", source_name_raw=name
    )
    db.add(subject)
    db.flush()
    if company:
        db.add(AnagraficaCompany(subject_id=subject.id, ragione_sociale=name, partita_iva=code))
    else:
        surname, first = name.split(" ", 1)
        db.add(
            AnagraficaPerson(
                subject_id=subject.id, cognome=surname, nome=first, codice_fiscale=code, **person
            )
        )
    db.flush()
    return SimpleNamespace(id=subject.id, code=code, name=name)


def _notice(db, subject, year, residual, number, **overrides):
    values = {
        "subject_id": subject.id if subject else None,
        "source_notice_id": number,
        "codice_fiscale": subject.code if subject else None,
        "display_name": subject.name if subject else None,
        "anno": str(year),
        "stato_label": "Non pagato",
        "data_scadenza": date(2021, 12, 20),
        "importo_carico": "100",
        "importo_residuo": residual,
        "importo_rateizzato": "0",
        "ultimo_invio": "ORD",
        "synced_at": SYNCED,
    } | overrides
    notice = AnagraficaPaymentNotice(id=uuid4(), **values)
    db.add(notice)
    db.flush()
    return notice


def _act(db, number, references, *, state=None, recovery=None, **overrides):
    document = NoticeDocument(
        id=uuid4(),
        source_system="atti_2023",
        source_key=number,
        document_number=number,
        **({"tax_code": None, "original_json": {}} | overrides),
    )
    db.add(document)
    db.flush()
    for year, reference, avviso_id in references:
        position = NoticePosition(
            id=uuid4(),
            document_id=document.id,
            source_namespace="incass",
            source_reference=reference,
            tax_year=year,
            avviso_id=avviso_id,
        )
        db.add(position)
        db.flush()
        if recovery:
            db.add(
                NoticeRecovery(
                    position_id=position.id,
                    state=recovery,
                    case_reference="STEP-1",
                    verified_on=date(2024, 1, 1),
                    evidence_reference="Elenco STEP",
                )
            )
    if state == "perfezionata":
        evidence = _file(db, document, "ricevuta")
        db.add(
            NoticeNotification(
                document_id=document.id,
                state=state,
                notified_on=date(2023, 11, 20),
                evidence_id=evidence.id,
            )
        )
    db.flush()
    return document


def _file(db, document, kind):
    evidence = NoticeEvidence(
        id=uuid4(),
        document_id=document.id,
        source_system="test",
        source_key=str(uuid4()),
        kind=kind,
        reference="Archivio",
        original_json={},
    )
    db.add(evidence)
    db.flush()
    return evidence


def _get(api, path="", **params):
    response = api.client.get(f"{URL}{path}", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _names(page):
    return [item["display_name"] for item in page["items"]]


@pytest.fixture
def ledger(api):
    """Tre contribuenti: uno con tutte le situazioni, uno deceduto, una società rateizzata."""
    db = api.db
    rossi = _subject(db, "RSSMRA70A01H501A")
    verdi = _subject(db, "VRDLGI40A01H501B", "VERDI LUIGI", data_decesso=date(2022, 5, 1))
    agri = _subject(db, "01234567890", "AGRICOLA SRL", company=True)
    _notice(db, rossi, 2018, "10.50", "020180000000011")
    _notice(db, rossi, 2019, "20", "020190000000022")
    _notice(db, rossi, 2020, "1.030,00", "020200000000033")
    _notice(db, rossi, 2021, "40", "020210000000044", data_scadenza=None)
    _notice(db, verdi, 2016, "300", "020160000000055")
    _notice(
        db,
        agri,
        2022,
        "500",
        "020220000000066",
        codice_fiscale=None,
        partita_iva=agri.code,
        importo_rateizzato="-510",
    )
    job = RuoloImportJob(id=uuid4(), anno_tributario=2019)
    db.add(job)
    db.flush()
    linked = RuoloAvviso(
        id=uuid4(), import_job_id=job.id, anno_tributario=2019, codice_cnc="01.02019000000002"
    )
    db.add(linked)
    db.flush()
    _act(db, "2023_0001", [(2018, "020180000000011", None)], recovery="affidato")
    # Il collegamento dell'operatore vale anche se il riferimento originale era sbagliato.
    _act(db, "2023_0002", [(2019, "020199999999999", linked.id)], state="perfezionata")
    _act(db, "2023_0003", [(2020, "020200000000033", None)])
    return SimpleNamespace(rossi=rossi, verdi=verdi, agri=agri)


def test_debtors_are_grouped_with_totals_and_situations(api, ledger):
    page = _get(api)
    assert _names(page) == ["ROSSI MARIO", "AGRICOLA SRL", "VERDI LUIGI"]
    assert (page["total"], page["notices"], page["residual"]) == (3, 6, "1900.50")
    assert page["installment_residual"] == "500.00"
    assert page["synced_at"].startswith("2026-12-01T04:00")
    assert page["situations"] == {
        "affidato_step": {"notices": 1, "residual": "10.50"},
        "notificato": {"notices": 1, "residual": "20.00"},
        "notifica_da_verificare": {"notices": 1, "residual": "1030.00"},
        "senza_atto": {"notices": 3, "residual": "840.00"},
    }
    rossi, agri, verdi = page["items"]
    assert rossi["years"] == [2018, 2019, 2020, 2021]
    assert (rossi["notices"], rossi["residual"], rossi["deceased"]) == (4, "1100.50", False)
    assert (agri["tax_code"], agri["installment_residual"]) == ("01234567890", "500.00")
    assert verdi["deceased"] is True


def test_only_overdue_ordinary_debts_are_counted(api):
    rossi = _subject(api.db, "RSSMRA70A01H501A")
    _notice(api.db, rossi, 2020, "100", "020200000000010")
    _notice(api.db, rossi, 2025, "70", "020250000000020", data_scadenza=TOMORROW)
    _notice(api.db, rossi, 2525, "80", "025250000000030", data_scadenza=None)
    _notice(api.db, rossi, 2019, "-5", "020190000000040")
    _notice(api.db, rossi, 2018, "0.0", "020180000000050")
    _notice(api.db, rossi, 2017, "n.d.", "020170000000060")
    _notice(api.db, rossi, 2016, None, "020160000000070")
    _notice(api.db, None, 2020, "15", "020200000000080")
    _notice(api.db, rossi, 2020, "99", "GAIA-1", source_system="gaia")
    page = _get(api)
    assert (page["total"], page["notices"], page["residual"]) == (1, 1, "100.00")
    assert (page["unassigned"], page["unreadable"]) == (1, 2)

    detail = _get(api, f"/{rossi.id}")
    assert detail["residual"] == "100.00"
    assert [(item["role_code"], item["excluded"]) for item in detail["notices"]] == [
        ("2019", "credito"),
        ("2020", None),
        ("2025", "non_scaduto"),
        ("2525", "ruolo_speciale"),
    ]


@pytest.mark.parametrize(
    ("filters", "names", "residual"),
    [
        ({"year_from": 2018}, ["ROSSI MARIO", "AGRICOLA SRL"], "1600.50"),
        ({"year_to": 2018}, ["VERDI LUIGI", "ROSSI MARIO"], "310.50"),
        ({"situation": "notificato"}, ["ROSSI MARIO"], "20.00"),
        ({"situation": "senza_atto", "year_from": 2018}, ["AGRICOLA SRL", "ROSSI MARIO"], "540.00"),
        ({"min_amount": "400"}, ["ROSSI MARIO", "AGRICOLA SRL"], "1600.50"),
        ({"q": "mario rossi"}, ["ROSSI MARIO"], "1100.50"),
        ({"q": "vrdlgi"}, ["VERDI LUIGI"], "300.00"),
        ({"q": "020220000000066"}, ["AGRICOLA SRL"], "500.00"),
        ({"q": "bianchi"}, [], "0.00"),
        ({"order": "nome"}, ["AGRICOLA SRL", "ROSSI MARIO", "VERDI LUIGI"], "1900.50"),
        ({"order": "anno"}, ["VERDI LUIGI", "ROSSI MARIO", "AGRICOLA SRL"], "1900.50"),
        ({"page": 2, "page_size": 2}, ["VERDI LUIGI"], "1900.50"),
    ],
)
def test_filters_select_notices_before_totals(api, ledger, filters, names, residual):
    page = _get(api, **filters)
    assert _names(page) == names
    assert page["residual"] == residual


def test_detail_lists_acts_with_dispatch_files_and_heirs(api, ledger):
    db = api.db
    heirs = [
        {"name": "ROSSI MARIO", "tax_code": ledger.rossi.code, "role": "debitore", "row_number": 4},
        {"name": "ROSSI ANNA", "tax_code": None, "role": "avente_causa", "row_number": 5},
    ]
    # Atto su un avviso già pagato: resta nella scheda grazie al codice fiscale.
    paid = _act(
        db,
        "2023_0009",
        [(2017, "020170000000099", None)],
        tax_code=" rssmra70a01h501a ",
        original_json={"recipients": heirs},
    )
    sent_at = datetime(2023, 11, 3, tzinfo=UTC)
    for tracking in ("201774450001", "201774450002"):
        db.add(
            NoticeAttempt(
                id=uuid4(),
                document_id=paid.id,
                source_system="atti_2023_invii",
                source_key=tracking,
                channel="raccomandata",
                tracking_code=tracking,
                sent_at=sent_at,
            )
        )
    _file(db, paid, "atto_pdf")
    _file(db, paid, "cartolina_ar")
    replaced = _act(db, "Poste 1", [(2021, "020210000000044", None)], tax_code=ledger.rossi.code)
    replaced.reconciled_into_id = paid.id
    db.flush()

    detail = _get(api, f"/{ledger.rossi.id}")
    assert [item["situation"] for item in detail["notices"]] == [
        "affidato_step",
        "notificato",
        "notifica_da_verificare",
        "senza_atto",
    ]
    acts = {item["document_number"]: item for item in detail["acts"]}
    assert list(acts) == ["2023_0001", "2023_0002", "2023_0003", "2023_0009"]
    assert detail["notices"][0]["document_ids"] == [acts["2023_0001"]["id"]]
    assert acts["2023_0001"]["positions"] == [
        {"tax_year": 2018, "reference": "020180000000011", "recovery_state": "affidato"}
    ]
    assert acts["2023_0002"]["notified_on"] == "2023-11-20"
    assert acts["2023_0003"]["notification_state"] == "da_verificare"
    act = acts["2023_0009"]
    assert (act["dispatches"], act["pdf_count"], act["receipt_count"]) == (2, 1, 1)
    assert act["last_sent_at"].startswith("2023-11-03")
    assert [(item["name"], item["role"]) for item in act["recipients"]] == [
        ("ROSSI MARIO", "debitore"),
        ("ROSSI ANNA", "avente_causa"),
    ]
    assert UUID(act["id"]) == paid.id

    company = _get(api, f"/{ledger.agri.id}")
    assert (company["acts"], company["installment_residual"]) == ([], "500.00")


def test_access_and_invalid_requests(api, ledger):
    assert api.client.get(URL, headers=_headers(2)).status_code == 200
    for user_id in (3, 5):
        assert api.client.get(URL, headers=_headers(user_id)).status_code == 403
    assert api.client.get(f"{URL}/{uuid4()}").status_code == 404
    for params in ({"q": "ab"}, {"situation": "altro"}, {"min_amount": "-1"}, {"anno": 2020}):
        assert api.client.get(URL, params=params).status_code == 422
