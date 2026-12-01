"""Linux deployment contract: open the original under the same UID/GID as the worker."""

import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest

from app.modules.communications.pdf_access import WORKER_UID, ensure_worker_access


@pytest.mark.skipif(os.geteuid() != 0, reason="Identity switch requires the privileged backend")
def test_worker_reads_one_private_pdf_after_provisioning():
    def worker(*command):
        return subprocess.run(
            command, user=WORKER_UID, group=WORKER_UID, extra_groups=[], capture_output=True
        )

    with TemporaryDirectory(dir="/tmp") as work:
        root = Path(work)
        folder = root / "batch"
        folder.mkdir(mode=0o700)
        pdf = folder / "avviso.pdf"
        pdf.write_bytes(b"%PDF-sintetico")
        pdf.chmod(0o600)
        other = folder / "altra-pratica.pdf"
        other.touch(mode=0o600)

        assert worker("/bin/cat", pdf).returncode != 0
        ensure_worker_access(pdf, root)
        ensure_worker_access(pdf, root)
        assert worker("/bin/cat", pdf).stdout == b"%PDF-sintetico"
        assert worker("/usr/bin/test", "-w", pdf).returncode != 0
        assert worker("/bin/ls", folder).returncode != 0
        assert worker("/bin/cat", other).returncode != 0
        subprocess.run(["setfacl", "-x", f"u:{WORKER_UID}", pdf], check=True)
        assert worker("/bin/cat", pdf).returncode != 0
