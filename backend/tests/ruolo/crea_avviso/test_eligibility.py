"""RULE 1 (one avviso per taxpayer and year) and RULE 2 (parcel not on another's ruolo)."""

from decimal import Decimal
from uuid import uuid4

import pytest

from app.modules.ruolo.crea_avviso import eligibility
from app.modules.ruolo.crea_avviso import eligibility_conflicts as rule2
from app.modules.ruolo.crea_avviso.errors import NotFound

from .fixtures_parcels import (
    add_capacitas_batch,
    add_draft,
    add_incass_notice,
    add_parcel,
    add_ruolo_avviso,
    add_ruolo_parcel,
    add_utenza,
    draft_line,
    sqlite_session,
)

YEAR = 2025
CF = "RSSMRA80A01H501U"


@pytest.fixture
def db():
    with sqlite_session() as session:
        yield session


def search(db, **params):
    params = {"comune": "G113", "foglio": "1", **params}
    return eligibility.search_parcels(db, YEAR, **params)


def reasons(option):
    return [conflict.reason for conflict in option.conflicts]


# --- RULE 1 ------------------------------------------------------------------------------------


def test_subject_year_allowed_when_nothing_exists(db):
    add_ruolo_avviso(db, YEAR - 1, tax_code=CF)
    add_incass_notice(db, YEAR - 1, CF)
    add_incass_notice(db, YEAR, CF, notice_id="X1", source_system="capacitas")
    result = eligibility.check_subject_year(db, f" {CF.lower()} ", YEAR)
    assert result.allowed is True
    assert result.issues == []
    assert result.codice_fiscale == CF
    assert result.anno_tributario == YEAR


def test_subject_year_blocked_by_imported_avviso_with_sloppy_tax_code(db):
    avviso = add_ruolo_avviso(db, YEAR, tax_code=f" {CF[:8].lower()} {CF[8:]}")
    result = eligibility.check_subject_year(db, CF, YEAR)
    assert result.allowed is False
    [issue] = result.issues
    assert issue.code == "avviso_esistente"
    assert issue.avviso_id == avviso.id
    assert issue.codice_cnc == avviso.codice_cnc
    assert avviso.codice_cnc in issue.message


def test_subject_year_blocked_by_active_draft_unless_excluded(db):
    draft = add_draft(db, YEAR, [], tax_code=CF)
    add_draft(db, YEAR, [], tax_code="DISCARDED", status="discarded")
    [issue] = eligibility.check_subject_year(db, CF, YEAR).issues
    assert issue.code == "bozza_esistente"
    assert issue.draft_id == draft.id
    excluded = eligibility.check_subject_year(db, CF, YEAR, exclude_draft_id=draft.id)
    assert excluded.allowed is True


def test_subject_year_blocked_by_incass_notice_by_cf_or_vat(db):
    add_incass_notice(db, YEAR, f"{CF.lower()} ")
    add_incass_notice(db, YEAR, None, notice_id="020217801000001", partita_iva="01234567890")
    [issue] = eligibility.check_subject_year(db, CF, YEAR).issues
    assert issue.code == "avviso_incass_esistente"
    assert "020217801062586" in issue.message
    company = eligibility.check_subject_year(db, "01234567890", YEAR)
    assert [item.code for item in company.issues] == ["avviso_incass_esistente"]


# --- Parcel search -----------------------------------------------------------------------------


def test_search_filters_comune_foglio_and_orders_numerically(db):
    add_parcel(db, particella="10")
    add_parcel(db, particella="9", subalterno="2")
    add_parcel(db, particella="9")
    add_parcel(db, particella="11", is_current=False)
    add_parcel(db, particella="12", suppressed=True)
    add_parcel(db, foglio="2", particella="1")
    add_parcel(db, particella="9", code="A357")
    found = search(db, foglio="01")
    assert [(p.particella, p.subalterno) for p in found] == [("9", None), ("9", "2"), ("10", None)]
    assert all(p.available and p.utenza is None for p in found)
    assert [p.particella for p in search(db, comune=" orist ")] == ["9", "9", "10"]
    assert [p.particella for p in search(db, comune="165", particella="009")] == ["9", "9"]
    assert [p.comune_nome for p in search(db, comune="a357")] == ["Arborea"]
    assert len(search(db, limit=1)) == 1
    assert search(db, comune="50%_") == []


def test_search_alphanumeric_particella(db):
    add_parcel(db, particella="A12")
    assert [p.particella for p in search(db, particella="a12")] == ["A12"]


def test_search_attaches_utenza_of_active_batch(db):
    with_utenza = add_parcel(db, particella="1")
    add_parcel(db, particella="2")
    old = add_capacitas_batch(db, YEAR, status="failed")
    batch = add_capacitas_batch(db, YEAR)
    add_utenza(db, old, with_utenza, sup_irrigabile_mq=Decimal("1.00"))
    add_utenza(db, batch, with_utenza, sup_irrigabile_mq=None)
    add_utenza(db, batch, with_utenza, esente_0648=True, ind_spese_fisse=Decimal("0.6"))
    first, second = search(db)
    assert first.utenza.sup_irrigabile_mq == Decimal("800.00")
    assert first.utenza.ind_spese_fisse == Decimal("0.6000")
    assert first.utenza.esente_0648 is True
    assert first.utenza.num_distretto == 7
    assert second.utenza is None
    assert search(db, foglio="99") == []


# --- RULE 2 against the ruolo ------------------------------------------------------------------


def test_whole_parcel_on_ruolo_blocks_whole_and_every_sub(db):
    whole = add_parcel(db)
    sub = add_parcel(db, subalterno="1")
    avviso = add_ruolo_avviso(db, YEAR)
    add_ruolo_parcel(db, avviso, foglio="001", particella="0100", subalterno="")
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR - 1, nominativo="ALTRO"))
    by_id = {p.cat_particella_id: p for p in search(db)}
    assert reasons(by_id[whole.id]) == ["same"]
    assert reasons(by_id[sub.id]) == ["whole_blocks_sub"]
    conflict = by_id[sub.id].conflicts[0]
    assert (conflict.avviso_id, conflict.codice_cnc) == (avviso.id, avviso.codice_cnc)
    assert (conflict.nominativo, conflict.codice_fiscale) == ("ROSSI MARIO", CF)
    assert (conflict.foglio, conflict.particella, conflict.subalterno) == ("001", "0100", "")
    assert by_id[sub.id].available is False


def test_sub_on_ruolo_blocks_itself_and_whole_not_other_subs(db):
    whole = add_parcel(db, subalterno="")
    sub = add_parcel(db, subalterno="01")
    other = add_parcel(db, subalterno="2")
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR), subalterno="1")
    by_id = {p.cat_particella_id: p for p in search(db)}
    assert reasons(by_id[whole.id]) == ["sub_blocks_whole"]
    assert reasons(by_id[sub.id]) == ["same"]
    assert by_id[other.id].available is True


def test_comune_matched_by_name_when_code_missing_and_other_comuni_ignored(db):
    parcel = add_parcel(db, code="B314")
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR), comune=("CABRAS (OR)", None))
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR, nominativo="X"), comune=("ORISTANO", "G113"))
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR, nominativo="Y"), comune=("", None))
    [option] = search(db, comune="B314")
    assert option.cat_particella_id == parcel.id
    assert reasons(option) == ["same"]


def test_linked_ruolo_row_matches_even_with_swapped_comune_code(db):
    terralba = add_parcel(db, code="L122", subalterno="3")
    add_ruolo_parcel(
        db,
        add_ruolo_avviso(db, YEAR),
        comune=("ARBOREA", "A357"),
        subalterno="9",
        cat_particella_id=terralba.id,
    )
    [option] = search(db, comune="L122")
    assert reasons(option) == ["same"]
    assert option.conflicts[0].subalterno == "9"


def test_oristano_frazioni_follow_section_hints(db):
    main = add_parcel(db, sezione_catastale="A")
    sili = add_parcel(db, sezione_catastale="E")
    massama = add_parcel(db, sezione_catastale="C")
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR), comune=("SILI", "G113"))
    add_ruolo_parcel(
        db, add_ruolo_avviso(db, YEAR, nominativo="BIANCHI"), comune=("ORISTANO", "G113")
    )
    by_id = {p.cat_particella_id: p for p in search(db)}
    assert [c.nominativo for c in by_id[main.id].conflicts] == ["BIANCHI"]
    assert [c.nominativo for c in by_id[sili.id].conflicts] == ["ROSSI MARIO"]
    assert by_id[massama.id].available is True


def test_parcel_conflicts_for_a_single_parcel(db):
    parcel = add_parcel(db)
    option = eligibility.load_parcels(db, YEAR, [parcel.id])[parcel.id]
    assert eligibility.parcel_conflicts(db, YEAR, option) == []
    add_ruolo_parcel(db, add_ruolo_avviso(db, YEAR))
    [conflict] = eligibility.parcel_conflicts(db, YEAR, option)
    assert conflict.reason == "same"


# --- RULE 2 against other drafts ---------------------------------------------------------------


def test_open_drafts_block_their_parcels(db):
    whole = add_parcel(db)
    sub = add_parcel(db, subalterno="1")
    other_sub = add_parcel(db, subalterno="2")
    draft = add_draft(db, YEAR, [draft_line(sub)])
    add_draft(db, YEAR, [draft_line(whole)], tax_code="CONFIRMED", status="confirmed")
    add_draft(db, YEAR - 1, [draft_line(whole)], tax_code="LASTYEAR")
    by_id = {p.cat_particella_id: p for p in search(db)}
    assert reasons(by_id[whole.id]) == ["sub_blocks_whole"]
    assert reasons(by_id[sub.id]) == ["same"]
    assert by_id[other_sub.id].available is True
    conflict = by_id[sub.id].conflicts[0]
    assert (conflict.avviso_id, conflict.codice_cnc) == (draft.id, rule2.DRAFT_CODE)
    assert (conflict.nominativo, conflict.codice_fiscale) == ("VERDI LUIGI", "VRDLGU80A01H501X")
    option = by_id[sub.id]
    assert eligibility.parcel_conflicts(db, YEAR, option, exclude_draft_id=draft.id) == []


def test_draft_lines_compare_sections_and_input_only_lines(db):
    section_a = add_parcel(db, sezione_catastale="A")
    section_b = add_parcel(db, sezione_catastale="B", subalterno="4")
    pending = add_parcel(db, particella="200")
    unlinked = {**draft_line(section_a), "cat_particella_id": None}
    add_draft(
        db,
        YEAR,
        [unlinked],
        input_lines=[{"cat_particella_id": str(pending.id)}, {"cat_particella_id": None}],
    )
    by_id = {p.cat_particella_id: p for p in search(db)}
    assert reasons(by_id[section_a.id]) == ["same"]
    assert by_id[section_b.id].available is True
    [conflict] = by_id[pending.id].conflicts
    assert (conflict.foglio, conflict.particella, conflict.subalterno) == ("1", "200", None)


def test_draft_with_empty_calculation(db):
    parcel = add_parcel(db)
    draft = add_draft(db, YEAR, [], input_lines=[{"cat_particella_id": str(parcel.id)}])
    draft.calculation_json = {}
    draft.input_json = {}
    db.flush()
    assert search(db)[0].available is True


# --- load_parcels ------------------------------------------------------------------------------


def test_load_parcels_keeps_request_order_and_names_missing_ids(db):
    first = add_parcel(db, particella="1")
    second = add_parcel(db, particella="2")
    gone = add_parcel(db, particella="3", suppressed=True)
    loaded = eligibility.load_parcels(db, YEAR, [second.id, first.id])
    assert list(loaded) == [second.id, first.id]
    unknown = uuid4()
    with pytest.raises(NotFound) as error:
        eligibility.load_parcels(db, YEAR, [first.id, gone.id, unknown])
    assert error.value.detail == {"missing": [str(gone.id), str(unknown)]}
    assert error.value.status == 404


# --- Helpers -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("held", "wanted", "expected"),
    [
        (None, "", "same"),
        ("01", "1", "same"),
        ("", "1", "whole_blocks_sub"),
        ("1", None, "sub_blocks_whole"),
        ("1", "2", None),
    ],
)
def test_sub_reason(held, wanted, expected):
    assert rule2.sub_reason(held, wanted) == expected


def test_raw_variants():
    assert rule2.raw_variants("007") == ["00007", "0007", "007", "07", "7"]
    assert rule2.raw_variants(" b ") == ["B"]
    assert rule2.ruolo_holders(None, YEAR, []) == []
