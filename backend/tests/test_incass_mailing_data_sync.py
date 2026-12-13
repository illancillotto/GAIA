"""Characterization of ``_sync_incass_mailing_data`` (slice R961).

Fixes the sequence and arguments of the inCASS client calls, the contacts
applied to the subject, the receipts stored, the throttle sleeps, the collected
mailing data and the downloaded counter. The client is a synthetic recorder:
no Capacitas session, no network. The SQLite test uses a synthetic database
file under the test temporary directory and records the emitted SQL.
"""

import asyncio
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
from app.modules.elaborazioni.capacitas.models import (
    CapacitasInCassMailingContactRow,
    CapacitasInCassMailingReceiptParent,
    CapacitasInCassMailingShipmentRow,
    CapacitasInCassMailingSubjectRow,
    CapacitasObjManDocument,
)
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaDocument,
    AnagraficaPerson,
    AnagraficaSubject,
)
from app.services import elaborazioni_capacitas_incass as incass

SUBJECT_ID = uuid.uuid4()
IDENTIFIER = "RSSMRA80A01H501U"


class RecorderClient:
    """Synthetic inCASS client answering from a scenario and recording every call."""

    def __init__(self, scenario: dict, events: list[tuple]) -> None:
        self.scenario = scenario
        self.events = events

    async def refresh_session(self) -> None:
        self.events.append(("refresh_session",))

    async def warmup_mailing_list_page(self) -> None:
        self.events.append(("warmup",))

    async def search_mailing_subjects(self, identifier: str):
        self.events.append(("search_subjects", identifier))
        return [
            CapacitasInCassMailingSubjectRow(external_id=external_id)
            for external_id in self.scenario["subjects"]
        ]

    async def fetch_mailing_contacts(self, subject_external_id: str):
        self.events.append(("contacts", subject_external_id))
        return [
            CapacitasInCassMailingContactRow(external_id=contact_id, email=email)
            for contact_id, email in self.scenario["contacts"].get(subject_external_id, [])
        ]

    async def fetch_mailing_shipments(self, email: str):
        self.events.append(("shipments", email))
        return [
            CapacitasInCassMailingShipmentRow(external_id=shipment_id, status_code=status)
            for shipment_id, status in self.scenario["shipments"].get(email, [])
        ]

    async def fetch_mailing_receipt_parents(self, shipment: CapacitasInCassMailingShipmentRow):
        self.events.append(("parents", shipment.external_id))
        return [
            CapacitasInCassMailingReceiptParent(parent_id=parent_id)
            for parent_id in self.scenario["parents"].get(shipment.external_id, [])
        ]

    async def fetch_objman_documents(self, parent: CapacitasInCassMailingReceiptParent):
        self.events.append(("documents", parent.parent_id))
        return [
            CapacitasObjManDocument(object_id=object_id)
            for object_id in self.scenario["documents"].get(parent.parent_id, [])
        ]

    async def download_objman_document(self, document: CapacitasObjManDocument) -> bytes:
        self.events.append(("download", document.object_id))
        return f"bytes-{document.object_id}".encode()


def _scenario(**overrides) -> dict:
    scenario = {
        "subjects": [],
        "contacts": {},
        "shipments": {},
        "parents": {},
        "documents": {},
        "stored": set(),
        "download": False,
        "throttle_ms": 0,
    }
    scenario.update(overrides)
    return scenario


SCENARIOS = {
    "no_subjects": (
        _scenario(throttle_ms=7, download=True),
        [("warmup",), ("search_subjects", IDENTIFIER)],
        {"subjects": [], "contacts": [], "shipments": [], "parents": {}, "documents": {}},
        0,
    ),
    "skips_subject_contact_and_gray_shipment_without_download": (
        _scenario(
            subjects=[None, "", "S1"],
            contacts={"S1": [("C-none", None), ("C-empty", ""), ("C1", "a@example.org")]},
            shipments={"a@example.org": [("GRAY", 0), ("GREEN", 32)]},
            parents={"GREEN": ["P1"]},
            documents={"P1": ["D1"]},
            throttle_ms=5,
        ),
        [
            ("warmup",),
            ("search_subjects", IDENTIFIER),
            ("contacts", "S1"),
            ("apply", "C-none"),
            ("apply", "C-empty"),
            ("apply", "C1"),
            ("shipments", "a@example.org"),
            ("parents", "GREEN"),
            ("documents", "P1"),
            ("sleep", 0.005),
        ],
        {
            "subjects": [None, "", "S1"],
            "contacts": ["C-none", "C-empty", "C1"],
            "shipments": ["GRAY", "GREEN"],
            "parents": {"GREEN": ["P1"]},
            "documents": {"P1": ["D1"]},
        },
        0,
    ),
    "downloads_and_counts_only_stored_receipts": (
        _scenario(
            subjects=["S1", "S2"],
            contacts={
                "S1": [("C1", "a@example.org")],
                "S2": [("C2", "b@example.org")],
            },
            shipments={
                "a@example.org": [("SH1", 1), ("SH2", 2)],
                "b@example.org": [("SH3", 3)],
            },
            parents={"SH1": ["P1", "P2"], "SH2": [], "SH3": ["P3"]},
            documents={"P1": ["D1", "D2"], "P2": [], "P3": ["D3"]},
            stored={"D1", "D3"},
            download=True,
        ),
        [
            ("warmup",),
            ("search_subjects", IDENTIFIER),
            ("contacts", "S1"),
            ("apply", "C1"),
            ("shipments", "a@example.org"),
            ("parents", "SH1"),
            ("documents", "P1"),
            ("download", "D1"),
            ("store", "SH1", "P1", "D1", b"bytes-D1"),
            ("download", "D2"),
            ("store", "SH1", "P1", "D2", b"bytes-D2"),
            ("documents", "P2"),
            ("parents", "SH2"),
            ("contacts", "S2"),
            ("apply", "C2"),
            ("shipments", "b@example.org"),
            ("parents", "SH3"),
            ("documents", "P3"),
            ("download", "D3"),
            ("store", "SH3", "P3", "D3", b"bytes-D3"),
        ],
        {
            "subjects": ["S1", "S2"],
            "contacts": ["C1", "C2"],
            "shipments": ["SH1", "SH2", "SH3"],
            "parents": {"SH1": ["P1", "P2"], "SH2": [], "SH3": ["P3"]},
            "documents": {"P1": ["D1", "D2"], "P2": [], "P3": ["D3"]},
        },
        2,
    ),
    "shipment_without_id_is_not_indexed_but_still_processed": (
        _scenario(
            subjects=["S1"],
            contacts={"S1": [("C1", "a@example.org")]},
            shipments={"a@example.org": [(None, 32), ("", 16)]},
            parents={None: ["P-none"], "": ["P-empty"]},
            documents={"P-none": ["D1"], "P-empty": ["D2"]},
            stored={"D1", "D2"},
            download=True,
            throttle_ms=1,
        ),
        [
            ("warmup",),
            ("search_subjects", IDENTIFIER),
            ("contacts", "S1"),
            ("apply", "C1"),
            ("shipments", "a@example.org"),
            ("parents", None),
            ("documents", "P-none"),
            ("download", "D1"),
            ("store", None, "P-none", "D1", b"bytes-D1"),
            ("sleep", 0.001),
            ("parents", ""),
            ("documents", "P-empty"),
            ("download", "D2"),
            ("store", "", "P-empty", "D2", b"bytes-D2"),
            ("sleep", 0.001),
        ],
        {
            "subjects": ["S1"],
            "contacts": ["C1"],
            "shipments": [None, ""],
            "parents": {},
            "documents": {"P-none": ["D1"], "P-empty": ["D2"]},
        },
        2,
    ),
    "duplicate_ids_keep_the_last_answer": (
        _scenario(
            subjects=["S1", "S1"],
            contacts={"S1": [("C1", "a@example.org")]},
            shipments={"a@example.org": [("SH1", 4)]},
            parents={"SH1": ["P1"]},
            documents={"P1": ["D1"]},
            throttle_ms=2,
        ),
        [
            ("warmup",),
            ("search_subjects", IDENTIFIER),
            ("contacts", "S1"),
            ("apply", "C1"),
            ("shipments", "a@example.org"),
            ("parents", "SH1"),
            ("documents", "P1"),
            ("sleep", 0.002),
            ("contacts", "S1"),
            ("apply", "C1"),
            ("shipments", "a@example.org"),
            ("parents", "SH1"),
            ("documents", "P1"),
            ("sleep", 0.002),
        ],
        {
            "subjects": ["S1", "S1"],
            "contacts": ["C1", "C1"],
            "shipments": ["SH1", "SH1"],
            "parents": {"SH1": ["P1"]},
            "documents": {"P1": ["D1"]},
        },
        0,
    ),
}


def _patch_collaborators(
    monkeypatch: pytest.MonkeyPatch, scenario: dict, events: list[tuple]
) -> object:
    db = object()

    def fake_apply(db_arg, *, subject_id, contact):
        assert db_arg is db
        assert subject_id == SUBJECT_ID
        events.append(("apply", contact.external_id))

    def fake_store(db_arg, *, subject_id, shipment, receipt_parent, document, file_bytes):
        assert db_arg is db
        assert subject_id == SUBJECT_ID
        events.append(
            (
                "store",
                shipment.external_id,
                receipt_parent.parent_id,
                document.object_id,
                file_bytes,
            )
        )
        return document.object_id in scenario["stored"]

    async def fake_sleep(seconds: float) -> None:
        events.append(("sleep", seconds))

    monkeypatch.setattr(incass, "_apply_mailing_contact_to_subject", fake_apply)
    monkeypatch.setattr(incass, "_store_mailing_receipt_document", fake_store)
    monkeypatch.setattr(incass.asyncio, "sleep", fake_sleep)
    return db


def _run(scenario: dict, db: object, client: object):
    return asyncio.run(
        incass._sync_incass_mailing_data(
            client=client,  # type: ignore[arg-type]
            db=db,  # type: ignore[arg-type]
            subject_id=SUBJECT_ID,
            identifier=IDENTIFIER,
            download_receipts=scenario["download"],
            throttle_ms=scenario["throttle_ms"],
        )
    )


@pytest.mark.parametrize(
    ("scenario", "expected_events", "expected_data", "expected_downloaded"),
    SCENARIOS.values(),
    ids=SCENARIOS.keys(),
)
def test_mailing_data_sync_sequence(
    monkeypatch: pytest.MonkeyPatch,
    scenario: dict,
    expected_events: list[tuple],
    expected_data: dict,
    expected_downloaded: int,
) -> None:
    events: list[tuple] = []
    db = _patch_collaborators(monkeypatch, scenario, events)

    data, downloaded = _run(scenario, db, RecorderClient(scenario, events))

    assert events == expected_events
    assert downloaded == expected_downloaded
    assert [row.external_id for row in data.subjects] == expected_data["subjects"]
    assert [row.external_id for row in data.contacts] == expected_data["contacts"]
    assert [row.external_id for row in data.shipments] == expected_data["shipments"]
    assert {
        key: [parent.parent_id for parent in parents]
        for key, parents in data.receipt_parents_by_shipment_id.items()
    } == expected_data["parents"]
    assert {
        key: [document.object_id for document in documents]
        for key, documents in data.receipt_documents_by_parent_id.items()
    } == expected_data["documents"]


def test_mailing_data_sync_labels_every_client_call(monkeypatch: pytest.MonkeyPatch) -> None:
    scenario = SCENARIOS["downloads_and_counts_only_stored_receipts"][0]
    events: list[tuple] = []
    db = _patch_collaborators(monkeypatch, scenario, events)
    labels: list[str] = []

    async def fake_retryable(client, operation, *, label: str):
        labels.append(label)
        return await operation()

    monkeypatch.setattr(incass, "_run_incass_retryable", fake_retryable)

    _, downloaded = _run(scenario, db, RecorderClient(scenario, events))

    assert downloaded == 2
    assert labels == [
        "warmup_mailing_list_page",
        f"search_mailing_subjects:{IDENTIFIER}",
        "fetch_mailing_contacts:S1",
        "fetch_mailing_shipments:a@example.org",
        "fetch_mailing_receipt_parents:SH1",
        "fetch_objman_documents:P1",
        "download_objman_document:D1",
        "download_objman_document:D2",
        "fetch_objman_documents:P2",
        "fetch_mailing_receipt_parents:SH2",
        "fetch_mailing_contacts:S2",
        "fetch_mailing_shipments:b@example.org",
        "fetch_mailing_receipt_parents:SH3",
        "fetch_objman_documents:P3",
        "download_objman_document:D3",
    ]


def test_mailing_data_sync_retries_a_transient_call_with_the_same_arguments(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    scenario = _scenario(
        subjects=["S1"],
        contacts={"S1": [("C1", "a@example.org")]},
        shipments={"a@example.org": [("SH1", 1)]},
    )
    events: list[tuple] = []
    db = _patch_collaborators(monkeypatch, scenario, events)
    monkeypatch.setattr(incass, "INCASS_RETRY_DELAYS_SEC", (0.25,))
    client = RecorderClient(scenario, events)
    original_shipments = client.fetch_mailing_shipments
    failures = iter([incass.CapacitasInCassSessionExpiredError("sessione scaduta")])

    async def flaky_shipments(email: str):
        events.append(("shipments_attempt", email))
        for exc in failures:
            raise exc
        return await original_shipments(email)

    client.fetch_mailing_shipments = flaky_shipments  # type: ignore[method-assign]

    data, downloaded = _run(scenario, db, client)

    assert downloaded == 0
    assert [row.external_id for row in data.shipments] == ["SH1"]
    assert events == [
        ("warmup",),
        ("search_subjects", IDENTIFIER),
        ("contacts", "S1"),
        ("apply", "C1"),
        ("shipments_attempt", "a@example.org"),
        ("refresh_session",),
        ("sleep", 0.25),
        ("shipments_attempt", "a@example.org"),
        ("shipments", "a@example.org"),
        ("parents", "SH1"),
    ]


@pytest.mark.parametrize(
    ("subject_type", "existing_email", "existing_phone", "expected_email", "expected_phone"),
    [
        ("person", None, None, "new@example.org", "0783"),
        ("person", "old@example.org", "070", "old@example.org", "070"),
        ("company", None, None, "new@example.org", "0783"),
        ("company", "old@pec.example.org", "", "old@pec.example.org", "0783"),
    ],
)
def test_mailing_data_sync_on_synthetic_sqlite(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    subject_type: str,
    existing_email: str | None,
    existing_phone: str | None,
    expected_email: str,
    expected_phone: str | None,
) -> None:
    engine = create_engine(f"sqlite:///{tmp_path / 'mailing.sqlite'}")
    Base.metadata.create_all(
        engine,
        tables=[
            AnagraficaSubject.__table__,
            AnagraficaPerson.__table__,
            AnagraficaCompany.__table__,
            AnagraficaDocument.__table__,
        ],
    )
    monkeypatch.setattr(incass.settings, "utenze_document_storage_path", str(tmp_path / "storage"))
    scenario = _scenario(
        subjects=["S1"],
        contacts={"S1": [("C1", " New@Example.org "), ("C2", None)]},
        shipments={" New@Example.org ": [("SH1", 32)]},
        parents={"SH1": ["P1"]},
        documents={"P1": ["D1"]},
        download=True,
    )
    events: list[tuple] = []
    client = RecorderClient(scenario, events)
    original_contacts = client.fetch_mailing_contacts

    async def contacts_with_phone(subject_external_id: str):
        rows = await original_contacts(subject_external_id)
        rows[0].phone = "0783"
        rows[0].type = "Email"
        return rows

    client.fetch_mailing_contacts = contacts_with_phone  # type: ignore[method-assign]
    session = sessionmaker(bind=engine, autoflush=False)()
    try:
        subject = AnagraficaSubject(
            id=SUBJECT_ID, subject_type=subject_type, source_name_raw="ROSSI"
        )
        session.add(subject)
        session.flush()
        if subject_type == "person":
            session.add(
                AnagraficaPerson(
                    subject_id=SUBJECT_ID,
                    cognome="ROSSI",
                    nome="MARIO",
                    codice_fiscale=IDENTIFIER,
                    email=existing_email,
                    telefono=existing_phone,
                )
            )
        else:
            session.add(
                AnagraficaCompany(
                    subject_id=SUBJECT_ID,
                    ragione_sociale="ROSSI SRL",
                    partita_iva="01234567890",
                    email_pec=existing_email,
                    telefono=existing_phone,
                )
            )
        session.commit()
        statements: list[str] = []
        event.listen(
            engine,
            "before_cursor_execute",
            lambda conn, cursor, statement, *args: statements.append(
                statement.split()[0] + " " + _table(statement)
            ),
        )

        data, downloaded = asyncio.run(
            incass._sync_incass_mailing_data(
                client=client,  # type: ignore[arg-type]
                db=session,
                subject_id=SUBJECT_ID,
                identifier=IDENTIFIER,
                download_receipts=True,
                throttle_ms=0,
            )
        )

        assert downloaded == 1
        assert [row.external_id for row in data.contacts] == ["C1", "C2"]
        # Lookups only: the sync neither flushes nor commits, writes stay pending in the session.
        assert statements == [
            "SELECT ana_persons",
            "SELECT ana_companies",
            "SELECT ana_subjects",
            "SELECT ana_documents",
        ]
        assert session.new and all(isinstance(item, AnagraficaDocument) for item in session.new)
        session.commit()
        if subject_type == "person":
            record = session.get(AnagraficaPerson, SUBJECT_ID)
            assert record.email == expected_email
        else:
            record = session.get(AnagraficaCompany, SUBJECT_ID)
            assert record.email_pec == expected_email
        assert record.telefono == expected_phone
        documents = session.scalars(select(AnagraficaDocument)).all()
        assert len(documents) == 1
        assert documents[0].file_size_bytes == len(b"bytes-D1")
        assert Path(documents[0].local_path).read_bytes() == b"bytes-D1"
    finally:
        session.close()
        engine.dispose()


def _table(statement: str) -> str:
    words = statement.replace("\n", " ").split()
    for keyword in ("FROM", "INTO", "UPDATE"):
        if keyword in words:
            return words[words.index(keyword) + 1]
    return ""
