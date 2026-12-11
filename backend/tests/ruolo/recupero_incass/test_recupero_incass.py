"""Recupero dagli export inCASS: tutti i nominativi e i numeri sono inventati."""

import json
import runpy
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from openpyxl import Workbook, load_workbook
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloTributiReminderBatch,
    RuoloTributiReminderBatchItem,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.recupero_incass import apply as apply_module
from app.modules.ruolo.recupero_incass.apply import RecoveryConflict, apply_plan, restore
from app.modules.ruolo.recupero_incass.plan import BREAKDOWN, NEW, UPDATE, build_plan, is_newer
from app.modules.ruolo.recupero_incass.report import write_report
from app.modules.ruolo.recupero_incass.status import payment_status
from app.modules.ruolo.recupero_incass.workbook import AMOUNTS, money, read_rows, read_snapshot
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPaymentNotice,
    AnagraficaPerson,
    AnagraficaSubject,
)
from scripts import recupero_incass_excel as cli
from tests.ruolo.poste_dispatch_fixtures import dispatch_metadata

SNAPSHOT = datetime(2026, 12, 10, 17, 34, tzinfo=UTC)
ROSSI, BIANCHI, VERDI, DITTA = (
    "RSSMRA80A01H501U",
    "BNCLCU80A01H501X",
    "VRDGPP80A01H501Z",
    "01234567890",
)
HEADERS = [
    "Reso", "Anno", "Indirizzo", "Avviso", "Cod.Fiscale", *AMOUNTS, "Data Scad.",
    "Data Pagamento", "Tipo Anag.", "Denominazione", "Indirizzo", "Civico", "Sub Civico", "CAP",
    "Citta`", "Provincia", "Tipo Invio", "IDLista",
]  # fmt: skip


def excel_row(avviso, tax_code, year="2023", paid_on="", **amounts):
    values = {
        "Avviso": avviso,
        "Anno": year,
        "Cod.Fiscale": tax_code,
        "Denominazione": "NOME  DI PROVA",
        "Data Scad.": datetime(2024, 7, 15),
        "Data Pagamento": paid_on,
        "Tipo Anag.": "F",
        "Civico": "1",
        "CAP": "00100",
        "Citta`": "PROVA",
        "Provincia": "PR",
        "Tipo Invio": "ORD",
        "IDLista": "2023.02",
        **dict.fromkeys(AMOUNTS, 0),
        **amounts,
    }
    row = [values.get(header) for header in HEADERS]
    row[2], row[HEADERS.index("Provincia") - 5] = "PARTITA", "VIA DI PROVA"
    return row


def save(path, headers, rows):
    book = Workbook()
    for row in (headers, *rows):
        book.active.append(row)
    book.save(path)


@pytest.fixture
def engine():
    dispatch_metadata()
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            table
            for table in Base.metadata.sorted_tables
            if table.name.startswith(("ana_", "ruolo_", "application_users", "poste_"))
            or table.name in {"cat_particelle", "cat_comuni"}
        ],
    )
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine):
    with Session(engine) as session:
        yield session


def add_subject(db, tax_code, review=False):
    company = len(tax_code) == 11
    subject = AnagraficaSubject(
        id=uuid.uuid4(),
        subject_type="company" if company else "person",
        source_name_raw="PROVA",
        requires_review=review,
    )
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaCompany(subject_id=subject.id, ragione_sociale="PROVA", partita_iva=tax_code)
        if company
        else AnagraficaPerson(
            subject_id=subject.id, cognome="Prova", nome="Uno", codice_fiscale=tax_code
        )
    )
    db.flush()
    return subject.id


def add_notice(db, avviso, subject_id, tax_code, **values):
    amounts = {name: "0" for name in AMOUNTS.values()}
    notice = AnagraficaPaymentNotice(
        source_system="incass",
        source_notice_id=avviso,
        subject_id=subject_id,
        codice_fiscale=tax_code,
        display_name="NOME DI PROVA",
        lista_id="2023.02",
        lista_descrizione="Ruolo 2023",
        synced_at=datetime(2026, 11, 28, tzinfo=UTC),
        raw_row_json={"Avviso": avviso, "Carico": "100"},
        **({"anno": "2023", "stato_label": "Non pagato"} | amounts | values),
    )
    db.add(notice)
    db.flush()
    return notice


def add_role(db, avviso, total, tax_code=ROSSI, **values):
    job = RuoloImportJob(id=uuid.uuid4(), anno_tributario=2023, filename="prova")
    db.add(job)
    db.flush()
    role = RuoloAvviso(
        import_job_id=job.id,
        codice_cnc=f"01.{avviso[:-1]}",
        anno_tributario=2023,
        codice_fiscale_raw=tax_code,
        importo_totale_euro=total,
        **values,
    )
    db.add(role)
    db.flush()
    return role


PAID = "020230000000011"
NEW_ROLE = "020230000000022"
NEW_SPECIAL = "078900000000033"
EMPTY_ROLE = "020230000000044"
UNBALANCED = "020230000000055"
MOVED_FROM, MOVED_TO = "025250000000066", "020230000000077"
LOST = "025250000000088"
WRONG_OWNER, NEWER, SAME = "020230000000099", "020230000000100", "020230000000111"
GONE, BROKEN, TWICE = "078900000000122", "078900000000133", "020230000000144"
TO_REVIEW, UNKNOWN, NO_CODE = "020230000000155", "020230000000166", "020230000000177"
AMBIGUOUS = "020230000000188"


@pytest.fixture
def folder(tmp_path):
    folder = tmp_path / "export"
    folder.mkdir()
    paid_on = datetime(2026, 12, 1)
    rows = [
        excel_row(PAID, ROSSI, paid_on=paid_on, Carico=100, Riscosso=-100),
        excel_row(NEW_ROLE, ROSSI, Carico=50.5, Differenza=50.5),
        excel_row(NEW_SPECIAL, DITTA, "7890", paid_on, Carico=30, Riscosso=-30),
        excel_row(MOVED_FROM, BIANCHI, "2525", paid_on, Carico=70, Sgravio=-70),
        excel_row(MOVED_TO, BIANCHI, paid_on="01/12/2026", Carico=70, Riscosso=-70),
        excel_row(LOST, VERDI, "2525", paid_on, Carico=80, Sgravio=-80),
        excel_row(WRONG_OWNER, VERDI, Carico=100, Riscosso=-100),
        excel_row(NEWER, ROSSI, Carico=100, Riscosso=-100),
        excel_row(SAME, ROSSI, Carico=100, Differenza=100),
        excel_row(TWICE, ROSSI, Carico=1),
        excel_row(TWICE, ROSSI, Carico=2),
        excel_row(TO_REVIEW, "NREGNN80A01H501K", Carico=5, Differenza=5),
        excel_row(UNKNOWN, "GLLGNN80A01H501K", Carico=5, Differenza=5),
        excel_row(AMBIGUOUS, "99999999999", Carico=5, Differenza=5),
        excel_row(NO_CODE, "P", Carico=5, Differenza=5),
        ["\n", BROKEN, "x", "-9,99"],
        ["\n"],
    ]
    save(folder / "incass_ricerca_avvisi_2023.xlsx", HEADERS, rows)
    save(
        folder / "incass_avvisi_minuta_2023.xlsx",
        ["Avviso", "T648", "T668", "T985"],
        [
            [NEW_ROLE, 20, 0, 30.5],
            [EMPTY_ROLE, 60, None, 40],
            [UNBALANCED, 60, 0, 0],
            [SAME, 0, 0, 0],
            ["totale", 1, 1, 1],
        ],
    )
    return folder


@pytest.fixture
def seeded(db):
    rossi, bianchi, verdi = (add_subject(db, code) for code in (ROSSI, BIANCHI, VERDI))
    add_subject(db, DITTA)
    add_subject(db, "NREGNN80A01H501K", review=True)
    for _ in range(2):
        subject = AnagraficaSubject(
            id=uuid.uuid4(), subject_type="company", source_name_raw="DOPPIA"
        )
        db.add(subject)
        db.flush()
        db.add(
            AnagraficaCompany(
                subject_id=subject.id,
                ragione_sociale="DOPPIA",
                partita_iva=f"8888888888{_}",
                codice_fiscale="99999999999",
            )
        )
    open_amounts = {"importo_carico": "100", "importo_residuo": "100"}
    add_notice(db, PAID, rossi, ROSSI, **open_amounts)
    add_notice(db, SAME, rossi, ROSSI, **open_amounts)
    add_notice(db, WRONG_OWNER, rossi, ROSSI, **open_amounts)
    add_notice(db, GONE, rossi, ROSSI, anno="7890", importo_carico="9", importo_residuo="9")
    newer = add_notice(db, NEWER, rossi, ROSSI, **open_amounts)
    newer.synced_at = datetime(2026, 12, 10, 21, tzinfo=UTC)
    collected = {"stato_label": "Pagato", "data_pagamento": date(2025, 5, 1), "anno": "2525"}
    add_notice(
        db, MOVED_FROM, bianchi, BIANCHI, importo_carico="70", importo_riscosso="-70", **collected
    )
    add_notice(db, MOVED_TO, bianchi, BIANCHI, importo_carico="70", importo_residuo="70")
    add_notice(db, LOST, verdi, VERDI, importo_carico="80", importo_riscosso="-80", **collected)
    paid_role = add_role(db, PAID, Decimal("100"), importo_totale_0648=Decimal("100"))
    add_role(db, EMPTY_ROLE, Decimal("100"))
    add_role(db, UNBALANCED, Decimal("100"))
    add_role(db, SAME, Decimal("100"))
    add_role(db, GONE, Decimal("9"))
    batch = RuoloTributiReminderBatch(id=uuid.uuid4(), title="Prova", filters_json={})
    db.add(batch)
    db.flush()
    for ids, payload in (([str(paid_role.id)], {"notice_number": "SOLL-1"}), (None, None)):
        db.add(
            RuoloTributiReminderBatchItem(
                batch_id=batch.id,
                codice_fiscale=ROSSI,
                status="generated",
                avviso_ids_json=ids,
                payload_json=payload,
            )
        )
    db.commit()
    return db


def by_number(changes):
    return {change.avviso: change for change in changes}


def notice_of(db, avviso):
    return db.scalar(
        select(AnagraficaPaymentNotice).where(AnagraficaPaymentNotice.source_notice_id == avviso)
    )


def role_of(db, avviso):
    return db.scalar(select(RuoloAvviso).where(RuoloAvviso.codice_cnc == f"01.{avviso[:-1]}"))


def amounts(**values):
    return dict.fromkeys(AMOUNTS.values(), Decimal(0)) | {
        f"importo_{name}": Decimal(value) for name, value in values.items()
    }


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ({"carico": 10, "residuo": 10}, "Non pagato"),
        ({"carico": 10, "riscosso": -10}, "Pagato"),
        ({"carico": 10, "riscosso": -4, "residuo": 6}, "Parzialmente pagato"),
        ({"carico": 10, "sgravio": -4, "residuo": 6}, "Parzialmente pagato"),
        ({"carico": 10, "sgravio": -10}, "Totalmente sgravato"),
        ({"carico": 10, "riscosso": -20, "residuo": -10}, "Con esubero"),
        ({"carico": 10, "annullato": 10}, "Annullato"),
        ({"rateizzato": 11, "annullato": 10, "residuo": 11}, "Rateizzato senza pagamenti"),
        ({"rateizzato": 11, "riscosso": -5, "residuo": 6}, "Rateizzato e pagato in parte"),
        ({"rateizzato": 11, "riscosso": -11}, "Rateizzato totalmente pagato"),
        ({}, None),
    ],
)
def test_status_is_derived_from_amounts(values, expected):
    assert payment_status(amounts(**values)) == expected


def test_money_rejects_unreadable_values():
    assert money("1.234,50") == Decimal("1234.50")
    with pytest.raises(ValueError, match="Importo non leggibile"):
        money("dieci")


def test_snapshot_requires_expected_files_and_columns(tmp_path):
    with pytest.raises(ValueError, match="Nessun export"):
        read_snapshot(tmp_path)
    save(tmp_path / "altro.xlsx", ["Avviso"], [])
    with pytest.raises(ValueError, match="colonne mancanti"):
        read_rows(tmp_path / "altro.xlsx", {"Avviso", "Carico"})


def test_snapshot_uses_delivery_address_and_sets_aside_ambiguous_rows(folder):
    snapshot = read_snapshot(folder)
    assert snapshot.notices[PAID].indirizzo == "VIA DI PROVA 1"
    assert snapshot.duplicates == [TWICE]
    assert snapshot.broken == [BROKEN]
    assert TWICE not in snapshot.notices


def test_plan_classifies_every_notice(seeded, folder):
    plan = build_plan(seeded, read_snapshot(folder), SNAPSHOT)
    assert set(by_number(plan.of(UPDATE))) == {PAID, MOVED_FROM, MOVED_TO}
    assert set(by_number(plan.of(NEW))) == {NEW_ROLE, NEW_SPECIAL}
    assert set(by_number(plan.of(BREAKDOWN))) == {EMPTY_ROLE}
    assert [change.avviso for change in plan.held] == [LOST]
    assert {item.avviso: item.motivo for item in plan.excluded} == {
        TWICE: "Avviso ripetuto nell'export",
        BROKEN: "Riga spezzata nell'export",
        GONE: "Presente in GAIA ma non nell'export",
        WRONG_OWNER: "Codice fiscale diverso da quello in GAIA",
        NEWER: "Già aggiornato in GAIA dopo l'export",
        TO_REVIEW: "Anagrafica da revisionare in GAIA",
        UNKNOWN: "Anagrafica assente in GAIA",
        AMBIGUOUS: "Anagrafica non univoca o con codice non valido",
        NO_CODE: "Codice fiscale mancante o non valido",
        UNBALANCED: "Ripartizione che non quadra",
    }
    paid = by_number(plan.changes)[PAID]
    assert (paid.before["stato_label"], paid.after["stato_label"]) == ("Non pagato", "Pagato")
    assert paid.after["data_pagamento"] == "2026-12-01"


def test_review_subjects_are_included_only_on_request(seeded, folder):
    snapshot = read_snapshot(folder)
    strict = build_plan(seeded, snapshot, SNAPSHOT)
    wide = build_plan(seeded, snapshot, SNAPSHOT, include_review=True)
    assert TO_REVIEW in by_number(wide.of(NEW))
    assert strict.digest() != wide.digest()
    assert strict.digest() == build_plan(seeded, snapshot, SNAPSHOT).digest()


def test_notice_never_synced_is_not_newer():
    assert not is_newer(None, SNAPSHOT)
    assert is_newer(datetime(2026, 12, 11, tzinfo=UTC), SNAPSHOT)


def test_report_lists_changes_holds_and_reminders(seeded, folder, tmp_path):
    reminder = seeded.scalar(
        select(RuoloTributiReminderBatchItem).where(
            RuoloTributiReminderBatchItem.payload_json["notice_number"].as_string() == "SOLL-1"
        )
    )
    seeded.add(
        PosteDispatchItem(
            lot_id=uuid.uuid4(),
            batch_item_id=reminder.id,
            notice_number="SOLL-1",
            shipment_name="SOLL-1",
            status="draft_created",
            recipient={},
            artifact_sha256="0" * 64,
            artifact_size=1,
        )
    )
    seeded.flush()
    plan = build_plan(seeded, read_snapshot(folder), SNAPSHOT)
    path = tmp_path / "prova.xlsx"
    counts = write_report(seeded, plan, path)
    assert counts["Solleciti coinvolti"] == 1
    assert counts["Contribuenti con incassi spostati"] == 2
    assert counts["Contribuenti sospesi per incasso diminuito"] == 1
    assert path.stat().st_mode & 0o777 == 0o600
    book = load_workbook(path)
    assert [cell.value for cell in book["Solleciti"][2]] == [
        "SOLL-1", PAID, "2023", 100, 0, "draft_created",
    ]  # fmt: skip
    assert [row[4] for row in book["Incassi spostati"].iter_rows(min_row=2, values_only=True)] == [
        "Da applicare",
        "Sospeso: incasso diminuito, da verificare",
    ]


def test_apply_then_restore_returns_to_previous_values(seeded, folder, tmp_path):
    snapshot = read_snapshot(folder)
    plan = build_plan(seeded, snapshot, SNAPSHOT)
    backup = tmp_path / "copia.json"
    apply_plan(seeded, plan, snapshot, backup)
    seeded.commit()

    paid = notice_of(seeded, PAID)
    assert (paid.importo_riscosso, paid.importo_residuo) == ("-100", "0")
    assert paid.raw_row_json["Riscosso"] == "-100"
    assert paid.raw_row_json["DataPagamento"] == "01/12/2026"
    assert paid.raw_row_json["recupero_excel"] == SNAPSHOT.isoformat()
    created = notice_of(seeded, NEW_ROLE)
    assert (created.importo_carico, created.lista_descrizione) == ("50.5", "Ruolo 2023")
    assert created.detail_url.endswith(f"?avviso={NEW_ROLE}")
    role = role_of(seeded, NEW_ROLE)
    assert (role.importo_totale_0648, role.importo_totale_0668) == (Decimal("20"), None)
    assert notice_of(seeded, NEW_SPECIAL).partita_iva == DITTA
    assert role_of(seeded, NEW_SPECIAL) is None
    assert role_of(seeded, EMPTY_ROLE).importo_totale_0985 == Decimal("40")
    assert notice_of(seeded, LOST).importo_riscosso == "-80"
    assert backup.stat().st_mode & 0o777 == 0o600
    assert build_plan(seeded, snapshot, SNAPSHOT).changes == []

    assert restore(seeded, backup) == len(plan.changes)
    seeded.commit()
    assert notice_of(seeded, PAID).raw_row_json == {"Avviso": PAID, "Carico": "100"}
    assert notice_of(seeded, NEW_ROLE) is None
    assert role_of(seeded, NEW_ROLE) is None
    assert build_plan(seeded, snapshot, SNAPSHOT).digest() == plan.digest()


def test_new_notice_keeps_an_existing_role(seeded, folder, tmp_path):
    role = add_role(seeded, NEW_ROLE, Decimal("50.5"), importo_totale_0648=Decimal("50.5"))
    snapshot = read_snapshot(folder)
    backup = tmp_path / "copia.json"
    apply_plan(seeded, build_plan(seeded, snapshot, SNAPSHOT), snapshot, backup)
    assert role.importo_totale_0648 == Decimal("50.5")
    restore(seeded, backup)
    assert role_of(seeded, NEW_ROLE) is not None


def test_apply_refuses_data_changed_after_the_trial(seeded, folder, tmp_path):
    snapshot = read_snapshot(folder)
    plan = build_plan(seeded, snapshot, SNAPSHOT)
    notice_of(seeded, PAID).importo_residuo = "90"
    with pytest.raises(RecoveryConflict, match="cambiato dopo la prova"):
        apply_plan(seeded, plan, snapshot, tmp_path / "a.json")
    seeded.rollback()
    role_of(seeded, EMPTY_ROLE).importo_totale_0648 = Decimal("1")
    with pytest.raises(RecoveryConflict, match="Ripartizione"):
        apply_plan(seeded, plan, snapshot, tmp_path / "b.json")
    assert not list(tmp_path.glob("*.json"))


@pytest.mark.parametrize("target", [PAID, EMPTY_ROLE])
def test_restore_refuses_data_changed_after_the_recovery(seeded, folder, tmp_path, target):
    snapshot = read_snapshot(folder)
    backup = tmp_path / "copia.json"
    notice_of(seeded, PAID).synced_at = None
    plan = build_plan(seeded, snapshot, SNAPSHOT)
    apply_plan(seeded, plan, snapshot, backup)
    if target == PAID:
        notice_of(seeded, PAID).importo_residuo = "1"
    else:
        role_of(seeded, EMPTY_ROLE).importo_totale_0648 = Decimal("1")
    with pytest.raises(RecoveryConflict, match="dopo il recupero"):
        restore(seeded, backup)


def test_backup_never_overwrites_a_previous_one(tmp_path):
    path = tmp_path / "copia.json"
    path.write_text("{}")
    with pytest.raises(FileExistsError):
        apply_module._write_backup(path, {})


def test_cli_trial_apply_and_restore(engine, seeded, folder, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(cli, "SessionLocal", lambda: Session(engine))
    common = [
        "--cartella", str(folder), "--fotografia", SNAPSHOT.isoformat(),
        "--report", str(tmp_path / "r.xlsx"),
    ]  # fmt: skip
    backup = tmp_path / "copia.json"
    assert cli.main(common) == 0
    output = capsys.readouterr().out
    assert "nessuna modifica scritta" in output
    digest = next(line for line in output.splitlines() if line.startswith("Impronta")).split()[1]
    assert cli.main([*common, "--applica", "sbagliata", "--copia", str(backup)]) == 2
    assert not backup.exists()
    assert cli.main([*common, "--applica", digest, "--copia", str(backup)]) == 0
    assert json.loads(backup.read_text())["impronta"] == digest
    assert cli.main(["--ripristina", str(backup)]) == 0
    seeded.expire_all()
    assert notice_of(seeded, PAID).importo_residuo == "100"


@pytest.mark.parametrize(
    "arguments",
    [
        [],
        ["--cartella", "x", "--report", "r", "--fotografia", "2026-12-10T17:34:00"],
        [
            "--cartella",
            "x",
            "--report",
            "r",
            "--fotografia",
            SNAPSHOT.isoformat(),
            "--applica",
            "a",
        ],
    ],
)
def test_cli_rejects_incomplete_arguments(arguments):
    with pytest.raises(SystemExit):
        cli.parse_args(arguments)


def test_cli_runs_as_a_script(monkeypatch):
    monkeypatch.setattr("sys.argv", ["recupero_incass_excel.py"])
    with pytest.raises(SystemExit) as stopped:
        runpy.run_path(cli.__file__, run_name="__main__")
    assert stopped.value.code == 2
