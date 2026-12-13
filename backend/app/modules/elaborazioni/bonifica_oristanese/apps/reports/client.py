from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from app.modules.elaborazioni.bonifica_oristanese.apps.client import BonificaDatatableClient
from app.modules.elaborazioni.bonifica_oristanese.apps.registry import get_bonifica_app
from app.modules.elaborazioni.bonifica_oristanese.parsers import clean_html_text

REPORTS_APP = get_bonifica_app("reports")


@dataclass(frozen=True)
class BonificaReportRow:
    external_code: str
    report_type_name: str
    urgent: bool
    description: str | None
    reporter_name: str | None
    area_code: str | None
    created_at_text: str | None
    latitude_text: str | None
    longitude_text: str | None
    archived: bool
    status_text: str | None
    assigned_responsibles: str | None


def _optional_text(value: object) -> str | None:
    return clean_html_text(value) or None


class BonificaReportsClient(BonificaDatatableClient):
    async def fetch_reports(
        self,
        *,
        date_from: date,
        date_to: date,
    ) -> tuple[list[BonificaReportRow], int]:
        rows, _total = await self.fetch_all_datatable_rows(
            REPORTS_APP.list_path,
            columns_count=REPORTS_APP.columns_count,
            page_size=250,
            extra_params={
                "enable_date_filter": 1,
                "date_start": date_from.isoformat(),
                "date_end": date_to.isoformat(),
                # White uses `show_archived=1` as archived-only dataset.
                "show_archived": 0,
                # `simplified` keeps one logical row per report and avoids
                # the duplicated records exposed by the detailed export.
                "export_details": "simplified",
            },
        )
        parsed: list[BonificaReportRow] = []
        seen_external_codes: set[str] = set()
        for row in rows:
            if not isinstance(row, list) or len(row) < 19:
                continue
            external_code = clean_html_text(row[0])
            if not external_code or external_code in seen_external_codes:
                continue
            seen_external_codes.add(external_code)
            parsed.append(
                BonificaReportRow(
                    external_code=external_code,
                    report_type_name=clean_html_text(row[1]),
                    urgent=clean_html_text(row[2]).lower() == "si",
                    description=_optional_text(row[3]),
                    reporter_name=_optional_text(row[4]),
                    area_code=_optional_text(row[5]),
                    created_at_text=_optional_text(row[6]),
                    latitude_text=_optional_text(row[7]),
                    longitude_text=_optional_text(row[8]),
                    archived=clean_html_text(row[15]).lower() == "si",
                    status_text=_optional_text(row[17]),
                    assigned_responsibles=_optional_text(row[18]),
                )
            )
        return parsed, len(parsed)
