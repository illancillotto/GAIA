from __future__ import annotations

import hashlib
import json
from dataclasses import asdict
from pathlib import Path

import pytest

from app.scripts.nas_db_transfer import (
    BackupManifest,
    TransferError,
    _resolve_decryption_passphrase,
    download_dump,
)
from app.services.backup_encryption import encrypt_file

REMOTE_ROOT = "/volume1/Backups/GAIA/db"
REMOTE_DUMP = f"{REMOTE_ROOT}/archives/2026/06/gaia.dump.enc"
PASSPHRASE_VAR = "ELABORAZIONI_DB_BACKUP_ENCRYPTION_PASSPHRASE"
PLAINTEXT = b"plaintext-backup"


def _sha(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def _manifest(payload: bytes, **overrides: object) -> BackupManifest:
    values: dict[str, object] = {
        "version": 1,
        "backup_id": "gaia-20260619-101112",
        "project": "GAIA",
        "created_at": "2026-06-19T10:11:12Z",
        "created_by_host": "gaia-dev",
        "env_file": ".env",
        "db_name": "gaia",
        "db_user": "gaia_app",
        "dump_filename": "gaia.dump",
        "dump_format": "custom",
        "sha256": _sha(payload),
        "size_bytes": len(payload),
        "label": None,
        "remote_root": REMOTE_ROOT,
        "remote_dump_path": REMOTE_DUMP,
        "remote_manifest_path": f"{REMOTE_DUMP}.manifest.json",
    }
    values.update(overrides)
    return BackupManifest(**values)  # type: ignore[arg-type]


class FakeClient:
    def __init__(self, manifest: BackupManifest, payload: bytes) -> None:
        self.manifest = manifest
        self.payload = payload
        self.calls: list[tuple[str, ...]] = []

    def path_exists(self, path: str) -> bool:
        self.calls.append(("path_exists", path))
        return True

    def download_file(self, path: str) -> bytes:
        self.calls.append(("download_file", path))
        return json.dumps(asdict(self.manifest)).encode("utf-8")

    def download_to_local(self, remote_path: str, local_path: str) -> None:
        self.calls.append(("download_to_local", remote_path, Path(local_path).name))
        Path(local_path).write_bytes(self.payload)

    def close(self) -> None:
        self.calls.append(("close",))


def _install(
    monkeypatch: pytest.MonkeyPatch, manifest: BackupManifest, payload: bytes
) -> FakeClient:
    client = FakeClient(manifest, payload)
    monkeypatch.setattr("app.scripts.nas_db_transfer.get_nas_client", lambda: client)
    return client


def _encrypted(tmp_path: Path, passphrase: str = "super-secret-passphrase") -> bytes:
    source = tmp_path / "plain-source.dump"
    target = tmp_path / "plain-source.dump.enc"
    source.write_bytes(PLAINTEXT)
    encrypt_file(source, target, passphrase)
    return target.read_bytes()


def _encrypted_manifest(payload: bytes, **overrides: object) -> BackupManifest:
    values: dict[str, object] = {
        "dump_filename": "gaia.dump.enc",
        "encryption": {"scheme": "aes-256-ctr+hmac-sha256", "passphrase_env_var": PASSPHRASE_VAR},
        "plaintext_dump_filename": "restored.dump",
        "plaintext_sha256": _sha(PLAINTEXT),
        "plaintext_size_bytes": len(PLAINTEXT),
    }
    values.update(overrides)
    return _manifest(payload, **values)


def test_plain_download_writes_manifest_prints_paths_and_keeps_call_order(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    manifest = _manifest(b"data")
    client = _install(monkeypatch, manifest, b"data")
    out_dir = tmp_path / "out"

    result = download_dump(str(out_dir), f"{REMOTE_ROOT}/", "")

    dump_path = out_dir.resolve() / "gaia.dump"
    assert result == str(dump_path)
    assert dump_path.read_bytes() == b"data"
    manifest_file = out_dir / "gaia.dump.manifest.json"
    assert (
        manifest_file.read_text(encoding="utf-8") == json.dumps(asdict(manifest), indent=2) + "\n"
    )
    assert client.calls == [
        ("path_exists", f"{REMOTE_ROOT}/latest.json"),
        ("download_file", f"{REMOTE_ROOT}/latest.json"),
        ("download_to_local", REMOTE_DUMP, "gaia.dump"),
        ("close",),
    ]
    captured = capsys.readouterr()
    assert captured.out == f"{dump_path}\n"
    assert captured.err == (
        f"==> Download manifest da NAS: {REMOTE_ROOT}/latest.json\n"
        f"==> Download dump da NAS: {REMOTE_DUMP}\n"
        f"==> Download NAS completato: {dump_path}\n"
    )


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        (
            {"sha256": "0" * 64},
            f"SHA256 locale non coerente: atteso {'0' * 64}, ottenuto {_sha(b'data')}",
        ),
        ({"size_bytes": 999}, "Dimensione locale non coerente: atteso 999, ottenuto 4"),
    ],
)
def test_plain_download_rejects_checksum_and_size_mismatch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, overrides: dict[str, object], message: str
) -> None:
    client = _install(monkeypatch, _manifest(b"data", **overrides), b"data")

    with pytest.raises(TransferError) as exc_info:
        download_dump(str(tmp_path), REMOTE_ROOT, "/explicit/manifest.json")

    assert str(exc_info.value) == message
    assert client.calls[0] == ("download_file", "/explicit/manifest.json")
    assert client.calls[-1] == ("close",)
    assert (tmp_path / "gaia.dump").read_bytes() == b"data"


def test_encrypted_download_skips_optional_plaintext_checks_and_strips_suffix(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    payload = _encrypted(tmp_path)
    manifest = _encrypted_manifest(
        payload, plaintext_dump_filename=None, plaintext_sha256=None, plaintext_size_bytes=None
    )
    _install(monkeypatch, manifest, payload)
    monkeypatch.setenv(PASSPHRASE_VAR, "super-secret-passphrase")
    out_dir = tmp_path / "out"

    result = download_dump(str(out_dir), REMOTE_ROOT, "")

    decrypted = out_dir.resolve() / "gaia.dump"
    assert result == str(decrypted)
    assert decrypted.read_bytes() == PLAINTEXT
    assert not (out_dir / "gaia.dump.enc").exists()
    captured = capsys.readouterr()
    assert captured.out == f"{decrypted}\n"
    assert captured.err.endswith(f"==> Download NAS completato e decrittato: {decrypted}\n")


def test_encrypted_download_uses_plaintext_filename_when_checks_pass(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    payload = _encrypted(tmp_path)
    _install(monkeypatch, _encrypted_manifest(payload), payload)
    monkeypatch.setenv(PASSPHRASE_VAR, "super-secret-passphrase")

    result = download_dump(str(tmp_path / "out"), REMOTE_ROOT, "")

    assert Path(result).name == "restored.dump"
    assert Path(result).read_bytes() == PLAINTEXT


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        (
            {"plaintext_sha256": "f" * 64},
            f"SHA256 plaintext non coerente: atteso {'f' * 64}, ottenuto {_sha(PLAINTEXT)}",
        ),
        (
            {"plaintext_sha256": "", "plaintext_size_bytes": 1},
            f"Dimensione plaintext non coerente: atteso 1, ottenuto {len(PLAINTEXT)}",
        ),
        (
            {"plaintext_size_bytes": 2},
            f"Dimensione plaintext non coerente: atteso 2, ottenuto {len(PLAINTEXT)}",
        ),
    ],
)
def test_encrypted_download_rejects_plaintext_mismatch_and_removes_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, overrides: dict[str, object], message: str
) -> None:
    payload = _encrypted(tmp_path)
    _install(monkeypatch, _encrypted_manifest(payload, **overrides), payload)
    monkeypatch.setenv(PASSPHRASE_VAR, "super-secret-passphrase")
    out_dir = tmp_path / "out"

    with pytest.raises(TransferError) as exc_info:
        download_dump(str(out_dir), REMOTE_ROOT, "")

    assert str(exc_info.value) == message
    assert sorted(path.name for path in out_dir.iterdir()) == ["gaia.dump.enc.manifest.json"]


def test_encrypted_download_wraps_decryption_error_and_removes_ciphertext(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    payload = _encrypted(tmp_path)
    _install(monkeypatch, _encrypted_manifest(payload), payload)
    monkeypatch.setenv(PASSPHRASE_VAR, "wrong-passphrase")
    out_dir = tmp_path / "out"

    with pytest.raises(TransferError) as exc_info:
        download_dump(str(out_dir), REMOTE_ROOT, "")

    cipher_path = out_dir.resolve() / "gaia.dump.enc"
    assert str(exc_info.value) == f"Encrypted backup integrity check failed: {cipher_path}"
    assert sorted(path.name for path in out_dir.iterdir()) == ["gaia.dump.enc.manifest.json"]


@pytest.mark.parametrize(
    ("encryption", "env", "expected"),
    [
        ({"scheme": "x"}, {PASSPHRASE_VAR: " default-pass "}, "default-pass"),
        (
            {"passphrase_env_var": "CUSTOM_PASS"},
            {"NAS_DB_BACKUP_PASSPHRASE": "nas-pass"},
            "nas-pass",
        ),
        (
            {"passphrase_env_var": "NAS_DB_BACKUP_PASSPHRASE"},
            {"NAS_DB_BACKUP_PASSPHRASE": "own"},
            "own",
        ),
    ],
)
def test_resolve_decryption_passphrase_sources(
    monkeypatch: pytest.MonkeyPatch, encryption: dict[str, str], env: dict[str, str], expected: str
) -> None:
    for name in (PASSPHRASE_VAR, "CUSTOM_PASS", "NAS_DB_BACKUP_PASSPHRASE"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)

    assert _resolve_decryption_passphrase(_manifest(b"x", encryption=encryption)) == expected


@pytest.mark.parametrize("env_var", ["CUSTOM_PASS", "NAS_DB_BACKUP_PASSPHRASE"])
def test_resolve_decryption_passphrase_missing(
    monkeypatch: pytest.MonkeyPatch, env_var: str
) -> None:
    for name in (PASSPHRASE_VAR, "CUSTOM_PASS", "NAS_DB_BACKUP_PASSPHRASE"):
        monkeypatch.delenv(name, raising=False)

    with pytest.raises(TransferError) as exc_info:
        _resolve_decryption_passphrase(_manifest(b"x", encryption={"passphrase_env_var": env_var}))

    assert (
        str(exc_info.value)
        == f"Missing backup decryption passphrase in environment variable: {env_var}"
    )
