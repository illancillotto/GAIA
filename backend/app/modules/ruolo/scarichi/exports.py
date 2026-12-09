"""CSV downloads. Cells that a spreadsheet would run as formulas are neutralized."""

import csv
from io import StringIO


def to_csv(header: list[str], rows) -> str:
    output = StringIO()
    writer = csv.writer(output, delimiter=";")
    writer.writerow(header)
    for row in rows:
        writer.writerow([_safe(row.get(name)) for name in header])
    return "﻿" + output.getvalue()


def _safe(value):
    if isinstance(value, str) and value[:1] in "=+-@\t\r" and value:
        try:
            float(value)
        except ValueError:
            return f"'{value}"
    return value
