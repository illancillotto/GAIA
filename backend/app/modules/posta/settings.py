"""Environment knobs shared by API and worker."""

import os
from pathlib import Path

MAX_MESSAGE_BYTES = 200 * 1024 * 1024
TRASH_DAYS = 30
EXPORT_MAX_MESSAGES = 1000
EXPORT_MAX_BYTES = 500 * 1024 * 1024


def archive_root() -> Path:
    return Path(os.environ.get("POSTA_ARCHIVE_PATH", "/data/posta"))


def min_free_bytes() -> int:
    return int(os.environ.get("POSTA_MIN_FREE_GB", "20")) * 1024**3


def backfill_hours() -> tuple[int, int]:
    """Local hours (Europe/Rome) when the history may be downloaded."""
    start, _, end = os.environ.get("POSTA_BACKFILL_HOURS", "19-7").partition("-")
    return int(start), int(end)
