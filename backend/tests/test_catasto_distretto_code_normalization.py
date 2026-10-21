"""Normalizzazione dei codici distretto negli import Capacitas e Distretti Excel.

I distretti devono essere risolti con ``indici.normalize_num_distretto`` (zero-padding a
due cifre e alias 291/292/293 -> 29a/29b/29c), cosi che un codice "8" trovi il distretto
salvato "08" e un import non crei duplicati di distretti gia presenti in un'altra forma.
I test di caratterizzazione in fondo coprono i rami restanti dei due moduli.
"""

from __future__ import annotations

import hashlib
import uuid
from collections.abc import Iterator
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatAliquota,
    CatComune,
    CatDistretto,
    CatDistrettoCoefficiente,
    CatImportBatch,
    CatParticella,
    CatSchemaContributo,
    CatUtenzaIrrigua,
)
from app.modules.catasto.services import import_distretti_excel as distretti_module
from app.modules.catasto.services.distretti_lookup import (
    find_distretto_by_code,
    index_distretti_by_code,
)
from app.modules.catasto.services.import_capacitas import (
    import_capacitas_excel,
    preview_capacitas_excel,
)
from app.modules.catasto.services.import_distretti_excel import (
    analyze_distretti_excel_file,
    export_distretti_excel_analysis_xlsx,
    import_distretti_excel,
    load_batch_source_file_bytes,
    store_distretti_excel_source,
)


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _seed_comune(
    db: Session, *, nome: str = "ARBOREA", catastale: str = "A357", capacitas: int = 165
) -> CatComune:
    comune = CatComune(nome_comune=nome, codice_catastale=catastale, cod_comune_capacitas=capacitas)
    db.add(comune)
    db.flush()
    return comune


def _seed_particella(
    db: Session,
    comune: CatComune,
    *,
    foglio: str = "5",
    particella: str = "120",
    sezione: str | None = None,
    num_distretto: str | None = None,
    nome_distretto: str | None = None,
) -> CatParticella:
    record = CatParticella(
        comune_id=comune.id,
        cod_comune_capacitas=comune.cod_comune_capacitas,
        foglio=foglio,
        particella=particella,
        sezione_catastale=sezione,
        num_distretto=num_distretto,
        nome_distretto=nome_distretto,
        is_current=True,
    )
    db.add(record)
    db.flush()
    return record


def _seed_distretto(db: Session, num: str, nome: str | None = None) -> CatDistretto:
    distretto = CatDistretto(num_distretto=num, nome_distretto=nome, attivo=True)
    db.add(distretto)
    db.flush()
    return distretto


def _distretti_row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "ANNO": "2025",
        "N_DISTRETTO": "26",
        "DISTRETTO": "Sassu",
        "COMUNE": "ARBOREA",
        "SEZIONE": None,
        "FOGLIO": "5",
        "PARTIC": "120",
        "SUB": None,
    }
    row.update(overrides)
    return row


def _distretti_bytes(rows: list[dict[str, Any]]) -> bytes:
    buffer = BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame(rows).to_excel(writer, index=False)
    return buffer.getvalue()


def _run_distretti_import(db: Session, rows: list[dict[str, Any]], **kwargs: Any) -> CatImportBatch:
    return import_distretti_excel(
        db=db,
        file_bytes=_distretti_bytes(rows),
        filename="distretti.xlsx",
        created_by=None,
        **kwargs,
    )


def _capacitas_row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "ANNO": "2026",
        "PVC": "95",
        "COM": "165",
        "CCO": "UT-001",
        "FRA": "1",
        "DISTRETTO": "10",
        "Unnamed: 7": "Distretto 10",
        "COMUNE": "Arborea",
        "SEZIONE": None,
        "FOGLIO": "5",
        "PARTIC": "120",
        "SUB": None,
        "SUP.CATA.": "1000",
        "SUP.IRRIGABILE": "1000",
        "Ind. Spese Fisse": "1.5",
        "Imponibile s.f.": "1500",
        "ESENTE 0648": "false",
        "ALIQUOTA 0648": "0.1",
        "IMPORTO 0648": "150",
        "ALIQUOTA 0985": "0.2",
        "IMPORTO 0985": "300",
        "DENOMINAZIONE": "Mario Rossi",
        "CODICE FISCALE": "DNIFSE64C01L122Y",
    }
    row.update(overrides)
    return row


def _patch_capacitas_sheets(
    monkeypatch: pytest.MonkeyPatch, sheets: dict[str, pd.DataFrame]
) -> None:
    monkeypatch.setattr(
        "app.modules.catasto.services.import_capacitas.pd.read_excel",
        lambda *args, **kwargs: {name: frame.copy() for name, frame in sheets.items()},
    )


def _run_capacitas_import(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    rows: list[dict[str, Any]] | pd.DataFrame,
    *,
    file_bytes: bytes = b"capacitas",
    **kwargs: Any,
) -> CatImportBatch:
    frame = rows if isinstance(rows, pd.DataFrame) else pd.DataFrame(rows)
    _patch_capacitas_sheets(monkeypatch, {"Ruoli 2026": frame})
    return import_capacitas_excel(
        db=db, file_bytes=file_bytes, filename="capacitas.xlsx", created_by=None, **kwargs
    )


def _coefficienti_by_code(db: Session) -> dict[str, Decimal]:
    rows = db.execute(
        select(CatDistretto.num_distretto, CatDistrettoCoefficiente.ind_spese_fisse).join(
            CatDistretto
        )
    ).all()
    return {num: Decimal(str(value)) for num, value in rows}


# --- Fix funzionale: lookup dei distretti tramite normalize_num_distretto ---------------


def test_index_and_find_distretto_resolve_codes_through_normalization(db: Session) -> None:
    padded = _seed_distretto(db, "08")
    legacy_alias = _seed_distretto(db, "291")
    upper_alias = _seed_distretto(db, "29B")
    canonical = _seed_distretto(db, "29c")
    alias_of_canonical = _seed_distretto(db, "293")

    index = index_distretti_by_code(
        [alias_of_canonical, canonical, upper_alias, legacy_alias, padded]
    )

    assert find_distretto_by_code(index, "8") is padded
    assert find_distretto_by_code(index, "08") is padded
    assert find_distretto_by_code(index, "29A") is legacy_alias
    assert find_distretto_by_code(index, "292") is upper_alias
    assert find_distretto_by_code(index, "29c") is canonical
    # A parita di codice normalizzato prevale il record gia in forma canonica...
    assert find_distretto_by_code(index, "29C") is canonical
    # ...ma il match esatto sul codice salvato resta prioritario.
    assert find_distretto_by_code(index, "293") is alias_of_canonical
    assert find_distretto_by_code(index, "77") is None


def test_capacitas_import_updates_coefficient_of_zero_padded_distretto(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_comune(db)
    _seed_distretto(db, "08", "Pauli Bingias")
    db.commit()

    _run_capacitas_import(
        db, monkeypatch, [_capacitas_row(DISTRETTO="08", **{"Ind. Spese Fisse": "0.7"})]
    )

    assert _coefficienti_by_code(db) == {"08": Decimal("0.7")}


def test_capacitas_import_resolves_numeric_alias_to_lettered_distretto(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_comune(db)
    _seed_distretto(db, "29a")
    _seed_distretto(db, "77")
    db.commit()

    _run_capacitas_import(
        db,
        monkeypatch,
        [
            _capacitas_row(DISTRETTO="291", **{"Ind. Spese Fisse": "0.9"}),
            _capacitas_row(CCO="UT-002", DISTRETTO="55", **{"Ind. Spese Fisse": "0.4"}),
        ],
    )

    assert _coefficienti_by_code(db) == {"29a": Decimal("0.9")}


def test_capacitas_import_prefers_exact_code_when_legacy_duplicates_exist(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_comune(db)
    _seed_distretto(db, "8")
    _seed_distretto(db, "08")
    db.commit()

    _run_capacitas_import(
        db, monkeypatch, [_capacitas_row(DISTRETTO="8", **{"Ind. Spese Fisse": "0.6"})]
    )

    assert _coefficienti_by_code(db) == {"8": Decimal("0.6")}


def test_distretti_import_reuses_zero_padded_distretto_without_duplicate(db: Session) -> None:
    comune = _seed_comune(db)
    particella = _seed_particella(db, comune)
    _seed_distretto(db, "08", "Vecchio nome")
    db.commit()

    batch = _run_distretti_import(db, [_distretti_row(N_DISTRETTO="08", DISTRETTO="Pauli Bingias")])

    distretti = db.execute(select(CatDistretto)).scalars().all()
    assert [(item.num_distretto, item.nome_distretto) for item in distretti] == [
        ("08", "Pauli Bingias")
    ]
    assert batch.report_json["distretti_creati"] == 0
    assert batch.report_json["distretti_aggiornati"] == 1
    # La forma scritta sulla particella resta quella del token del file (invariata).
    db.refresh(particella)
    assert (particella.num_distretto, particella.nome_distretto) == ("8", "Pauli Bingias")


def test_distretti_import_resolves_alias_and_case_variants_without_duplicates(db: Session) -> None:
    comune = _seed_comune(db)
    _seed_particella(db, comune, particella="120")
    _seed_particella(db, comune, particella="121")
    _seed_distretto(db, "29a", "Terralba A")
    db.commit()

    batch = _run_distretti_import(
        db,
        [
            _distretti_row(N_DISTRETTO="291", DISTRETTO="Terralba A", PARTIC="120"),
            _distretti_row(N_DISTRETTO="29A", DISTRETTO="Terralba A", PARTIC="121"),
        ],
    )

    assert db.execute(select(CatDistretto.num_distretto)).scalars().all() == ["29a"]
    assert batch.report_json["distretti_creati"] == 0
    assert batch.report_json["particelle_aggiornate"] == 2


def test_distretti_import_creates_new_distretto_once_across_variants(db: Session) -> None:
    comune = _seed_comune(db)
    _seed_particella(db, comune, particella="120")
    _seed_particella(db, comune, particella="121")
    db.commit()

    batch = _run_distretti_import(
        db,
        [
            _distretti_row(N_DISTRETTO="291", DISTRETTO="Terralba A", PARTIC="120"),
            _distretti_row(N_DISTRETTO="29a", DISTRETTO="Terralba A", PARTIC="121"),
        ],
    )

    # Il nuovo distretto conserva la forma del primo token letto dal file.
    assert db.execute(select(CatDistretto.num_distretto)).scalars().all() == ["291"]
    assert batch.report_json["distretti_creati"] == 1


def test_distretti_import_prefers_exact_code_when_legacy_duplicates_exist(db: Session) -> None:
    comune = _seed_comune(db)
    _seed_particella(db, comune)
    _seed_distretto(db, "8", "Legacy")
    _seed_distretto(db, "08", "Canonico")
    db.commit()

    batch = _run_distretti_import(db, [_distretti_row(N_DISTRETTO="8", DISTRETTO="Pauli Bingias")])

    names = dict(db.execute(select(CatDistretto.num_distretto, CatDistretto.nome_distretto)).all())
    assert names == {"8": "Pauli Bingias", "08": "Canonico"}
    assert batch.report_json["distretti_creati"] == 0


# --- Caratterizzazione: import_capacitas -------------------------------------------------


def test_capacitas_requires_ruoli_sheet(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_capacitas_sheets(monkeypatch, {"Foglio1": pd.DataFrame([_capacitas_row()])})

    with pytest.raises(ValueError, match="Sheet 'Ruoli ANNO' non trovato"):
        import_capacitas_excel(db=db, file_bytes=b"x", filename="x.xlsx", created_by=None)


def test_capacitas_preview_without_active_batch_warns_on_duplicate(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    file_bytes = b"duplicate-capacitas"
    db.add(
        CatImportBatch(
            filename="old.xlsx",
            tipo="capacitas_ruolo",
            hash_file=hashlib.sha256(file_bytes).hexdigest(),
            status="completed",
            anno_campagna=None,
        )
    )
    db.commit()
    _patch_capacitas_sheets(
        monkeypatch, {"Ruoli 2026": pd.DataFrame([_capacitas_row(**{"ALIQUOTA 0985": None})])}
    )

    preview = preview_capacitas_excel(db, file_bytes, "capacitas.xlsx")

    assert preview.is_exact_duplicate is True
    assert preview.active_batch is None
    assert preview.summary.nuove == 1
    assert [item.change_type for item in preview.preview_items] == ["new"]
    assert preview.warnings == [
        "Il file selezionato coincide con un batch Capacitas già completato."
    ]


def test_capacitas_preview_reports_changed_and_removed_rows(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_comune(db)
    db.commit()
    _run_capacitas_import(
        db, monkeypatch, [_capacitas_row(CCO="A"), _capacitas_row(CCO="B"), _capacitas_row(CCO="C")]
    )
    _patch_capacitas_sheets(
        monkeypatch,
        {
            "Ruoli 2026": pd.DataFrame(
                [_capacitas_row(CCO="A", **{"IMPORTO 0648": "151"}), _capacitas_row(CCO="C")]
            )
        },
    )

    preview = preview_capacitas_excel(db, b"second", "capacitas.xlsx")

    assert (
        preview.summary.nuove,
        preview.summary.modificate,
        preview.summary.invariate,
        preview.summary.rimosse,
    ) == (0, 1, 1, 1)
    assert [
        (item.change_type, item.cco, item.changed_fields) for item in preview.preview_items
    ] == [
        ("changed", "A", ["importo_0648"]),
        ("removed", "B", []),
    ]
    assert preview.warnings == [
        "Il file contiene meno righe dello snapshot attivo: verifica che non sia un export parziale."
    ]


def test_capacitas_preview_caps_items_at_fifty(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_comune(db)
    db.commit()
    _run_capacitas_import(db, monkeypatch, [_capacitas_row(CCO="A"), _capacitas_row(CCO="B")])
    incoming = [_capacitas_row(CCO=f"N{index:02d}") for index in range(51)]
    incoming.append(_capacitas_row(CCO="A", **{"IMPORTO 0648": "151"}))
    _patch_capacitas_sheets(monkeypatch, {"Ruoli 2026": pd.DataFrame(incoming)})

    preview = preview_capacitas_excel(db, b"third", "capacitas.xlsx")

    assert (preview.summary.nuove, preview.summary.modificate, preview.summary.rimosse) == (
        51,
        1,
        1,
    )
    assert len(preview.preview_items) == 50
    assert {item.change_type for item in preview.preview_items} == {"new"}


def test_capacitas_import_reuses_existing_batch_and_handles_sparse_columns(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    batch_id = uuid.uuid4()
    db.add(
        CatImportBatch(
            id=batch_id,
            filename="queued.xlsx",
            tipo="capacitas_ruolo",
            status="queued",
            errore="old",
        )
    )
    db.commit()
    frame = pd.DataFrame(
        [{"COM": "165", "DISTRETTO": "10", "Ind. Spese Fisse": "1.5", "ESENTE 0648": True}]
    )

    batch = _run_capacitas_import(db, monkeypatch, frame, batch_id=batch_id)

    assert batch.id == batch_id
    assert (batch.status, batch.errore, batch.anno_campagna, batch.righe_importate) == (
        "completed",
        None,
        None,
        1,
    )
    utenza = db.execute(select(CatUtenzaIrrigua)).scalar_one()
    assert utenza.esente_0648 is True
    assert utenza.foglio is None
    assert db.execute(select(CatDistrettoCoefficiente)).scalars().all() == []


def test_capacitas_import_of_empty_sheet_completes_without_rows(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    batch = _run_capacitas_import(db, monkeypatch, pd.DataFrame(columns=list(_capacitas_row())))

    assert (batch.status, batch.righe_importate, batch.anno_campagna) == ("completed", 0, None)
    assert batch.report_json["distretti_rilevati"] == []


def test_capacitas_import_caps_preview_anomalies_and_skips_ambiguous_aliquote(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.add(CatSchemaContributo(codice="0648"))
    db.commit()
    rows = [
        _capacitas_row(
            CCO=f"X{index:02d}",
            COM="999",
            **{"CODICE FISCALE": None, "ALIQUOTA 0648": str(0.1 + index / 100)},
        )
        for index in range(20)
    ]
    rows.append(
        _capacitas_row(
            CCO="NO-DIST", DISTRETTO=None, **{"ALIQUOTA 0648": None, "ALIQUOTA 0985": None}
        )
    )

    batch = _run_capacitas_import(db, monkeypatch, rows)

    assert len(batch.report_json["preview_anomalie"]) == 50
    assert batch.report_json["anomalie"]["VAL-03-cf_mancante"]["count"] == 20
    assert db.execute(select(CatAliquota)).scalars().all() == []


def test_capacitas_import_without_year_column_uses_current_year(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_distretto(db, "10")
    db.commit()
    row = _capacitas_row()
    del row["ANNO"]

    batch = _run_capacitas_import(db, monkeypatch, [row])

    utenza = db.execute(select(CatUtenzaIrrigua)).scalar_one()
    assert batch.anno_campagna is None
    assert utenza.anno_campagna == batch.created_at.year
    assert db.execute(select(CatDistrettoCoefficiente)).scalars().all() == []


def test_capacitas_import_flushes_rows_in_chunks_of_five_thousand(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_comune(db)
    db.commit()
    frame = pd.DataFrame([_capacitas_row()] * 5001)
    frame["CCO"] = [f"UT-{index}" for index in range(5001)]

    batch = _run_capacitas_import(db, monkeypatch, frame)

    assert batch.righe_importate == 5001


# --- Caratterizzazione: import_distretti_excel ------------------------------------------


def test_distretti_token_helpers_normalize_values() -> None:
    assert distretti_module._clean_optional_string("  ") is None
    assert distretti_module._clean_optional_string("nan") is None
    assert distretti_module._normalize_lookup_token(None) is None
    assert distretti_module._normalize_lookup_token("05.0") == "5"
    assert distretti_module._normalize_lookup_token("000") == "0"
    assert distretti_module._normalize_lookup_token("29a") == "29A"


def test_distretti_load_dataframe_requires_columns() -> None:
    with pytest.raises(ValueError, match="Colonne obbligatorie mancanti: ANNO, COMUNE"):
        distretti_module._load_dataframe(
            _distretti_bytes([{"N_DISTRETTO": "1", "DISTRETTO": "x", "FOGLIO": "1", "PARTIC": "1"}])
        )


def test_distretti_source_file_storage_round_trip(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(distretti_module, "IMPORT_STORAGE_DIR", tmp_path / "imports")
    batch_id = uuid.uuid4()

    stored = store_distretti_excel_source(batch_id, "", b"payload")

    assert stored == str(tmp_path / "imports" / f"{batch_id}.xlsx")
    assert (
        load_batch_source_file_bytes(CatImportBatch(report_json={"source_file_path": stored}))
        == b"payload"
    )
    with pytest.raises(ValueError, match=r"File sorgente del batch non disponibile\."):
        load_batch_source_file_bytes(CatImportBatch(report_json=None))
    with pytest.raises(ValueError, match=r"File sorgente del batch non trovato su disco\."):
        load_batch_source_file_bytes(
            CatImportBatch(report_json={"source_file_path": str(tmp_path / "missing.xlsx")})
        )


def test_distretti_resolve_comune_fallbacks(db: Session) -> None:
    arborea = _seed_comune(db)
    by_capacitas = {arborea.cod_comune_capacitas: arborea}
    by_catastale = {arborea.codice_catastale: arborea}
    by_name = {arborea.nome_comune: arborea}

    resolve = distretti_module._resolve_comune
    assert resolve("165", by_capacitas, by_catastale, by_name).comune is arborea
    assert resolve("999", by_capacitas, by_catastale, by_name) is None
    assert resolve("ZZZZ", by_capacitas, by_catastale, by_name) is None
    assert resolve("CABRAS", by_capacitas, by_catastale, by_name) is None
    assert resolve("arborea", by_capacitas, by_catastale, by_name).comune is arborea


def test_distretti_analysis_classifies_rows_and_exports_workbook(db: Session) -> None:
    oristano = _seed_comune(db, nome="ORISTANO", catastale="G113", capacitas=200)
    _seed_particella(
        db,
        oristano,
        foglio="1",
        particella="10",
        sezione="A",
        num_distretto="26",
        nome_distretto="Sassu",
    )
    _seed_particella(
        db,
        oristano,
        foglio="1",
        particella="11",
        sezione="A",
        num_distretto="10",
        nome_distretto="Altro",
    )
    _seed_particella(db, oristano, foglio=" ", particella="12", sezione="A")
    db.commit()
    rows = [
        _distretti_row(COMUNE=None),
        _distretti_row(COMUNE="Comune Inventato"),
        _distretti_row(COMUNE="ORISTANO*ORISTANO", FOGLIO="1", PARTIC="10", SUB="1"),
        _distretti_row(COMUNE="ORISTANO*ORISTANO", FOGLIO="1", PARTIC="10", SUB="2"),
        _distretti_row(COMUNE="ORISTANO*ORISTANO", FOGLIO="1", PARTIC="11"),
        _distretti_row(COMUNE="ORISTANO*ORISTANO", FOGLIO="1", PARTIC="11", N_DISTRETTO="27"),
        _distretti_row(COMUNE="ORISTANO*ORISTANO", FOGLIO="1", PARTIC="99", ANNO=None),
    ]

    summary, items = analyze_distretti_excel_file(db, _distretti_bytes(rows))

    assert summary == {
        "righe_totali": 7,
        "righe_univoche": 3,
        "righe_duplicate_collassate": 2,
        "righe_duplicate_conflitto": 1,
        "righe_scartate_campi_mancanti": 1,
        "righe_scartate_comune_non_risolto": 1,
        "righe_senza_match_particella": 1,
        "righe_match_univoco": 2,
        "particelle_aggiornabili": 1,
        "particelle_allineate": 1,
    }
    assert [(item.row_number, item.esito) for item in items] == [
        (2, "INVALID_ROW"),
        (3, "COMUNE_NOT_FOUND"),
        (5, "ALREADY_ALIGNED"),
        (7, "DUPLICATE_CONFLICT"),
        (7, "MATCHED"),
        (8, "NOT_FOUND"),
    ]

    exported = pd.read_excel(
        BytesIO(export_distretti_excel_analysis_xlsx(items)), sheet_name="particelle", dtype=str
    )
    assert list(exported["esito"]) == [item.esito for item in items]


def test_distretti_import_reports_skipped_rows_and_caps_anomalies(db: Session) -> None:
    comune = _seed_comune(db)
    _seed_particella(db, comune, particella="120", num_distretto="26", nome_distretto="Sassu")
    _seed_particella(db, comune, foglio=" ", particella="121")
    db.commit()
    rows = [_distretti_row(FOGLIO=None) for _ in range(50)]
    rows += [
        _distretti_row(FOGLIO=None),
        _distretti_row(COMUNE="Comune Inventato"),
        _distretti_row(PARTIC="120"),
        _distretti_row(PARTIC="120", N_DISTRETTO="27"),
        _distretti_row(PARTIC="999"),
    ]

    batch = _run_distretti_import(db, rows)

    report = batch.report_json
    assert len(report["preview_anomalie"]) == 50
    assert (
        report["righe_scartate_campi_mancanti"],
        report["righe_scartate_comune_non_risolto"],
        report["righe_duplicate_conflitto"],
        report["righe_senza_match_particella"],
    ) == (51, 1, 1, 1)
    assert report["particelle_aggiornate"] == 1


def test_distretti_import_records_skips_and_unchanged_particelle(db: Session) -> None:
    comune = _seed_comune(db)
    _seed_particella(db, comune, particella="120", num_distretto="26", nome_distretto="Sassu")
    _seed_distretto(db, "26", "Sassu")
    db.commit()
    logs: list[str] = []

    batch = _run_distretti_import(
        db,
        [
            _distretti_row(FOGLIO=None),
            _distretti_row(COMUNE="Comune Inventato"),
            _distretti_row(PARTIC="120"),
            _distretti_row(PARTIC="120", N_DISTRETTO="27"),
            _distretti_row(PARTIC="120"),
            _distretti_row(PARTIC="999"),
        ],
        log_callback=logs.append,
    )

    report = batch.report_json
    assert [item["tipo"] for item in report["preview_anomalie"]] == [
        "DIST-ROW-MISSING",
        "DIST-COMUNE-NOT-FOUND",
        "DIST-DUPLICATE-CONFLICT",
        "DIST-DUPLICATE-CONFLICT",
        "DIST-PARTICELLA-NOT-FOUND",
    ]
    assert (
        report["particelle_invariate"],
        report["particelle_aggiornate"],
        report["distretti_aggiornati"],
    ) == (1, 0, 0)
    assert logs[-1] == "Aggiornamento distretti Excel: 2 / 2 chiavi elaborate"
