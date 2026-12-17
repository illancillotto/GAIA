"""Original messages on disk, compressed and checked against their SHA-256 at every read."""

import gzip
import hashlib
import os
import shutil
from pathlib import Path
from uuid import UUID, uuid4

from .errors import PostaFailure
from .settings import archive_root, min_free_bytes


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def path_of(mailbox_id: UUID, sha256: str) -> Path:
    return archive_root() / str(mailbox_id) / sha256[:2] / f"{sha256}.eml.gz"


def check_space() -> None:
    root = archive_root()
    root.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(root).free < min_free_bytes():
        raise PostaFailure("Spazio su disco quasi esaurito: archiviazione sospesa")


def save(mailbox_id: UUID, raw: bytes) -> None:
    target = path_of(mailbox_id, digest(raw))
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(f"{target.name}.{uuid4().hex}.tmp")
    with partial.open("wb") as handle:
        handle.write(gzip.compress(raw, mtime=0))
        handle.flush()
        os.fsync(handle.fileno())
    partial.replace(target)


def load(mailbox_id: UUID, sha256: str) -> bytes:
    try:
        raw = gzip.decompress(path_of(mailbox_id, sha256).read_bytes())
    except (OSError, EOFError) as exc:
        raise PostaFailure("Originale non disponibile nell'archivio") from exc
    if digest(raw) != sha256:
        raise PostaFailure("Originale alterato: l'impronta non corrisponde")
    return raw


def remove(mailbox_id: UUID, sha256: str) -> None:
    path_of(mailbox_id, sha256).unlink(missing_ok=True)
