"""Work beside a justified absence completes the theoretical day, then becomes overtime.

Decided on 9/12/2026 after the union assembly of 19/11: ordinary minutes plus the
absence justified by INAZ never exceed the theoretical day. The minutes worked
beyond it are overtime, as INAZ counts them. Corrected the same day (choice B):
below 15 minutes INAZ recognizes no overtime, so those minutes do not count.
"""

from dataclasses import replace

MIN_OVERTIME_MINUTES = 15


def cap_ordinary_beside_absence(recognized, record, expected, covered):
    if recognized is None or not covered or not expected:
        return recognized
    justified = min(covered, getattr(record, "justified_minutes", None) or covered)
    excess = recognized.ordinary_minutes + justified - expected
    if excess <= 0:
        return recognized
    ordinary = recognized.ordinary_minutes - excess
    return replace(
        recognized,
        ordinary_minutes=ordinary,
        overtime_minutes=recognized.overtime_minutes + (excess if excess >= MIN_OVERTIME_MINUTES else 0),
        ordinary_night_minutes=min(recognized.ordinary_night_minutes, ordinary),
    )
