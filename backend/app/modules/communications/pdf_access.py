"""Access to definitive local PDFs on the volume shared with the delivery worker."""

import os
import stat
import subprocess
from contextlib import ExitStack, contextmanager

from .policy import Conflict

WORKER_UID = 10001  # deploy/communications/compose.yaml
ACCESS_DENIED = "Il servizio di invio non ha i permessi per leggere il PDF originale."
UNAVAILABLE = "PDF sorgente non disponibile"


class PdfAccessError(Conflict):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def source_error(exc):
    if isinstance(exc, PermissionError):
        return PdfAccessError("pdf_access_denied", ACCESS_DENIED)
    if isinstance(exc, FileNotFoundError):
        return PdfAccessError("pdf_missing", "PDF originale non trovato.")
    return PdfAccessError("pdf_unavailable", UNAVAILABLE)


def _probe(command):
    try:
        return (
            subprocess.run(
                command,
                user=WORKER_UID,
                group=WORKER_UID,
                extra_groups=[],
                env={},
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            ).returncode
            == 0
        )
    except OSError as exc:
        raise Conflict("Verifica dei permessi del servizio di invio non disponibile.") from exc


def _open_at(stack, name, flags, parent=None):
    fd = os.open(name, flags | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    stack.callback(os.close, fd)
    return fd


def _grant(fd, rights):
    # Recalculating the mask on an ACL with masked entries could widen other grants.
    target = f"/proc/self/fd/{fd}"
    try:
        acl = subprocess.check_output(
            ["/usr/bin/getfacl", "-acnp", target], pass_fds=(fd,), env={"LC_ALL": "C"}
        )
        if b"#effective:" in acl:
            raise Conflict("Permessi ACL preesistenti da verificare sul PDF o sulle cartelle.")
        subprocess.run(
            ["/usr/bin/setfacl", "-m", f"u:{WORKER_UID}:{rights}", target],
            pass_fds=(fd,),
            check=True,
            stderr=subprocess.DEVNULL,
        )
    except FileNotFoundError as exc:
        raise Conflict("Strumenti ACL del servizio di invio non disponibili.") from exc


@contextmanager
def _archive_file(path, root):
    """Pin each inode while inspecting and modifying its access ACL."""
    if not path.is_relative_to(root) or ".." in path.parts or path.suffix.lower() != ".pdf":
        raise Conflict("PDF fuori dall'archivio locale condiviso con il servizio di invio.")
    with ExitStack() as stack:
        directory = _open_at(stack, root, os.O_DIRECTORY)
        parents = [(directory, root)]
        current = root
        for name in path.relative_to(root).parts[:-1]:
            directory = _open_at(stack, name, os.O_DIRECTORY, directory)
            current = current / name
            parents.append((directory, current))
        pdf = _open_at(stack, path.name, os.O_RDONLY, directory)
        metadata = os.fstat(pdf)
        if not stat.S_ISREG(metadata.st_mode) or metadata.st_nlink != 1:
            raise Conflict("Il PDF originale deve essere un file regolare senza collegamenti.")
        yield parents, pdf


def ensure_worker_access(path, root):
    """Provision only the canonical PDF and its parents; verify with the worker's UID/GID."""
    read = ["/usr/bin/head", "-c", "1", "--", path]
    try:
        with _archive_file(path, root) as (parents, pdf):
            if _probe(read):
                return
            for directory, location in parents:
                if not _probe(["/usr/bin/test", "-x", location]):
                    _grant(directory, "--x")
            if not _probe(read):
                _grant(pdf, "r--")
            if not _probe(read):
                raise PdfAccessError("pdf_access_denied", ACCESS_DENIED)
    except OSError as exc:
        raise source_error(exc) from exc
    except subprocess.CalledProcessError as exc:
        raise PdfAccessError("pdf_access_denied", ACCESS_DENIED) from exc
