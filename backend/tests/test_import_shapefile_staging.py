"""Characterization tests for ``load_zip_to_staging`` with synthetic shapefiles."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest
import shapefile as pyshp

from app.modules.catasto.services import import_shapefile as service

_REAL_BUILD_CONNECTION = service._build_ogr_pg_connection_string


def _synthetic_shapefile_zip(
    tmp_path: Path, *, inner_name: str = "dati/Particelle.SHP", records: int = 3
) -> bytes:
    """Build a tiny synthetic polygon shapefile and zip it under ``inner_name``."""
    base = tmp_path / "src" / "particelle"
    base.parent.mkdir(parents=True, exist_ok=True)
    with pyshp.Writer(str(base), shapeType=pyshp.POLYGON) as writer:
        writer.field("FOGLIO", "C", size=8)
        writer.field("NOME", "C", size=20)
        for idx in range(records):
            writer.poly([[[idx, 0], [idx + 1, 0], [idx + 1, 1], [idx, 0]]])
            writer.record(str(idx + 1), f"Sintetico {idx}")
    stem = inner_name.rsplit(".", 1)[0]
    ext = inner_name.rsplit(".", 1)[1]
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        zf.write(f"{base}.shp", f"{stem}.{ext}")
        zf.write(f"{base}.shx", f"{stem}.shx")
        zf.write(f"{base}.dbf", f"{stem}.dbf")
        zf.writestr("leggimi.txt", "sintetico")
    return buffer.getvalue()


class _Recorder:
    def __init__(
        self, lines: list[str], returncode: int = 0, *, fail_iteration: bool = False
    ) -> None:
        self.lines = lines
        self.returncode = returncode
        self.fail_iteration = fail_iteration
        self.commands: list[list[str]] = []
        self.kwargs: list[dict] = []
        self.shp_existed: list[bool] = []
        self.closed = 0
        self.waits = 0

    def popen(self, command, **kwargs):
        recorder = self
        self.commands.append(list(command))
        self.kwargs.append(kwargs)
        self.shp_existed.append(Path(command[7]).exists())

        class _Stdout:
            def __iter__(self):
                yield from recorder.lines
                if recorder.fail_iteration:
                    raise OSError("pipe interrotta")

            def close(self) -> None:
                recorder.closed += 1

        class _Process:
            stdout = _Stdout()

            def wait(self) -> int:
                recorder.waits += 1
                return recorder.returncode

        return _Process()


@pytest.fixture
def recorder(monkeypatch: pytest.MonkeyPatch) -> _Recorder:
    rec = _Recorder(["0...10...20", "nessun numero", "15", "250 fatto"])
    monkeypatch.setattr(service, "_build_ogr_pg_connection_string", lambda: "PG:sintetico")
    monkeypatch.setattr(service.subprocess, "Popen", rec.popen)
    return rec


def _track_tempdirs(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    created: list[str] = []
    real_tempdir = service.tempfile.TemporaryDirectory

    class _TrackingTempDir(real_tempdir):  # type: ignore[misc, valid-type]
        def __enter__(self) -> str:
            name = super().__enter__()
            created.append(name)
            return name

    monkeypatch.setattr(service.tempfile, "TemporaryDirectory", _TrackingTempDir)
    return created


def test_real_zip_loads_with_exact_command_progress_and_cleanup(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    created = _track_tempdirs(monkeypatch)
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=10)
    progress: list[tuple[int, int]] = []

    result = service.load_zip_to_staging(
        object(),  # type: ignore[arg-type]
        zip_bytes=zip_bytes,
        progress_callback=lambda done, total: progress.append((done, total)),
    )

    assert result == "Particelle.SHP"
    assert progress == [(0, 10), (1, 10), (2, 10), (10, 10), (10, 10)]
    tmpdir = created[0]
    assert recorder.commands == [
        [
            "ogr2ogr",
            "--config",
            "PG_USE_COPY",
            "YES",
            "-f",
            "PostgreSQL",
            "PG:sintetico",
            str(Path(tmpdir) / "dati" / "Particelle.SHP"),
            "-nln",
            "cat_particelle_staging",
            "-nlt",
            "PROMOTE_TO_MULTI",
            "-lco",
            "GEOMETRY_NAME=wkb_geometry",
            "-lco",
            "UNLOGGED=ON",
            "-overwrite",
            "-progress",
            "-t_srs",
            "EPSG:4326",
            "-s_srs",
            "EPSG:7791",
        ]
    ]
    assert recorder.kwargs == [
        {
            "stdout": service.subprocess.PIPE,
            "stderr": service.subprocess.STDOUT,
            "text": True,
            "bufsize": 1,
        }
    ]
    assert recorder.shp_existed == [True]
    assert recorder.closed == 1
    assert recorder.waits == 1
    assert not Path(tmpdir).exists()


def test_custom_table_without_srid_and_without_callback(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    zip_bytes = _synthetic_shapefile_zip(tmp_path, inner_name="root.shp", records=2)

    result = service.load_zip_to_staging(
        object(),  # type: ignore[arg-type]
        zip_bytes=zip_bytes,
        source_srid=0,
        staging_table="cat_stage_custom",
    )

    assert result == "root.shp"
    command = recorder.commands[0]
    assert command[9] == "cat_stage_custom"
    assert command[-2:] == ["-t_srs", "EPSG:4326"]
    assert "-s_srs" not in command
    assert recorder.closed == 1


def test_empty_shapefile_skips_progress_parsing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=0)
    progress: list[tuple[int, int]] = []

    service.load_zip_to_staging(
        object(),  # type: ignore[arg-type]
        zip_bytes=zip_bytes,
        source_srid=3003,
        progress_callback=lambda done, total: progress.append((done, total)),
    )

    assert progress == [(0, 0)]
    assert recorder.commands[0][-2:] == ["-s_srs", "EPSG:3003"]
    assert recorder.closed == 1


def test_utf8_reader_success_is_not_retried(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    encodings: list[str] = []
    real_reader = pyshp.Reader

    def spy_reader(path, encoding):
        encodings.append(encoding)
        return real_reader(path, encoding=encoding)

    monkeypatch.setattr(pyshp, "Reader", spy_reader)
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=4)

    service.load_zip_to_staging(object(), zip_bytes=zip_bytes)  # type: ignore[arg-type]

    assert encodings == ["utf-8"]


def test_first_shp_in_walk_order_wins_and_walk_stops(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=1)
    real_shp = None

    def fake_walk(root):
        nonlocal real_shp
        real_shp = Path(root) / "dati" / "Particelle.SHP"
        yield (str(Path(root) / "vuota"), [], [])
        yield (str(Path(root) / "dati"), [], ["note.txt", "Particelle.SHP", "altro.shp"])
        raise AssertionError("os.walk consumed beyond the first .shp")

    monkeypatch.setattr(service.os, "walk", fake_walk)

    assert service.load_zip_to_staging(object(), zip_bytes=zip_bytes) == "Particelle.SHP"  # type: ignore[arg-type]
    assert recorder.commands[0][7] == str(real_shp)


def test_zip_without_shp_raises_and_cleans_up(
    monkeypatch: pytest.MonkeyPatch, recorder: _Recorder
) -> None:
    created = _track_tempdirs(monkeypatch)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        zf.writestr("cartella/dati.dbf", b"x")
        zf.writestr("leggimi.shp.txt", b"x")

    with pytest.raises(ValueError) as excinfo:
        service.load_zip_to_staging(object(), zip_bytes=buffer.getvalue())  # type: ignore[arg-type]

    assert str(excinfo.value) == (
        "Nessun file .shp trovato nel ZIP. L'archivio deve contenere i file .shp, .dbf e .shx."
    )
    assert recorder.commands == []
    assert not Path(created[0]).exists()


def test_invalid_zip_raises_bad_zip_and_cleans_up(
    monkeypatch: pytest.MonkeyPatch, recorder: _Recorder
) -> None:
    created = _track_tempdirs(monkeypatch)

    with pytest.raises(zipfile.BadZipFile):
        service.load_zip_to_staging(object(), zip_bytes=b"non uno zip")  # type: ignore[arg-type]

    assert recorder.commands == []
    assert not Path(created[0]).exists()


def test_unreadable_shapefile_raises_latin1_error(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    created = _track_tempdirs(monkeypatch)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        zf.writestr("rotto.shp", b"non un shapefile")
    progress: list[tuple[int, int]] = []

    with pytest.raises(Exception) as excinfo:
        service.load_zip_to_staging(
            object(),  # type: ignore[arg-type]
            zip_bytes=buffer.getvalue(),
            progress_callback=lambda done, total: progress.append((done, total)),
        )

    assert excinfo.value.__context__ is None
    assert progress == []
    assert recorder.commands == []
    assert not Path(created[0]).exists()


def test_connection_error_is_raised_after_initial_progress(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    monkeypatch.setattr(service.settings, "database_url", "sqlite://")
    monkeypatch.setattr(service, "_build_ogr_pg_connection_string", _REAL_BUILD_CONNECTION)
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=2)
    progress: list[tuple[int, int]] = []

    with pytest.raises(ValueError, match="DATABASE_URL deve puntare a PostgreSQL"):
        service.load_zip_to_staging(
            object(),  # type: ignore[arg-type]
            zip_bytes=zip_bytes,
            progress_callback=lambda done, total: progress.append((done, total)),
        )

    assert progress == [(0, 2)]
    assert recorder.commands == []


def test_nonzero_exit_raises_after_closing_stdout(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    created = _track_tempdirs(monkeypatch)
    recorder.returncode = 3
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=4)
    progress: list[tuple[int, int]] = []

    with pytest.raises(ValueError) as excinfo:
        service.load_zip_to_staging(
            object(),  # type: ignore[arg-type]
            zip_bytes=zip_bytes,
            progress_callback=lambda done, total: progress.append((done, total)),
        )

    assert str(excinfo.value) == "ogr2ogr ha restituito exit code 3 durante il caricamento staging."
    assert progress == [(0, 4), (4, 4)]
    assert recorder.closed == 1
    assert not Path(created[0]).exists()


def test_stdout_failure_closes_pipe_and_skips_wait(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, recorder: _Recorder
) -> None:
    created = _track_tempdirs(monkeypatch)
    recorder.fail_iteration = True
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=1)

    with pytest.raises(OSError, match="pipe interrotta"):
        service.load_zip_to_staging(object(), zip_bytes=zip_bytes)  # type: ignore[arg-type]

    assert recorder.closed == 1
    assert recorder.waits == 0
    assert not Path(created[0]).exists()


class _FalsyCallback:
    """Callable whose truthiness is False: the progress guards rely on truthiness."""

    def __init__(self) -> None:
        self.calls: list[tuple[int, int]] = []

    def __bool__(self) -> bool:
        return False

    def __call__(self, done: int, total: int) -> None:
        self.calls.append((done, total))


@pytest.mark.parametrize(
    ("callback_kind", "records", "lines", "expected_progress"),
    [
        ("none", 4, ["10", "50", "100"], None),
        ("falsy", 4, ["10", "50", "100"], []),
        ("list", 0, ["10", "50", "100"], [(0, 0)]),
        ("list", 4, [], [(0, 4), (4, 4)]),
        ("list", 4, ["25", "25 30", "abc", "100"], [(0, 4), (1, 4), (4, 4), (4, 4)]),
        ("list", 8, ["0 5 12", "999"], [(0, 8), (8, 8), (8, 8)]),
    ],
)
def test_progress_guard_matrix_drains_every_line(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    recorder: _Recorder,
    callback_kind: str,
    records: int,
    lines: list[str],
    expected_progress: list[tuple[int, int]] | None,
) -> None:
    consumed: list[str] = []

    def tracked_lines():
        for line in lines:
            consumed.append(line)
            yield line

    recorder.lines = tracked_lines()
    zip_bytes = _synthetic_shapefile_zip(tmp_path, records=records)
    progress: list[tuple[int, int]] = []

    def record_progress(done: int, total: int) -> None:
        progress.append((done, total))

    callbacks = {"none": None, "falsy": _FalsyCallback(), "list": record_progress}
    callback = callbacks[callback_kind]

    result = service.load_zip_to_staging(
        object(),  # type: ignore[arg-type]
        zip_bytes=zip_bytes,
        progress_callback=callback,
    )

    assert result == "Particelle.SHP"
    assert consumed == lines
    assert recorder.closed == 1
    assert recorder.waits == 1
    if callback_kind == "falsy":
        assert callback.calls == expected_progress  # type: ignore[union-attr]
    elif callback_kind == "list":
        assert progress == expected_progress
