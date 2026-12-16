"""Employee vouchers on day rows built from INAZ SQL: same rule, plus notices."""

import pytest

from app.modules.presenze.services import inaz_hr_day_voucher as voucher

GROUP = "CARTELLINO Gruppo Ore "
TUESDAY, MONDAY = "2026-11-10", "2026-11-09"


def day_row(ordinary="06:25", overtime="00:00", extra="00:00", requests=(), **more):
    return {
        "schedule_code": "IMP1",
        "detail_day_summary": {"Extra orario": extra},
        "detail_day_totals": {
            GROUP + "Ordinarie": ordinary,
            GROUP + "Straordinario": overtime,
            GROUP + "Maggior Presenza": extra,
        },
        "detail_requests": list(requests),
    } | more


def overtime(start="15:00", end="17:30", state="RIC", approval="RIC", code="STR"):
    return {
        "KEvento": f"{code} - Straordinario",
        "Stato": state,
        "Approvazione": approval,
        "Dalle": start,
        "Alle": end,
    }


def qualified(key, code):
    return {
        "rapporto": key,
        "periodi_qualifica": "1",
        "qualifiche_risolte": "1",
        "qualifica_min": code,
        "qualifica_max": code,
    }


def test_gaia_contract_wins_over_inaz_qualification():
    rapporti = [qualified("1", "I"), qualified("2", "O"), qualified("3", "Q"), qualified("4", "I")]
    people = [
        {"id": "a", "contratto": "operaio"},
        {"id": "b", "contratto": "impiegato"},
        {"id": "c", "contratto": None},
        {"id": "senza-rapporto", "contratto": "impiegato"},
    ]
    links = {"a": "1", "b": "2", "c": "3"}
    assert voucher.employee_contracts(rapporti, people, links) == {"2", "3", "4"}


@pytest.mark.parametrize(
    ("day", "row", "expected"),
    [
        (TUESDAY, day_row(overtime="02:00"), True),
        (TUESDAY, day_row(overtime="01:59"), False),
        (TUESDAY, day_row(ordinary="00:00", overtime="05:00"), False),
        (TUESDAY, day_row(extra="03:00"), False),
        (MONDAY, day_row(extra="03:00"), True),
        ("2026-06-08", day_row(extra="03:00"), False),
    ],
)
def test_voucher_follows_the_rule_in_use(day, row, expected):
    assert voucher.has_voucher(row, day) is expected


def test_monday_return_reads_the_punches_in_time_order():
    punches = [{"entry": "14:30", "exit": "16:30"}, {"entry": "07:30", "exit": "13:30"}]
    row = day_row(schedule_code="RIENTRO IMP", punches=punches)
    assert voucher.has_voucher(row, MONDAY) is True
    punches[0]["exit"] = "16:29"
    assert voucher.has_voucher(row, MONDAY) is False


@pytest.mark.parametrize(
    ("row", "expected"),
    [
        (day_row(extra="02:30", requests=[overtime()]), voucher.WAITING),
        (day_row(extra="02:30", requests=[overtime(approval="ACC")]), voucher.APPROVED),
        # The approved part alone does not reach two hours.
        (
            day_row(
                extra="02:30",
                requests=[overtime("15:00", "16:00", approval="ACC"), overtime("16:00", "17:30")],
            ),
            voucher.WAITING,
        ),
        (day_row(overtime="01:00", extra="01:00", requests=[overtime()]), voucher.WAITING),
        # Only minutes really worked beyond the schedule can become overtime.
        (day_row(extra="01:00", requests=[overtime()]), None),
        (day_row(ordinary="00:00", extra="02:30", requests=[overtime()]), None),
        (day_row(extra="02:30", requests=[overtime(state="FRU")]), None),
        (day_row(extra="02:30", requests=[overtime(code="P. STR")]), None),
        (day_row(extra="02:30", requests=[overtime(start=None)]), None),
        (day_row(requests=[]), None),
    ],
)
def test_overtime_notice(row, expected):
    assert voucher.overtime_notice(row) == expected


def test_report_counts_shared_days_and_lists_what_only_the_query_sees():
    sql = {
        ("1", TUESDAY): day_row(overtime="02:00"),
        ("1", "2026-11-11"): day_row(overtime="02:00"),
        ("1", "2026-11-12"): day_row(extra="02:30", requests=[overtime()]),
        ("2", TUESDAY): day_row(overtime="02:00"),
        ("2", "2026-11-11"): day_row(),
        ("9", TUESDAY): day_row(overtime="02:00"),
    }
    scraper = {
        ("1", TUESDAY): day_row(overtime="02:00"),
        ("1", "2026-11-11"): day_row(),
        ("1", "2026-11-12"): day_row(),
    }
    report = voucher.voucher_report({"1", "2"}, sql, scraper)
    assert report == {
        "impiegati": 2,
        "giorni_entrambi": 3,
        "buoni_sql": 2,
        "buoni_scraper": 1,
        "diversi": 1,
        "campione": [{"rapporto": "1", "giorno": "2026-11-11", "sql": True, "scraper": False}],
        "solo_sql": [{"rapporto": "2", "giorno": TUESDAY}],
        "avvisi": [{"rapporto": "1", "giorno": "2026-11-12", "avviso": voucher.WAITING}],
    }
    assert list(voucher.voucher_lines(report)) == [
        "buoni impiegati 2 giorni 3 SQL 2 scraper 1 diversi 1",
        "buoni solo SQL 1",
        "avvisi buono {'straordinario_in_attesa': 1}",
    ]
