"""«Crea avviso» drafts: every rule is checked before saving, drafts change only while drafts."""

from collections.abc import Iterator
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy.orm import Session

from app.modules.ruolo.crea_avviso import drafts
from app.modules.ruolo.crea_avviso.errors import Conflict, Invalid, NotFound
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice, RuoloNoticeRate
from app.modules.ruolo.crea_avviso.schemas import DraftIn, DraftLineIn
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

from .fixtures_parcels import (
    add_capacitas_batch,
    add_parcel,
    add_ruolo_avviso,
    add_ruolo_parcel,
    add_user,
    add_utenza,
    sqlite_session,
)

TAX_CODE = "RSSMRA80A01H501U"


@dataclass
class World:
    db: Session
    actor_id: int
    subject_id: UUID
    parcels: list[UUID]
    tmp_path: Path

    def data(self, anno: int = 2024, **line) -> DraftIn:
        lines = [DraftLineIn(cat_particella_id=self.parcels[0], **line)]
        return DraftIn(anno_tributario=anno, subject_id=self.subject_id, lines=lines)


def add_person(
    db: Session, tmp_path: Path, tax_code: str = TAX_CODE, *, nas: bool = True
) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        source_name_raw="ROSSI MARIO",
        nas_folder_path=str(tmp_path / "archivio" / tax_code) if nas else None,
        nas_folder_letter="R",
    )
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=subject.id,
            cognome="ROSSI",
            nome="MARIO",
            codice_fiscale=tax_code,
            indirizzo="VIA ROMA 1",
            comune_residenza="ORISTANO",
            cap="09170",
        )
    )
    db.flush()
    return subject


def add_rate(db: Session, anno: int) -> None:
    db.add(
        RuoloNoticeRate(
            anno_tributario=anno,
            aliquota_0648=Decimal("0.003042"),
            aliquota_0985=Decimal("0.002172"),
        )
    )
    db.flush()


def build_world(db: Session, tmp_path: Path, *years: int) -> World:
    """A taxpayer, two parcels with a 100000 m2 Capacitas utenza (index 1.0) and the rates."""
    actor = add_user(db)
    subject = add_person(db, tmp_path)
    parcels = [add_parcel(db, "1", "100"), add_parcel(db, "1", "101")]
    for anno in years:
        add_rate(db, anno)
        batch = add_capacitas_batch(db, anno)
        for parcel in parcels:
            add_utenza(db, batch, parcel, sup_irrigabile_mq=Decimal("100000.00"))
    return World(db, actor.id, subject.id, [parcel.id for parcel in parcels], tmp_path)


@pytest.fixture
def world(tmp_path: Path) -> Iterator[World]:
    with sqlite_session() as db:
        yield build_world(db, tmp_path, 2024)


def test_preview_computes_amounts_without_saving(world: World) -> None:
    out = drafts.preview(world.db, world.data())
    assert (out.status, out.id, out.totale_0648, out.totale_0985) == (
        "preview",
        None,
        Decimal("304.20"),
        Decimal("217.20"),
    )
    assert world.db.query(RuoloCreatedNotice).count() == 0


def test_preview_needs_a_tax_code_and_the_year_rates(world: World) -> None:
    with pytest.raises(Invalid, match="Aliquote dell'anno 2023 non configurate"):
        drafts.preview(world.db, world.data(2023))
    anonymous = AnagraficaSubject(source_name_raw="SENZA CODICE")
    world.db.add(anonymous)
    world.db.flush()
    data = DraftIn(
        anno_tributario=2024,
        subject_id=anonymous.id,
        lines=[DraftLineIn(cat_particella_id=world.parcels[0])],
    )
    with pytest.raises(Invalid, match="codice fiscale"):
        drafts.preview(world.db, data)
    with pytest.raises(NotFound):
        drafts.preview(world.db, data.model_copy(update={"subject_id": uuid4()}))


def test_preview_needs_the_0985_rate(world: World) -> None:
    world.db.query(RuoloNoticeRate).one().aliquota_0985 = None
    with pytest.raises(Invalid, match="Aliquota 0985 dell'anno 2024 non configurata"):
        drafts.preview(world.db, world.data())


def test_a_taxpayer_already_on_the_ruolo_of_the_year_is_refused(world: World) -> None:
    avviso = add_ruolo_avviso(world.db, 2024, tax_code=TAX_CODE)
    with pytest.raises(Conflict) as error:
        drafts.preview(world.db, world.data())
    [issue] = error.value.detail["issues"]
    assert (issue["code"], issue["avviso_id"]) == ("avviso_esistente", str(avviso.id))
    assert error.value.message == issue["message"]


def test_parcels_on_another_avviso_are_refused_with_their_conflicts(world: World) -> None:
    other = add_ruolo_avviso(world.db, 2024, tax_code="VRDLGU80A01H501X", nominativo="VERDI")
    add_ruolo_parcel(world.db, other, "1", "100")
    with pytest.raises(Conflict) as error:
        drafts.preview(world.db, world.data())
    [conflict] = error.value.detail["conflicts"]
    assert conflict["cat_particella_id"] == str(world.parcels[0])
    assert (conflict["avviso_id"], conflict["reason"]) == (str(other.id), "same")


def test_draft_lifecycle_create_update_list_get_discard(world: World) -> None:
    created = drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    assert (created.status, created.created_by, created.document_available) == (
        "draft",
        world.actor_id,
        False,
    )
    row = world.db.get(RuoloCreatedNotice, created.id)
    assert (row.codice_fiscale, row.totale) == (TAX_CODE, Decimal("521.40"))
    assert row.input_json["lines"][0]["cat_particella_id"] == str(world.parcels[0])

    updated = drafts.update_draft(
        world.db,
        created.id,
        world.data(importo_0668=Decimal("10.00"), motivazione="Consumo idrico"),
        actor_id=world.actor_id,
    )
    assert (updated.id, updated.totale) == (created.id, Decimal("531.40"))
    assert drafts.get_draft(world.db, created.id).totale_0668 == Decimal("10.00")

    [summary] = drafts.list_drafts(world.db, status="draft", anno=2024)
    assert (summary.id, summary.display_name, summary.totale) == (
        created.id,
        "ROSSI MARIO",
        Decimal("531.40"),
    )
    assert drafts.list_drafts(world.db, anno=2023) == []
    assert len(drafts.list_drafts(world.db)) == 1

    discarded = drafts.discard_draft(world.db, created.id, actor_id=world.actor_id)
    assert discarded.status == "discarded"
    with pytest.raises(Conflict, match="stato discarded"):
        drafts.update_draft(world.db, created.id, world.data(), actor_id=world.actor_id)
    with pytest.raises(Conflict, match="stato discarded"):
        drafts.discard_draft(world.db, created.id, actor_id=world.actor_id)
    # A discarded draft no longer blocks the taxpayer's year.
    assert drafts.create_draft(world.db, world.data(), actor_id=world.actor_id).status == "draft"


def test_a_second_draft_of_the_same_taxpayer_and_year_is_refused(world: World) -> None:
    first = drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    with pytest.raises(Conflict) as error:
        drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    assert error.value.detail["issues"][0]["draft_id"] == str(first.id)


def test_the_unique_index_is_the_last_guard_against_concurrent_drafts(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    drafts.create_draft(world.db, world.data(), actor_id=world.actor_id)
    allowed = drafts.eligibility.check_subject_year(world.db, "NESSUNO", 2024)
    monkeypatch.setattr(drafts.eligibility, "check_subject_year", lambda *_a, **_k: allowed)
    other_parcel = DraftIn(
        anno_tributario=2024,
        subject_id=world.subject_id,
        lines=[DraftLineIn(cat_particella_id=world.parcels[1])],
    )
    with pytest.raises(Conflict, match="Esiste già una bozza"):
        drafts.create_draft(world.db, other_parcel, actor_id=world.actor_id)


def test_unknown_drafts_are_not_found(world: World) -> None:
    with pytest.raises(NotFound, match="Bozza non trovata"):
        drafts.get_draft(world.db, uuid4())


def test_a_company_is_keyed_by_its_vat_number(world: World) -> None:
    company = AnagraficaSubject(source_name_raw="SOCIETA AGRICOLA", subject_type="company")
    world.db.add(company)
    world.db.flush()
    world.db.add(
        AnagraficaCompany(
            subject_id=company.id, ragione_sociale="SOCIETA AGRICOLA", partita_iva="12345678903"
        )
    )
    world.db.flush()
    data = world.data().model_copy(update={"subject_id": company.id})
    created = drafts.create_draft(world.db, data, actor_id=world.actor_id)
    assert world.db.get(RuoloCreatedNotice, created.id).codice_fiscale == "12345678903"
