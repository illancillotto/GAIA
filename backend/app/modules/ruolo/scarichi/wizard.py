"""«Prepara gli avvisi»: the guided steps change only the texts of the Comunicazioni page.

The skeleton of the notice stays the one of ``document``. The texts are saved on every
year of the campaign, so a notice prints them whichever of those years is its latest,
and the drafts are redrawn at once. The preview draws an unsaved text for a real payer
of the chosen kind and stores nothing.
"""

from decimal import Decimal
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import batch, document, notices, schemas
from app.modules.ruolo.scarichi.common import Conflict, change, lock_year
from app.modules.ruolo.scarichi.models import ScarichiPayer, ScarichiRun

REASON = "Testi della pagina Comunicazioni dalla procedura guidata «Prepara gli avvisi»"


def save_texts(db: Session, body: schemas.WizardTexts, actor_id: int) -> dict:
    years = sorted(body.years)
    values = body.model_dump(exclude={"years"})
    for year in years:
        change(db, lock_year(db, year), values, actor_id, "year", REASON)
    return {"years": years, **notices.refresh_drafts(db, actor_id)}


class _Proposed(document.RecipientYear):
    """A year read with the texts being written, not with the saved ones."""

    def __init__(self, year, notice_text: str, payment_text: str):
        super().__init__(year, None)
        self.notice_text, self.payment_text = notice_text, payment_text


def _sample(db: Session, years: list[int], kind: str) -> tuple[str, dict]:
    """The payer of that kind charged in most of the years, then by name."""
    kinds = dict(
        db.execute(
            select(ScarichiPayer.tax_code, ScarichiPayer.category).where(
                ScarichiPayer.year.in_(years)
            )
        ).all()
    )
    charged = [
        (code, rows) for code, rows in batch._charged(db, years).items() if kinds.get(code) == kind
    ]
    if not charged:
        raise Conflict(f"Nessun contribuente {document.RECIPIENTS[kind]} negli anni scelti")
    return min(charged, key=lambda item: (-len(item[1]), item[1][max(item[1])].name))


def preview(db: Session, body: schemas.WizardPreview) -> bytes:
    tax_code, rows = _sample(db, sorted(body.years), body.category)
    pages = [
        (
            _Proposed(lock_year(db, year, editable=False), body.notice_text, body.payment_text),
            db.get(ScarichiRun, row.run_id),
            row,
        )
        for year, row in sorted(rows.items())
    ]
    notice = SimpleNamespace(
        id="anteprima",
        name=rows[max(rows)].name,
        tax_code=tax_code,
        total=sum((row.amount for row in rows.values()), Decimal(0)),
        status="draft",
        notice_number=None,
        template_version=document.version("cumulative"),
    )
    return document.render(notice, pages)
