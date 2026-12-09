"""Lossy reduction of the PDFs that would not fit in one PEC.

The PEC provider accepts messages up to 100 MB; base64 makes attachments about a
third larger, so 70 MB of PDFs is the most that still fits with the notice.
Ghostscript re-samples the images at 150 dpi: on the 2024 maps (orthophoto
mosaics) lines, numbers and place names stay readable, text stays vector.
"""

import shutil
import subprocess
import tempfile
from pathlib import Path

PEC_BUDGET_BYTES = 70_000_000
DPI_SETTINGS = "/ebook"  # 150 dpi
TIMEOUT_SECONDS = 300


class ReductionUnavailable(RuntimeError):
    """Ghostscript is missing or failed: the files cannot be reduced."""


def shrink(content: bytes) -> bytes:
    """Returns the PDF re-sampled at 150 dpi, or the original when that is not smaller.

    Uploaded files are untrusted: Ghostscript runs with -dSAFER and a timeout.
    """
    binary = shutil.which("gs")
    if binary is None:
        raise ReductionUnavailable("Ghostscript non disponibile sul server")
    with tempfile.TemporaryDirectory(prefix="scarichi-gs-") as folder:
        source, target = Path(folder, "in.pdf"), Path(folder, "out.pdf")
        source.write_bytes(content)
        command = [
            binary,
            "-q",
            "-dSAFER",
            "-dBATCH",
            "-dNOPAUSE",
            "-sDEVICE=pdfwrite",
            f"-dPDFSETTINGS={DPI_SETTINGS}",
            f"-sOutputFile={target}",
            str(source),
        ]
        try:
            subprocess.run(command, capture_output=True, timeout=TIMEOUT_SECONDS, check=True)
        except (subprocess.SubprocessError, OSError) as exc:
            raise ReductionUnavailable("Riduzione del PDF non riuscita") from exc
        reduced = target.read_bytes() if target.exists() else b""
    return reduced if reduced and len(reduced) < len(content) else content
