from __future__ import annotations

from pathlib import Path

import pytest

from app.modules.catasto.services import delivery_points_import as service

REMOTE_ROOT = "/volume1/share/root"
WITH_METER = service.POINT_FOLDER_WITH_METER
WITHOUT_METER = service.POINT_FOLDER_WITHOUT_METER
EXPECTED_LAYOUT_MESSAGE = (
    "La cartella {root} deve contenere Punti_Cons-Con_contatoti e Punti_Cons-Con_Senza_contatoti"
)


class _SiblingClient:
    def __init__(self, output: str) -> None:
        self.output = output
        self.calls: list[tuple[str, str]] = []

    def path_exists(self, path: str) -> bool:
        self.calls.append(("path_exists", path))
        return path == "/volume1"

    def run_command(self, command: str) -> str:
        self.calls.append(("run_command", command))
        return self.output


@pytest.mark.parametrize(
    ("output", "expected"),
    [
        ("  /volume1/Settore Catasto  \n", "/volume1/Settore Catasto"),
        ("\n   \n/volume1/Altro\n\t/volume1/SETTORE catasto\t\r\n\n", "/volume1/SETTORE catasto"),
        ("/volume1/Settore Catasto\n/volume1/settore catasto", "/volume1/Settore Catasto"),
    ],
)
def test_resolve_remote_directory_strips_and_skips_blank_sibling_lines(
    output: str, expected: str
) -> None:
    client = _SiblingClient(output)

    result = service._resolve_remote_directory_path_case_insensitive(
        client, "/volume1/settore catasto"
    )

    assert result == expected
    assert client.calls == [
        ("path_exists", "/volume1/settore catasto"),
        ("path_exists", "/volume1"),
        ("path_exists", "/volume1/settore catasto"),
        ("run_command", "find /volume1 -mindepth 1 -maxdepth 1 -type d -print"),
    ]


@pytest.mark.parametrize("output", ["", "\n", "   \n\t\n", "/volume1/Altro\n  \n"])
def test_resolve_remote_directory_without_matching_sibling_raises(output: str) -> None:
    with pytest.raises(ValueError) as exc_info:
        service._resolve_remote_directory_path_case_insensitive(
            _SiblingClient(output), "/volume1/settore catasto"
        )

    assert str(exc_info.value) == "Cartella non trovata: /volume1/settore catasto"


class _TreeClient:
    def __init__(self, output: str, existing: set[str] | None = None) -> None:
        self.output = output
        self.existing = (
            existing
            if existing is not None
            else {REMOTE_ROOT, f"{REMOTE_ROOT}/{WITH_METER}", f"{REMOTE_ROOT}/{WITHOUT_METER}"}
        )
        self.commands: list[str] = []
        self.downloads: list[tuple[str, str]] = []

    def path_exists(self, path: str) -> bool:
        return path in self.existing

    def run_command(self, command: str) -> str:
        self.commands.append(command)
        return self.output

    def download_to_local(self, remote_path: str, local_path: str) -> None:
        self.downloads.append((remote_path, local_path))


def test_download_remote_tree_strips_lines_and_keeps_order(monkeypatch) -> None:
    output = (
        f"\n  {REMOTE_ROOT}/{WITHOUT_METER}/D24_Punti_Consegna.DBF  \n"
        "   \n"
        f"\t{REMOTE_ROOT}/{WITH_METER}/D24_Punti_Consegna.shp\r\n"
        f"{REMOTE_ROOT}/{WITH_METER}/readme.txt\n"
        f"{REMOTE_ROOT}/{WITH_METER}/D24_Punti_Consegna.qix\n\n"
    )
    client = _TreeClient(output)
    monkeypatch.setattr(service, "get_nas_client", lambda: client)

    temp_dir = service._download_remote_delivery_points_tree("smb://nas/share/root")
    try:
        local_root = Path(temp_dir.name)
        assert client.commands == [
            "find /volume1/share/root \\( -iname '*.shp' -o -iname '*.dbf' -o -iname '*.shx' "
            "-o -iname '*.prj' -o -iname '*.cpg' -o -iname '*.qmd' -o -iname '*.qix' \\) "
            "-type f -print"
        ]
        assert client.downloads == [
            (
                f"{REMOTE_ROOT}/{WITHOUT_METER}/D24_Punti_Consegna.DBF",
                str(local_root / WITHOUT_METER / "D24_Punti_Consegna.DBF"),
            ),
            (
                f"{REMOTE_ROOT}/{WITH_METER}/D24_Punti_Consegna.shp",
                str(local_root / WITH_METER / "D24_Punti_Consegna.shp"),
            ),
            (
                f"{REMOTE_ROOT}/{WITH_METER}/D24_Punti_Consegna.qix",
                str(local_root / WITH_METER / "D24_Punti_Consegna.qix"),
            ),
        ]
        assert (local_root / WITH_METER).is_dir()
        assert (local_root / WITHOUT_METER).is_dir()
    finally:
        temp_dir.cleanup()


@pytest.mark.parametrize("output", ["", "\n", "  \n\t\r\n   "])
def test_download_remote_tree_with_only_blank_lines_raises_and_cleans_up(
    output: str, monkeypatch
) -> None:
    client = _TreeClient(output)
    monkeypatch.setattr(service, "get_nas_client", lambda: client)
    created: list[str] = []
    original_temporary_directory = service.TemporaryDirectory

    def _tracking_temporary_directory(*args, **kwargs):
        temp_dir = original_temporary_directory(*args, **kwargs)
        created.append(temp_dir.name)
        return temp_dir

    monkeypatch.setattr(service, "TemporaryDirectory", _tracking_temporary_directory)

    with pytest.raises(ValueError) as exc_info:
        service._download_remote_delivery_points_tree("smb://nas/share/root")

    assert str(exc_info.value) == "Nessuno shapefile trovato nella cartella: smb://nas/share/root"
    assert client.downloads == []
    assert len(created) == 1
    assert not Path(created[0]).exists()


def test_download_remote_tree_layout_error_message_is_exact(monkeypatch) -> None:
    client = _TreeClient("", existing={REMOTE_ROOT, f"{REMOTE_ROOT}/{WITH_METER}"})
    monkeypatch.setattr(service, "get_nas_client", lambda: client)

    with pytest.raises(ValueError) as exc_info:
        service._download_remote_delivery_points_tree("smb://nas/share/root")

    assert str(exc_info.value) == EXPECTED_LAYOUT_MESSAGE.format(root="smb://nas/share/root")
    assert client.commands == []


@pytest.mark.parametrize("missing", [WITH_METER, WITHOUT_METER])
def test_import_layout_error_message_is_exact(tmp_path: Path, missing: str) -> None:
    for folder in (WITH_METER, WITHOUT_METER):
        if folder != missing:
            (tmp_path / folder).mkdir()

    class _NoDb:
        def execute(self, *args, **kwargs):
            raise AssertionError("no query expected before layout validation")

    with pytest.raises(ValueError) as exc_info:
        service.import_delivery_points_2026_def(_NoDb(), root_path=tmp_path)

    assert str(exc_info.value) == EXPECTED_LAYOUT_MESSAGE.format(root=tmp_path)


def test_layout_error_message_reads_folder_names_at_raise_time(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(service, "POINT_FOLDER_WITH_METER", "Con")
    monkeypatch.setattr(service, "POINT_FOLDER_WITHOUT_METER", "Senza")
    (tmp_path / "Con").mkdir()

    with pytest.raises(ValueError) as exc_info:
        service.import_delivery_points_2026_def(object(), root_path=tmp_path)

    assert str(exc_info.value) == f"La cartella {tmp_path} deve contenere Con e Senza"
