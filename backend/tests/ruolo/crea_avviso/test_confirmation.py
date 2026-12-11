"""Confirming a «Crea avviso» draft writes the avviso and prints its definitive GAIA notice."""

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.crea_avviso import (
    confirmation,
    confirmation_document,
    confirmation_records,
    drafts,
)
from app.modules.ruolo.crea_avviso.errors import Conflict, NotFound
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice, RuoloNoticeRate
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloParticella,
    RuoloPartita,
    RuoloTributiReminderBatch,
    RuoloTributiReminderBatchItem,
)
from app.modules.ruolo.notice_register_models import NoticeDocument, NoticePosition
from app.modules.ruolo.tributi_policy_model import RuoloTributiCalculationPolicy

from .fixtures_parcels import add_ruolo_avviso, sqlite_session
from .test_drafts import TAX_CODE, World, build_world

RENDERER = "app.modules.ruolo.tributi_repositories.generate_batch_reminder_pdf"


@pytest.fixture
def renders(monkeypatch: pytest.MonkeyPatch) -> list[tuple[dict, Path]]:
    calls: list[tuple[dict, Path]] = []

    def render(payload: dict, *, output_path: Path) -> None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(f"%PDF-1.4 render {len(calls) + 1}".encode())
        calls.append((payload, output_path))

    monkeypatch.setattr(RENDERER, render)
    return calls


@pytest.fixture
def make_world(tmp_path: Path) -> Iterator:
    with sqlite_session() as db:
        yield lambda *years: build_world(db, tmp_path, *years)


def _policy(world: World, year: int, **fields) -> None:
    world.db.add(
        RuoloTributiCalculationPolicy(
            name=f"Regola {year}",
            year_from=year,
            year_to=year,
            bollettino_causale="801",
            bollettino_esercizio=str(year),
            **{"payment_due_date": date(2027, 3, 31), **fields},
        )
    )
    world.db.flush()


def _confirmed(world: World, anno: int):
    draft = drafts.create_draft(world.db, world.data(anno), actor_id=world.actor_id)
    world.db.commit()
    return confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)


def _item(world: World, out) -> RuoloTributiReminderBatchItem:
    return world.db.get(RuoloTributiReminderBatchItem, out.batch_item_id)


def test_confirmation_writes_the_avviso_prints_and_registers_it(make_world, renders) -> None:
    world = make_world(2024)
    out = _confirmed(world, 2024)
    row = world.db.get(RuoloCreatedNotice, out.id)
    avviso = world.db.get(RuoloAvviso, out.avviso_id)
    assert (out.status, row.confirmed_by, out.document_available) == (
        "confirmed",
        world.actor_id,
        True,
    )
    assert out.codice_cnc == avviso.codice_cnc == f"GAIA.2024.{out.id.hex[:8].upper()}"
    assert (avviso.codice_fiscale_raw, avviso.nominativo_raw, avviso.residenza_raw) == (
        TAX_CODE,
        "ROSSI MARIO",
        "VIA ROMA 1 09170 ORISTANO",
    )
    assert (avviso.importo_totale_euro, avviso.importo_totale_0648) == (
        Decimal("521.40"),
        Decimal("304.20"),
    )
    job = world.db.get(RuoloImportJob, avviso.import_job_id)
    assert job.params_json == {"source": "crea_avviso", "draft_id": str(out.id)}
    partita = world.db.scalar(select(RuoloPartita).where(RuoloPartita.avviso_id == avviso.id))
    particella = world.db.scalar(
        select(RuoloParticella).where(RuoloParticella.partita_id == partita.id)
    )
    assert (particella.foglio, particella.particella) == ("1", "100")
    assert (particella.coltura, particella.sup_irrigata_ha) == (None, None)
    # Units of the imported rows: square metres and ares.
    assert (particella.sup_catastale_are, particella.sup_catastale_ha) == (
        Decimal("1000.0000"),
        Decimal("10.0000"),
    )
    assert (particella.cat_particella_match_status, particella.importo_manut) == (
        "exact_no_sub",
        Decimal("304.20"),
    )

    item = _item(world, out)
    assert item.status == "generated" and out.notice_number.startswith("1202624")
    [(payload, path)] = renders
    assert payload["notice_number"] == out.notice_number
    assert payload["avvisi"][0]["partite"][0]["particelle"][0]["foglio"] == "1"
    assert path == Path(world.tmp_path / "archivio" / TAX_CODE / "solleciti" / path.name)
    document = world.db.scalar(select(NoticeDocument))
    assert (document.source_system, document.document_number) == (
        "gaia_batch_item",
        out.notice_number,
    )
    assert world.db.scalar(select(NoticePosition.avviso_id)) == avviso.id
    assert confirmation.document(world.db, out.id) == (b"%PDF-1.4 render 1", path.name)


@pytest.mark.parametrize("anno", [2020, 2022, 2016])
def test_every_year_gets_a_definitive_registered_notice(make_world, renders, anno) -> None:
    """STEP (2020), reviewed draft (2022) and Agenzia Entrate (2016) years alike."""
    world = make_world(anno)
    out = _confirmed(world, anno)
    item = _item(world, out)
    batch = world.db.get(RuoloTributiReminderBatch, item.batch_id)
    assert (item.status, batch.status, batch.filters_json["gaia_private_draft"]) == (
        "generated",
        "generated",
        False,
    )
    assert world.db.scalar(select(NoticeDocument.document_number)) == out.notice_number
    assert out.notice_number.startswith(f"1{date.today().year}{anno % 100:02d}")
    assert confirmation.document(world.db, out.id)[0].startswith(b"%PDF")


def test_an_incass_numbered_year_still_gets_a_gaia_number(make_world, renders) -> None:
    world = make_world(2024)
    _policy(world, 2024, notice_number_source="incass")
    out = _confirmed(world, 2024)
    assert out.notice_number == f"1{date.today().year}2400001"
    assert _item(world, out).status == "generated"


def test_the_year_rule_adds_its_surcharge(make_world, renders) -> None:
    world = make_world(2024)
    _policy(world, 2024, surcharge_rate_percent=Decimal("10"))
    out = _confirmed(world, 2024)
    item = _item(world, out)
    assert (item.surcharge_amount, item.due_amount) == (Decimal("52.14"), Decimal("573.54"))
    assert renders[0][0]["surcharge_amount"] == "52.14 EUR"


def _assert_nothing_kept(world: World, draft_id) -> None:
    world.db.rollback()
    row = world.db.get(RuoloCreatedNotice, draft_id)
    assert (row.status, row.avviso_id) == ("draft", None)
    assert world.db.scalar(select(RuoloAvviso)) is None
    assert world.db.scalar(select(NoticeDocument)) is None


def test_a_failed_print_keeps_nothing(make_world, monkeypatch) -> None:
    world = make_world(2024)
    draft = drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    world.db.commit()

    def broken(payload: dict, *, output_path: Path) -> None:
        raise RuntimeError("Chromium non trovato")

    monkeypatch.setattr(RENDERER, broken)
    with pytest.raises(confirmation.GenerationFailed, match="Chromium non trovato") as error:
        confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)
    assert error.value.status == 502
    _assert_nothing_kept(world, draft.id)


def test_a_missing_archive_folder_or_rule_error_keeps_nothing(
    make_world, renders, monkeypatch
) -> None:
    world = make_world(2024)
    draft = drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    world.db.commit()
    monkeypatch.setattr(repo, "_resolve_subject_archive", lambda _db, _cf, sid: (sid, None))
    with pytest.raises(confirmation.GenerationFailed, match="Cartella archivio NAS mancante"):
        confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)
    _assert_nothing_kept(world, draft.id)

    monkeypatch.undo()
    _policy(world, 2024, payment_deadline_mode="notification_60_days", payment_due_date=None)
    world.db.commit()
    with pytest.raises(confirmation.GenerationFailed, match="Stampa dell'avviso non riuscita"):
        confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)
    assert renders == []


def test_rules_are_checked_again_at_confirmation(make_world, renders) -> None:
    world = make_world(2024)
    draft = drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    add_ruolo_avviso(world.db, 2024, tax_code=TAX_CODE)
    with pytest.raises(Conflict, match="avviso"):
        confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)
    assert renders == []


def test_only_drafts_can_be_confirmed(make_world, renders) -> None:
    world = make_world(2024)
    out = _confirmed(world, 2024)
    with pytest.raises(Conflict, match="stato confirmed"):
        confirmation.confirm_draft(world.db, out.id, actor_id=world.actor_id)
    with pytest.raises(Conflict, match="stato confirmed"):
        drafts.discard_draft(world.db, out.id, actor_id=world.actor_id)
    with pytest.raises(NotFound):
        confirmation.confirm_draft(world.db, uuid4(), actor_id=world.actor_id)


def test_documents_exist_only_for_confirmed_avvisi(make_world, renders, monkeypatch) -> None:
    world = make_world(2024)
    draft = drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    for draft_id in (draft.id, uuid4()):
        with pytest.raises(NotFound, match="non disponibile"):
            confirmation.document(world.db, draft_id)
    world.db.commit()
    out = confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)
    item = _item(world, out)
    row = world.db.get(RuoloCreatedNotice, out.id)

    item.generated_document_path = "/volume1/archivio/avviso.pdf"
    monkeypatch.setattr(repo, "read_remote_reminder_document", lambda path: b"%PDF nas")
    assert confirmation.document(world.db, out.id) == (b"%PDF nas", "avviso.pdf")

    def unreachable(path: object) -> bytes:
        raise OSError("NAS offline")

    monkeypatch.setattr(repo, "read_remote_reminder_document", unreachable)
    with pytest.raises(NotFound, match="NAS"):
        confirmation.document(world.db, out.id)

    item.generated_document_path = str(world.tmp_path / "sparito.pdf")
    assert confirmation_document.document_path(world.db, row) is None
    item.generated_document_path = None
    assert confirmation_document.document_path(world.db, row) is None
    row.batch_item_id = uuid4()
    assert confirmation_document.document_path(world.db, row) is None


def test_postgresql_confirmations_are_serialised_per_year() -> None:
    calls: list[tuple] = []
    bind = SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))
    db = SimpleNamespace(get_bind=lambda: bind, execute=lambda *args: calls.append(args))
    confirmation.lock_year(db, 2024)
    [(statement, params)] = calls
    assert "pg_advisory_xact_lock(hashtext(:key))" in str(statement)
    assert params == {"key": "ruolo-crea-avviso:2024"}


def test_an_irrigated_parcel_keeps_crop_and_irrigated_hectares(make_world, renders) -> None:
    world = make_world(2024)
    world.db.query(RuoloNoticeRate).one().costo_0668 = Decimal("40")
    data = world.data(
        coltura="PRATO-PASCOLO",
        seconda_coltura=True,
        sup_irrigata_mq=Decimal("12345"),
        distretto="1",
    )
    draft = drafts.create_draft(world.db, data, actor_id=world.actor_id)
    world.db.commit()
    confirmation.confirm_draft(world.db, draft.id, actor_id=world.actor_id)
    row = world.db.scalar(select(RuoloParticella))
    assert (row.coltura, row.sup_irrigata_ha) == ("PRATO-PA", Decimal("1.2345"))
    assert row.importo_irrig == Decimal("108.64")  # the utenza is in district 7: 40 x 2 x 1.1


def test_a_parcel_without_cadastral_surface_uses_the_taxed_one() -> None:
    line = SimpleNamespace(superficie_mq=None, sup_irrigabile_mq=Decimal("12345"))
    assert confirmation_records._cadastral_surface(line) == Decimal("12345")
