"""Read the plain values INAZ returns in the HR query results."""

from datetime import datetime

DAY_FORMATS = ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y", "%d/%m/%Y %H:%M:%S", "%Y%m%d")


def text(value):
    return " ".join(str(value or "").split())


def parse_day(value):
    raw = text(value).split(".")[0]
    for fmt in DAY_FORMATS:
        try:
            return datetime.strptime(raw, fmt).date().isoformat()
        except ValueError:
            continue
    return None
