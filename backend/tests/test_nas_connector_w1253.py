"""Characterization of NAS parent-directory creation and transport checks (W1253)."""

import shlex
from pathlib import Path

import pytest

from app.services.nas_connector import NasConnectorError, NasSSHClient

PARENT_CASES = [
    ("file.txt", []),
    ("/file.txt", []),
    ("dir/file.txt", ["mkdir -p dir"]),
    ("/srv/a b/file.txt", ["mkdir -p '/srv/a b'"]),
    ("/srv/nested/dir/", ["mkdir -p /srv/nested/dir"]),
]


class _Channel:
    def recv_exit_status(self) -> int:
        return 0


class _Stream:
    channel = _Channel()

    def read(self, *_args) -> bytes:
        return b""


class _RemoteFile:
    def __init__(self, sink: list[bytes]) -> None:
        self._sink = sink

    def __enter__(self) -> "_RemoteFile":
        return self

    def __exit__(self, *_exc) -> None:
        return None

    def write(self, content: bytes) -> None:
        self._sink.append(content)

    def flush(self) -> None:
        self._sink.append(b"<flush>")


class _Sftp:
    def __init__(self, log: list[tuple]) -> None:
        self._log = log
        self.written: list[bytes] = []

    def file(self, path: str, mode: str) -> _RemoteFile:
        self._log.append(("sftp.file", path, mode))
        return _RemoteFile(self.written)

    def put(self, local: str, remote: str) -> None:
        self._log.append(("sftp.put", local, remote))

    def close(self) -> None:
        self._log.append(("sftp.close",))


class _Client:
    def __init__(self) -> None:
        self.log: list[tuple] = []

    def exec_command(self, command: str, timeout: int):
        self.log.append(("exec", command, timeout))
        return None, _Stream(), _Stream()

    def open_sftp(self) -> _Sftp:
        self.log.append(("open_sftp",))
        return _Sftp(self.log)


def _make_client() -> tuple[NasSSHClient, _Client]:
    fake = _Client()
    nas = NasSSHClient(host="nas", port=22, username="svc", timeout=7, _client=fake)
    return nas, fake


def _mkdir_commands(fake: _Client) -> list[str]:
    return [entry[1] for entry in fake.log if entry[0] == "exec" and entry[1].startswith("mkdir")]


@pytest.mark.parametrize(("destination", "expected_mkdir"), PARENT_CASES)
def test_move_file_creates_parent_only_when_present(
    destination: str, expected_mkdir: list[str]
) -> None:
    nas, fake = _make_client()

    nas.move_file("src.txt", destination)

    assert _mkdir_commands(fake) == expected_mkdir
    assert fake.log[-1] == ("exec", f"mv src.txt {shlex.quote(destination)}", 7)
    assert len(fake.log) == len(expected_mkdir) + 1


@pytest.mark.parametrize(("destination", "expected_mkdir"), PARENT_CASES)
def test_upload_file_creates_parent_only_when_present(
    destination: str, expected_mkdir: list[str]
) -> None:
    nas, fake = _make_client()

    nas.upload_file(destination, b"payload")

    assert _mkdir_commands(fake) == expected_mkdir
    assert fake.log[len(expected_mkdir) :] == [
        ("open_sftp",),
        ("sftp.file", destination, "wb"),
        ("sftp.close",),
    ]


@pytest.mark.parametrize(("destination", "expected_mkdir"), PARENT_CASES)
def test_upload_local_file_creates_parent_only_when_present(
    tmp_path: Path, destination: str, expected_mkdir: list[str]
) -> None:
    source = tmp_path / "local.bin"
    source.write_bytes(b"data")
    nas, fake = _make_client()

    nas.upload_local_file(str(source), destination)

    assert _mkdir_commands(fake) == expected_mkdir
    assert fake.log[len(expected_mkdir) :] == [
        ("open_sftp",),
        ("sftp.put", str(source), destination),
        ("sftp.close",),
    ]


def test_upload_local_file_checks_source_before_creating_parent(tmp_path: Path) -> None:
    nas, fake = _make_client()

    with pytest.raises(NasConnectorError, match="Local file not found"):
        nas.upload_local_file(str(tmp_path / "missing.bin"), "dir/file.txt")

    assert fake.log == []


class _Transport:
    def __init__(self, active: bool) -> None:
        self.active = active
        self.is_active_calls = 0

    def is_active(self) -> bool:
        self.is_active_calls += 1
        return self.active


class _TransportClient:
    def __init__(self, transport: _Transport | None) -> None:
        self.transport = transport
        self.closed = False

    def get_transport(self) -> _Transport | None:
        return self.transport

    def close(self) -> None:
        self.closed = True


def test_get_client_reuses_client_with_active_transport() -> None:
    transport = _Transport(active=True)
    existing = _TransportClient(transport)
    nas = NasSSHClient(host="nas", port=22, username="svc", timeout=7, _client=existing)

    assert nas._get_client() is existing
    assert existing.closed is False
    assert transport.is_active_calls == 1


@pytest.mark.parametrize(
    ("transport", "expected_is_active_calls"),
    [(None, 0), (_Transport(active=False), 2)],
)
def test_shell_uploads_reject_missing_or_inactive_transport(
    tmp_path: Path, transport: _Transport | None, expected_is_active_calls: int
) -> None:
    source = tmp_path / "local.bin"
    source.write_bytes(b"data")
    nas = NasSSHClient(host="nas", port=22, username="svc", timeout=7)
    client = _TransportClient(transport)
    probe = transport or _Transport(active=False)

    with pytest.raises(NasConnectorError, match=r"^SSH transport is not active$"):
        nas._upload_file_via_shell(client, "/remote/file.txt", b"payload")
    with pytest.raises(NasConnectorError, match=r"^SSH transport is not active$"):
        nas._upload_local_file_via_shell(client, source, "/remote/file.txt")

    assert probe.is_active_calls == expected_is_active_calls
