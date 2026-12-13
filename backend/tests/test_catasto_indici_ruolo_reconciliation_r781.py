"""Characterization of build_ruolo_reconciliation aggregates (R781)."""

from decimal import Decimal

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.services.indici_overview import build_ruolo_reconciliation
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita
from app.schemas.catasto_phase1 import CatIndiceRuoloReconciliationResponse

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

ANNO = 2042

# (comune, particella, subalterno, link, sup, manut, irrig, ist)
# link: None = no cat link, "stale" = non current, "nodist" = current without distretto,
#       "swapped" = current without distretto via Arborea/Terralba swap, "08"/"8" = included.
ROLE_ROWS = [
    ("Arborea", "1", None, None, Decimal("1.0000"), Decimal("2.00"), Decimal("0.00"), None),
    ("arborea ", "1", None, None, None, Decimal("1.00"), None, Decimal("0.50")),
    (
        "Arborea",
        "2",
        "a",
        "stale",
        Decimal("0.5000"),
        Decimal("3.00"),
        Decimal("1.00"),
        Decimal("0.00"),
    ),
    (
        "Terralba",
        "3",
        None,
        "nodist",
        Decimal("0.2500"),
        Decimal("3.00"),
        Decimal("1.00"),
        Decimal("0.00"),
    ),
    ("Terralba", "4", None, "swapped", None, None, None, None),
    (
        "Arborea",
        "5",
        None,
        "08",
        Decimal("2.0000"),
        Decimal("10.00"),
        Decimal("5.00"),
        Decimal("1.00"),
    ),
    ("Arborea", "6", "B", "8", Decimal("0.7500"), None, Decimal("2.50"), None),
    ("Arborea", "6", "b", "8", None, Decimal("0.25"), None, None),
]


def setup_function() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def teardown_function() -> None:
    Base.metadata.drop_all(bind=engine)


def _cat_particella(db, particella: str, subalterno: str | None, link: str) -> CatParticella:
    cat = CatParticella(
        cod_comune_capacitas=165,
        codice_catastale="A357",
        nome_comune="Arborea",
        foglio="7",
        particella=particella,
        subalterno=subalterno,
        num_distretto=link if link not in {"stale", "nodist", "swapped"} else None,
        is_current=link != "stale",
    )
    if link == "stale":
        cat.num_distretto = "08"
    db.add(cat)
    db.flush()
    return cat


def _seed(rows=ROLE_ROWS) -> None:
    db = TestingSessionLocal()
    try:
        job = RuoloImportJob(anno_tributario=ANNO, status="completed")
        db.add(job)
        db.flush()
        avviso = RuoloAvviso(
            import_job_id=job.id,
            codice_cnc="CNC-R781",
            anno_tributario=ANNO,
            nominativo_raw="Ditta",
        )
        db.add(avviso)
        db.flush()
        partite: dict[str, RuoloPartita] = {}
        cat_by_key: dict[tuple[str, str | None], CatParticella] = {}
        for comune, particella, subalterno, link, sup, manut, irrig, ist in rows:
            if comune not in partite:
                partite[comune] = RuoloPartita(
                    avviso_id=avviso.id, codice_partita=f"P-{comune}", comune_nome=comune
                )
                db.add(partite[comune])
                db.flush()
            cat_id = None
            if link is not None:
                key = (particella, link)
                if key not in cat_by_key:
                    cat_by_key[key] = _cat_particella(db, particella, subalterno, link)
                cat_id = cat_by_key[key].id
            db.add(
                RuoloParticella(
                    partita_id=partite[comune].id,
                    cat_particella_id=cat_id,
                    cat_particella_match_reason="swapped_arborea_terralba"
                    if link == "swapped"
                    else None,
                    anno_tributario=ANNO,
                    foglio="7",
                    particella=particella,
                    subalterno=subalterno,
                    sup_irrigata_ha=sup,
                    importo_manut=manut,
                    importo_irrig=irrig,
                    importo_ist=ist,
                )
            )
        db.commit()
    finally:
        db.close()


def _build(anno: int | None = ANNO) -> CatIndiceRuoloReconciliationResponse:
    db = TestingSessionLocal()
    try:
        return build_ruolo_reconciliation(db, anno)
    finally:
        db.close()


def _plain(value: object) -> object:
    return str(value) if isinstance(value, Decimal) else value


def test_reconciliation_none_year_returns_empty_default_payload() -> None:
    assert _build(None) == CatIndiceRuoloReconciliationResponse()


def test_reconciliation_without_rows_has_zero_totals_and_null_coverage() -> None:
    payload = _build()

    assert payload.righe_ruolo_totali_count == 0
    assert payload.particelle_ruolo_totali_count == 0
    assert _plain(payload.importo_ruolo_totale) == "0"
    assert payload.coverage_percent is None
    assert payload.reasons == []


def test_reconciliation_full_payload_aggregates_buckets_and_orders_reasons() -> None:
    _seed()
    payload = _build()

    expected = {
        "righe_ruolo_totali_count": 8,
        "particelle_ruolo_totali_count": 6,
        "righe_ruolo_incluse_count": 3,
        "particelle_ruolo_incluse_count": 2,
        "righe_ruolo_escluse_count": 5,
        "particelle_ruolo_escluse_count": 4,
        "importo_ruolo_totale": "30.25",
        "importo_ruolo_incluso": "18.75",
        "importo_ruolo_escluso": "11.50",
        "importo_ruolo_escluso_manutenzione": "9.00",
        "importo_ruolo_escluso_irrigazione": "2.00",
        "importo_ruolo_escluso_istituzionale": "0.50",
        "superficie_irrigata_esclusa_ha": "1.7500",
    }
    for field_name, value in expected.items():
        assert _plain(getattr(payload, field_name)) == value, field_name
    assert payload.coverage_percent == Decimal("18.75") / Decimal("30.25") * Decimal("100")

    assert [reason.key for reason in payload.reasons] == [
        "catasto_non_corrente_o_assente",
        "senza_distretto",
        "non_collegata",
        "swapped_arborea_terralba",
    ]
    reasons = {
        reason.key: {
            "label": reason.label,
            "righe": reason.righe_ruolo_count,
            "particelle": reason.particelle_ruolo_distinte_count,
            "cat": reason.cat_particelle_count,
            "sup": _plain(reason.superficie_irrigata_ha),
            "tot": _plain(reason.importo_ruolo),
            "manut": _plain(reason.importo_ruolo_manutenzione),
            "irrig": _plain(reason.importo_ruolo_irrigazione),
            "ist": _plain(reason.importo_ruolo_istituzionale),
        }
        for reason in payload.reasons
    }
    assert reasons == {
        "non_collegata": {
            "label": "Ruolo non collegato al catasto corrente",
            "righe": 2,
            "particelle": 1,
            "cat": 0,
            "sup": "1.0000",
            "tot": "3.50",
            "manut": "3.00",
            "irrig": "0",
            "ist": "0.50",
        },
        "catasto_non_corrente_o_assente": {
            "label": "Aggancio non corrente o non disponibile",
            "righe": 1,
            "particelle": 1,
            "cat": 1,
            "sup": "0.5000",
            "tot": "4.00",
            "manut": "3.00",
            "irrig": "1.00",
            "ist": "0",
        },
        "senza_distretto": {
            "label": "Particella corrente senza distretto",
            "righe": 1,
            "particelle": 1,
            "cat": 1,
            "sup": "0.2500",
            "tot": "4.00",
            "manut": "3.00",
            "irrig": "1.00",
            "ist": "0",
        },
        "swapped_arborea_terralba": {
            "label": "Particella Arborea/Terralba risolta sul comune storico alternativo",
            "righe": 1,
            "particelle": 1,
            "cat": 1,
            "sup": "0",
            "tot": "0",
            "manut": "0",
            "irrig": "0",
            "ist": "0",
        },
    }


def test_reconciliation_total_unions_particella_keys_across_included_and_excluded() -> None:
    _seed(
        [
            ("Arborea", "9", None, None, None, Decimal("1.00"), None, None),
            ("ARBOREA", "9", None, "08", None, Decimal("3.00"), None, None),
        ]
    )
    payload = _build()

    assert payload.righe_ruolo_totali_count == 2
    assert payload.particelle_ruolo_totali_count == 1
    assert payload.particelle_ruolo_incluse_count == 1
    assert payload.particelle_ruolo_escluse_count == 1
    assert payload.coverage_percent == Decimal("75.00")
    assert [reason.key for reason in payload.reasons] == ["non_collegata"]


def test_reconciliation_zero_amounts_keep_null_coverage_but_list_reasons() -> None:
    _seed([("Arborea", "11", None, None, Decimal("0.1000"), Decimal("0.00"), None, None)])
    payload = _build()

    assert payload.righe_ruolo_totali_count == 1
    assert payload.coverage_percent is None
    assert [(reason.key, _plain(reason.importo_ruolo)) for reason in payload.reasons] == [
        ("non_collegata", "0")
    ]
    assert _plain(payload.superficie_irrigata_esclusa_ha) == "0.1000"
