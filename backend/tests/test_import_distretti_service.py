from __future__ import annotations

from uuid import UUID, uuid4

import pytest

from app.models.catasto_phase1 import CatImportBatch
from app.modules.catasto.services import import_distretti as service


class _FakeResult:
    def __init__(self, *, scalar_one=None, scalar_one_or_none=None, rowcount=None) -> None:
        self._scalar_one = scalar_one
        self._scalar_one_or_none = scalar_one_or_none
        self.rowcount = rowcount

    def scalar_one(self):
        return self._scalar_one

    def scalar_one_or_none(self):
        return self._scalar_one_or_none


class _FakeDb:
    def __init__(self, results: list[_FakeResult], *, existing_batch=None) -> None:
        self._results = list(results)
        self._existing_batch = existing_batch
        self.executed: list[tuple[str, dict | None]] = []
        self.added: list[object] = []
        self.flushes = 0
        self.commits = 0
        self.refreshes: list[tuple[object, list[str] | None]] = []
        self.gets: list[tuple[object, object]] = []
        self.rollbacks = 0

    def execute(self, statement, params=None):
        sql = str(statement)
        self.executed.append((sql, params))
        if not self._results:
            raise AssertionError(f"Unexpected execute call for SQL: {sql}")
        return self._results.pop(0)

    def get(self, model, key):
        self.gets.append((model, key))
        if model is CatImportBatch:
            return self._existing_batch
        return None

    def add(self, obj) -> None:
        self.added.append(obj)

    def flush(self) -> None:
        self.flushes += 1

    def refresh(self, obj, attribute_names=None) -> None:
        self.refreshes.append((obj, attribute_names))

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None:
        self.rollbacks += 1


def test_finalize_distretti_shapefile_import_raises_when_staging_table_is_missing() -> None:
    db = _FakeDb([_FakeResult(scalar_one=False)])

    with pytest.raises(ValueError, match="Tabella staging non trovata"):
        service.finalize_distretti_shapefile_import(db, created_by=7, staging_table="missing_stage")

    assert db.commits == 0
    assert db.added == []


def test_finalize_distretti_shapefile_import_raises_when_geometry_column_is_missing() -> None:
    batch_id = uuid4()
    db = _FakeDb(
        [
            _FakeResult(scalar_one=True),
            _FakeResult(scalar_one=4),
            _FakeResult(scalar_one_or_none=None),
        ]
    )
    logs: list[str] = []

    with pytest.raises(ValueError, match="Nessuna colonna geometry trovata"):
        service.finalize_distretti_shapefile_import(
            db,
            created_by=9,
            staging_table="cat_distretti_stage",
            batch_id=batch_id,
            filename="distretti.zip",
            log_callback=logs.append,
        )

    batch = next(item for item in db.added if isinstance(item, CatImportBatch))
    assert batch.id == batch_id
    assert batch.filename == "distretti.zip"
    assert batch.tipo == "shapefile_distretti"
    assert batch.status == "processing"
    assert db.flushes == 1
    assert logs == ["Staging distretti: 4 righe trovate — avvio finalizzazione…"]


def test_finalize_distretti_shapefile_import_raises_when_no_valid_districts_are_found(monkeypatch: pytest.MonkeyPatch) -> None:
    applied_settings: list[list[str]] = []
    monkeypatch.setattr(service, "_apply_best_effort_local_settings", lambda current_db, settings: applied_settings.append(settings))

    db = _FakeDb(
        [
            _FakeResult(scalar_one=True),
            _FakeResult(scalar_one=6),
            _FakeResult(scalar_one_or_none="geom"),
            _FakeResult(),  # update transform
            _FakeResult(),  # create raw temp
            _FakeResult(scalar_one=1),
            _FakeResult(scalar_one=2),
            _FakeResult(),  # create agg temp
            _FakeResult(scalar_one=0),
        ]
    )
    logs: list[str] = []

    with pytest.raises(ValueError, match="Nessun distretto valido"):
        service.finalize_distretti_shapefile_import(
            db,
            created_by=5,
            source_srid=3003,
            staging_table="cat_distretti_stage",
            log_callback=logs.append,
        )

    assert any("Trasformazione geometrie distretti da SRID 3003" in msg for msg in logs)
    assert any("Distretti [1/4]" in msg for msg in logs)
    assert any("Distretti [2/4]" in msg for msg in logs)
    assert applied_settings and "SET LOCAL jit = off" in applied_settings[0]


def test_finalize_distretti_shapefile_import_completes_and_updates_existing_batch(monkeypatch: pytest.MonkeyPatch) -> None:
    batch_id = uuid4()
    existing_batch = CatImportBatch(
        id=batch_id,
        filename="seed.zip",
        tipo="shapefile_distretti",
        anno_campagna=None,
        hash_file=None,
        righe_totali=0,
        righe_importate=0,
        righe_anomalie=0,
        status="processing",
        report_json={"seed": True},
        created_by=11,
    )
    dropped: list[str] = []
    applied_settings: list[list[str]] = []
    monkeypatch.setattr(service, "drop_staging_table", lambda current_db, table_name: dropped.append(table_name))
    monkeypatch.setattr(service, "_apply_best_effort_local_settings", lambda current_db, settings: applied_settings.append(settings))

    db = _FakeDb(
        [
            _FakeResult(scalar_one=True),
            _FakeResult(scalar_one=10),
            _FakeResult(scalar_one_or_none="shape"),
            _FakeResult(),  # no transform because source_srid=4326? won't be consumed
        ],
        existing_batch=existing_batch,
    )
    # Replace results with exact path for source_srid=4326: no transform call
    db = _FakeDb(
        [
            _FakeResult(scalar_one=True),
            _FakeResult(scalar_one=10),
            _FakeResult(scalar_one_or_none="shape"),
            _FakeResult(),  # create raw temp
            _FakeResult(scalar_one=2),
            _FakeResult(scalar_one=3),
            _FakeResult(),  # create agg temp
            _FakeResult(scalar_one=5),
            _FakeResult(),  # create delta temp
            _FakeResult(scalar_one=1),
            _FakeResult(scalar_one=2),
            _FakeResult(scalar_one=2),
            _FakeResult(scalar_one=4),
            _FakeResult(),  # update distretti
            _FakeResult(),  # insert distretti
            _FakeResult(),  # close current versions
            _FakeResult(rowcount=3),  # insert versions
        ],
        existing_batch=existing_batch,
    )
    logs: list[str] = []

    result = service.finalize_distretti_shapefile_import(
        db,
        created_by=11,
        source_srid=4326,
        staging_table="cat_distretti_stage",
        batch_id=batch_id,
        filename="distretti-final.zip",
        log_callback=logs.append,
        cleanup_staging=True,
    )

    assert result["batch_id"] == str(batch_id)
    assert result["status"] == "completed"
    report = result["report"]
    assert report["seed"] is True
    assert report["staging_table"] == "cat_distretti_stage"
    assert report["righe_staging"] == 10
    assert report["distretti_validi"] == 5
    assert report["distretti_inseriti"] == 1
    assert report["distretti_aggiornati"] == 2
    assert report["distretti_invariati"] == 2
    assert report["distretti_versionati"] == 3
    assert report["distretti_assenti_nello_snapshot"] == 4
    assert report["righe_scartate_senza_numero"] == 2
    assert report["righe_scartate_senza_geometria"] == 3
    assert report["valid_from"]
    assert existing_batch.filename == "distretti-final.zip"
    assert existing_batch.righe_totali == 10
    assert existing_batch.righe_importate == 5
    assert existing_batch.righe_anomalie == 5
    assert existing_batch.status == "completed"
    assert existing_batch.completed_at is not None
    assert db.commits == 1
    assert dropped == ["cat_distretti_stage"]
    assert applied_settings and "SET LOCAL work_mem = '512MB'" in applied_settings[0]
    assert any("Distretti [4/4]" in msg for msg in logs)
    assert db.refreshes == [(existing_batch, ["report_json"])]
    assert not any("ST_Transform" in sql for sql, _ in db.executed)


def test_finalize_distretti_shapefile_import_can_skip_staging_cleanup(monkeypatch: pytest.MonkeyPatch) -> None:
    dropped: list[str] = []
    monkeypatch.setattr(service, "drop_staging_table", lambda current_db, table_name: dropped.append(table_name))
    monkeypatch.setattr(service, "_apply_best_effort_local_settings", lambda current_db, settings: None)

    db = _FakeDb(
        [
            _FakeResult(scalar_one=True),
            _FakeResult(scalar_one=1),
            _FakeResult(scalar_one_or_none="geom"),
            _FakeResult(),  # transform update
            _FakeResult(),  # create raw temp
            _FakeResult(scalar_one=0),
            _FakeResult(scalar_one=0),
            _FakeResult(),  # create agg temp
            _FakeResult(scalar_one=1),
            _FakeResult(),  # create delta temp
            _FakeResult(scalar_one=1),
            _FakeResult(scalar_one=0),
            _FakeResult(scalar_one=0),
            _FakeResult(scalar_one=0),
            _FakeResult(),  # update distretti
            _FakeResult(),  # insert distretti
            _FakeResult(),  # close current versions
            _FakeResult(rowcount=1),
        ]
    )

    service.finalize_distretti_shapefile_import(
        db,
        created_by=3,
        source_srid=3003,
        staging_table="cat_distretti_stage",
        cleanup_staging=False,
    )

    assert dropped == []
    assert any("ST_Transform" in sql for sql, _ in db.executed)


_FINALIZE_MARKERS = [
    "SELECT to_regclass(:table_name) IS NOT NULL",
    'SELECT COUNT(*) FROM "stage"',
    "FROM information_schema.columns",
    'CREATE TEMP TABLE "cat_distretti_raw_stage_12345678" ON COMMIT DROP AS',
    'SELECT COUNT(*) FROM "cat_distretti_raw_stage_12345678" WHERE num_distretto IS NULL',
    "WHERE geometry IS NULL OR ST_IsEmpty(geometry)",
    'CREATE TEMP TABLE "cat_distretti_agg_stage_12345678" ON COMMIT DROP AS',
    'SELECT COUNT(*) FROM "cat_distretti_agg_stage_12345678"',
    'CREATE TEMP TABLE "cat_distretti_delta_stage_12345678" ON COMMIT DROP AS',
    """WHERE action = 'insert'""",
    """WHERE action = 'update'""",
    """WHERE action = 'noop'""",
    "FROM cat_distretti d\n                WHERE NOT EXISTS (",
    "UPDATE cat_distretti d",
    "INSERT INTO cat_distretti (",
    "UPDATE cat_distretti_geometry_versions v",
    "INSERT INTO cat_distretti_geometry_versions (",
]


@pytest.mark.parametrize(
    ("filename", "with_existing_batch", "source_srid", "versioned_rowcount", "cleanup"),
    [
        ("distretti.zip", False, 3003, 3, True),
        (None, False, None, 0, False),
        (None, True, 4326, -1, True),
        ("d.zip", True, 0, 2, False),
        (None, False, 7791, 5, True),
    ],
)
def test_finalize_distretti_statements_params_counters_and_report(
    monkeypatch: pytest.MonkeyPatch,
    filename: str | None,
    with_existing_batch: bool,
    source_srid: int | None,
    versioned_rowcount: int,
    cleanup: bool,
) -> None:
    dropped: list[str] = []
    monkeypatch.setattr(service, "drop_staging_table", lambda current_db, table_name: dropped.append(table_name))
    monkeypatch.setattr(service, "_apply_best_effort_local_settings", lambda current_db, settings: None)
    batch_id = UUID("12345678-1234-5678-1234-567812345678")
    existing_batch = (
        CatImportBatch(id=batch_id, filename="seed.zip", status="processing", report_json={"seed": True})
        if with_existing_batch
        else None
    )
    transform = source_srid not in (None, 0, 4326)  # test oracle, not runtime logic
    results = [_FakeResult(scalar_one=True), _FakeResult(scalar_one=12), _FakeResult(scalar_one_or_none="geom")]
    results += [_FakeResult()] * transform
    results += [_FakeResult(), _FakeResult(scalar_one=1), _FakeResult(scalar_one=2), _FakeResult()]
    results += [_FakeResult(scalar_one=6), _FakeResult()]
    results += [_FakeResult(scalar_one=n) for n in (2, 3, 1, 4)]
    results += [_FakeResult(), _FakeResult(), _FakeResult(), _FakeResult(rowcount=versioned_rowcount)]
    db = _FakeDb(results, existing_batch=existing_batch)
    logs: list[str] = []

    result = service.finalize_distretti_shapefile_import(
        db,
        created_by=4,
        source_srid=source_srid,
        staging_table="stage",
        batch_id=batch_id,
        filename=filename,
        log_callback=logs.append,
        cleanup_staging=cleanup,
    )

    sqls = [sql for sql, _ in db.executed]
    markers = list(_FINALIZE_MARKERS)
    if transform:
        markers.insert(3, 'UPDATE "stage"\n                SET "geom" = ST_Transform(ST_SetSRID("geom", :src_srid), 4326)')
    assert len(sqls) == len(markers)
    for sql, marker in zip(sqls, markers, strict=True):
        assert marker in sql
    params = [p for _, p in db.executed]
    expected_params: list[dict | None] = [{"table_name": "stage"}, None, {"table_name": "stage"}]
    expected_params += [{"src_srid": source_srid}] * transform
    expected_params += [None] * 13
    expected_params.append({"batch_id": str(batch_id), "source_filename": filename or "stage"})
    assert params == expected_params
    assert all("lpad" not in sql.lower() and "ltrim" not in sql.lower() for sql in sqls)
    assert "ON d.num_distretto = s.num_distretto" in sqls[-9]
    assert db.gets == [(CatImportBatch, batch_id)]
    assert (db.commits, db.rollbacks, db.flushes) == (1, 0, 0 if with_existing_batch else 1)
    batch = existing_batch or next(item for item in db.added if isinstance(item, CatImportBatch))
    assert db.added[-1] is batch
    assert db.refreshes == [(batch, ["report_json"])]
    assert batch.filename == (filename or ("seed.zip" if with_existing_batch else "stage"))
    assert (batch.righe_totali, batch.righe_importate, batch.righe_anomalie, batch.status) == (12, 6, 3, "completed")
    report = dict(result["report"])
    assert report.pop("completed_at") == batch.completed_at.isoformat()
    assert report.pop("valid_from")
    expected_report = {
        "staging_table": "stage",
        "righe_staging": 12,
        "distretti_validi": 6,
        "distretti_inseriti": 2,
        "distretti_aggiornati": 3,
        "distretti_invariati": 1,
        "distretti_versionati": versioned_rowcount,
        "distretti_assenti_nello_snapshot": 4,
        "righe_scartate_senza_numero": 1,
        "righe_scartate_senza_geometria": 2,
    }
    if with_existing_batch:
        expected_report["seed"] = True
    assert report == expected_report
    assert type(report["distretti_versionati"]) is int
    assert result["batch_id"] == str(batch_id)
    assert result["status"] == "completed"
    assert dropped == (["stage"] if cleanup else [])
    expected_logs = ["Staging distretti: 12 righe trovate — avvio finalizzazione…"]
    if transform:
        expected_logs.append(f"Trasformazione geometrie distretti da SRID {source_srid} → 4326…")
    expected_logs += [
        "Distretti [1/4]: normalizzazione staging…",
        "Distretti [2/4]: aggregazione per distretto…",
        "Distretti [3/4]: calcolo delta rispetto ai confini correnti…",
        "Distretti [4/4]: upsert distretti e scrittura storico geometrie…",
    ]
    assert logs == expected_logs
