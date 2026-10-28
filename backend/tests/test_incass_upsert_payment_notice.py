"""Characterization of ``_upsert_payment_notice`` (slice R920).

Fixes the fields written on the inCASS notice (overwrite vs preserve, None vs
empty), the upsert key, the lookup/add/materialize sequence and the sync status
transition. The session is a recorder, the lookup and the Ruolo header
materialization are replaced by recorders: no database, no Capacitas session.
"""

import uuid
from datetime import date
from unittest.mock import Mock

import pytest

from app.modules.elaborazioni.capacitas.models import CapacitasInCassNoticeRow
from app.modules.utenze.models import AnagraficaPaymentNotice
from app.services import elaborazioni_capacitas_incass as incass

SUBJECT_ID = uuid.uuid4()
AVVISO = "020217801062586"
HEAVY = {
    "detail_info_html": "<p>old</p>",
    "detail_info_text": "old",
    "pdf_links_json": [{"label": "old"}],
    "raw_detail_json": {"old": True},
}


@pytest.fixture
def recorder(monkeypatch: pytest.MonkeyPatch) -> dict[str, object]:
    state: dict[str, object] = {"calls": [], "found": None}

    def fake_find(db, *, source_system: str, source_notice_id: str):
        state["calls"].append(("find", source_system, source_notice_id))
        return state["found"]

    def fake_materialize(db, notice):
        state["calls"].append(("materialize", notice.source_notice_id))

    monkeypatch.setattr(incass, "_find_payment_notice_for_upsert", fake_find)
    monkeypatch.setattr(incass, "materialize_incass_notice_header", fake_materialize)
    db = Mock()
    db.add.side_effect = lambda notice: state["calls"].append(("add", notice.source_notice_id))
    state["db"] = db
    return state


def _upsert(state, row: CapacitasInCassNoticeRow, **overrides):
    kwargs = {
        "subject_id": SUBJECT_ID,
        "identifier": "RSSMRA80A01H501U",
        "display_name": "ROSSI MARIO",
        "row": row,
        "detail_info_html": "<p>new</p>",
        "detail_info_text": "new",
        "pdf_links_json": [{"label": "Avviso", "url": "u"}],
        "detail_payload": {"new": True},
    }
    kwargs.update(overrides)
    return incass._upsert_payment_notice(state["db"], **kwargs)


def _notice(**fields) -> AnagraficaPaymentNotice:
    return AnagraficaPaymentNotice(source_system="incass", source_notice_id=AVVISO, **fields)


@pytest.mark.parametrize("avviso", [None, ""])
def test_row_without_avviso_is_skipped(recorder, avviso) -> None:
    assert _upsert(recorder, CapacitasInCassNoticeRow(avviso=avviso)) is None
    assert recorder["calls"] == []


def test_new_notice_is_looked_up_added_and_materialized_with_all_fields(recorder) -> None:
    row = CapacitasInCassNoticeRow(
        ID="row-7",
        Avviso=AVVISO,
        Anno="2025",
        Denominaz="ROSSI &amp; FIGLI",
        CodFisc="RSSMRA80A01H501U",
        DataPagamento="31/01/2026",
        DataScad="2025-12-31",
        IDLista="L1",
        DescrizioneLista="Ruolo 2025",
        Indir="VIA ROMA",
        Civ="3",
        Cap="09170",
        Citta="S&#39;ANNA",
        Prov="OR",
        Carico="100,00",
        Sgravio="0,00",
        Riscosso="40,00",
        Differenza="60,00",
        Riporto="1,00",
        Rateizzato="60,00",
        Annullato="0,00",
        TipAna="F",
        UltimoInvio="01/02/2026",
        StatoPag="R",
        stato_pagamento_label="Rateizzato senza pagamenti",
        detail_url="https://incass.test/d",
    )

    status = _upsert(recorder, row)

    assert recorder["calls"] == [
        ("find", "incass", AVVISO),
        ("add", AVVISO),
        ("materialize", AVVISO),
    ]
    notice = recorder["db"].add.call_args.args[0]
    expected = {
        "source_system": "incass",
        "source_notice_id": AVVISO,
        "subject_id": SUBJECT_ID,
        "source_internal_id": "row-7",
        "codice_fiscale": "RSSMRA80A01H501U",
        "partita_iva": None,
        "display_name": "ROSSI & FIGLI",
        "anno": "2025",
        "stato_code": "R",
        "stato_label": "Rateizzato senza pagamenti",
        "data_scadenza": date(2025, 12, 31),
        "data_pagamento": date(2026, 1, 31),
        "tipo_anagrafica": "F",
        "ultimo_invio": "01/02/2026",
        "lista_id": "L1",
        "lista_descrizione": "Ruolo 2025",
        "indirizzo": "VIA ROMA 3",
        "cap": "09170",
        "citta": "S'ANNA",
        "provincia": "OR",
        "importo_carico": "100,00",
        "importo_sgravio": "0,00",
        "importo_riscosso": "40,00",
        "importo_residuo": "60,00",
        "importo_riporto": "1,00",
        "importo_rateizzato": "60,00",
        "importo_annullato": "0,00",
        "detail_url": "https://incass.test/d",
        "detail_info_html": "<p>new</p>",
        "detail_info_text": "new",
        "pdf_links_json": [{"label": "Avviso", "url": "u"}],
        "raw_detail_json": {"new": True},
        "raw_row_json": row.model_dump(mode="json", by_alias=True),
    }
    assert {field: getattr(notice, field) for field in expected} == expected
    assert notice.synced_at is not None
    assert status == incass.PaymentNoticeSyncStatus(
        status="paid", previous_status=None, changed=False, newly_paid=False
    )


def test_passed_existing_notice_skips_lookup_and_add(recorder) -> None:
    existing = _notice(subject_id=SUBJECT_ID, importo_residuo="10,00")
    recorder["found"] = _notice()

    _upsert(recorder, CapacitasInCassNoticeRow(Avviso=AVVISO), existing=existing)

    assert recorder["calls"] == [("materialize", AVVISO)]
    assert existing.importo_residuo is None


def test_found_notice_is_updated_without_add(recorder) -> None:
    found = _notice(subject_id=None)
    recorder["found"] = found

    _upsert(recorder, CapacitasInCassNoticeRow(Avviso=AVVISO, Differenza="5,00"))

    assert recorder["calls"] == [("find", "incass", AVVISO), ("materialize", AVVISO)]
    assert (found.subject_id, found.importo_residuo) == (SUBJECT_ID, "5,00")


def test_notice_owned_by_another_subject_raises_before_writing(recorder) -> None:
    other = uuid.uuid4()
    found = _notice(subject_id=other, importo_residuo="10,00")
    recorder["found"] = found

    with pytest.raises(ValueError, match="già assegnato"):
        _upsert(recorder, CapacitasInCassNoticeRow(Avviso=AVVISO))

    assert recorder["calls"] == [("find", "incass", AVVISO)]
    assert (found.subject_id, found.importo_residuo) == (other, "10,00")


@pytest.mark.parametrize(
    ("preserve", "pdf_links", "expected"),
    [
        (True, [{"label": "Avviso"}], HEAVY),
        (True, [], HEAVY),
        (
            False,
            [{"label": "Avviso"}],
            {
                "detail_info_html": "<p>new</p>",
                "detail_info_text": "new",
                "pdf_links_json": [{"label": "Avviso"}],
                "raw_detail_json": {"new": True},
            },
        ),
        (
            False,
            [],
            {
                "detail_info_html": "<p>new</p>",
                "detail_info_text": "new",
                "pdf_links_json": None,
                "raw_detail_json": {"new": True},
            },
        ),
    ],
)
def test_heavy_fields_are_overwritten_unless_preserved(
    recorder, preserve, pdf_links, expected
) -> None:
    existing = _notice(subject_id=SUBJECT_ID, **HEAVY)

    _upsert(
        recorder,
        CapacitasInCassNoticeRow(Avviso=AVVISO),
        existing=existing,
        pdf_links_json=pdf_links,
        preserve_heavy_fields=preserve,
    )

    assert {field: getattr(existing, field) for field in HEAVY} == expected
    assert existing.raw_row_json["Avviso"] == AVVISO


@pytest.mark.parametrize(
    ("row_fields", "identifier", "display_name", "expected"),
    [
        ({}, "RSSMRA80A01H501U", "ROSSI", ("RSSMRA80A01H501U", None, "ROSSI")),
        (
            {"CodFisc": "", "Denominaz": ""},
            "01234567890",
            "ACME",
            ("01234567890", "01234567890", "ACME"),
        ),
        (
            {"CodFisc": "BNCLGU70A01H501X"},
            "01234567890",
            "ACME",
            ("BNCLGU70A01H501X", "01234567890", "ACME"),
        ),
        ({"Denominaz": "D&#39;ARCO"}, "0123456789", "X", ("0123456789", None, "D'ARCO")),
        ({}, "012345678901", "X", ("012345678901", None, "X")),
        ({}, "0123456789A", "X", ("0123456789A", None, "X")),
    ],
)
def test_identity_fields_fall_back_to_subject_identifier(
    recorder, row_fields, identifier, display_name, expected
) -> None:
    existing = _notice(subject_id=SUBJECT_ID)

    _upsert(
        recorder,
        CapacitasInCassNoticeRow(Avviso=AVVISO, **row_fields),
        existing=existing,
        identifier=identifier,
        display_name=display_name,
    )

    assert (existing.codice_fiscale, existing.partita_iva, existing.display_name) == expected


@pytest.mark.parametrize(
    ("previous", "row_fields", "expected"),
    [
        (
            {"importo_residuo": "50,00", "importo_riscosso": "50,00"},
            {"Differenza": "0,00"},
            ("partial", "paid", True, True),
        ),
        ({"importo_residuo": "100,00"}, {"Differenza": "0,00"}, ("unpaid", "paid", True, True)),
        ({"importo_residuo": "0,00"}, {"Differenza": "0,00"}, ("paid", "paid", False, False)),
        (
            {"importo_residuo": "100,00"},
            {"Riscosso": "10,00", "Differenza": "90,00"},
            ("unpaid", "partial", True, False),
        ),
        (
            {"importo_residuo": "100,00"},
            {"Differenza": "100,00"},
            ("unpaid", "unpaid", False, False),
        ),
        ({"importo_residuo": "0,00"}, {"Differenza": "100,00"}, ("paid", "unpaid", True, False)),
    ],
)
def test_sync_status_reports_transition_from_previous_fields(
    recorder, previous, row_fields, expected
) -> None:
    existing = _notice(subject_id=SUBJECT_ID, **previous)

    status = _upsert(
        recorder, CapacitasInCassNoticeRow(Avviso=AVVISO, **row_fields), existing=existing
    )

    prev, current, changed, newly_paid = expected
    assert status == incass.PaymentNoticeSyncStatus(
        status=current, previous_status=prev, changed=changed, newly_paid=newly_paid
    )
