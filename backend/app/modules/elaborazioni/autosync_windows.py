from datetime import date, datetime, time, timedelta


def _interval_cycle_date(local_now: datetime, interval: str) -> date | None:
    current_time = local_now.time()
    start_text, end_text = interval.split("-")
    start, end = time.fromisoformat(start_text), time.fromisoformat(end_text)
    if start == end or start <= current_time < end:
        return local_now.date()
    if start > end:
        if current_time >= start:
            return local_now.date()
        if current_time < end:
            return local_now.date() - timedelta(days=1)


def window_context(local_now: datetime, windows: str) -> tuple[bool, str]:
    for interval in windows.split(","):
        cycle_date = _interval_cycle_date(local_now, interval)
        if cycle_date is not None:
            return True, cycle_date.isoformat()
    return False, local_now.date().isoformat()
