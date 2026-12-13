"""Contribuenti con avvisi ordinari scaduti e non pagati. Non scrive nulla.

I filtri scelgono gli avvisi, poi si raggruppa per contribuente: i totali sono
sempre la somma delle righe mostrate.
"""

from collections import defaultdict
from collections.abc import Iterable
from datetime import date
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.ruolo.morosi.acts import NO_ACT, Citation, citations, subject_acts
from app.modules.ruolo.morosi.notices import ZERO, OpenNotice, open_notices, residual_sum
from app.modules.ruolo.morosi.schemas import (
    Amount,
    Debtor,
    DebtorDetail,
    DebtorFilters,
    DebtorNotice,
    DebtorPage,
    Situation,
)
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPaymentNotice, AnagraficaPerson

Cited = dict[str, Citation]


def debtors(db: Session, filters: DebtorFilters, today: date) -> DebtorPage:
    cited = citations(db)
    notices = open_notices(db)
    readable = [item for item in notices if item.residual is not None]
    overdue = [item for item in readable if item.excluded(today) is None]
    selected = [item for item in overdue if _selected(item, filters, cited)]
    groups = _groups(selected, filters)
    shown = [item for group in groups for item in group]
    start = (filters.page - 1) * filters.page_size
    page = groups[start : start + filters.page_size]
    deceased = _deceased(db, [group[0].subject_id for group in page])
    return DebtorPage(
        items=[_debtor(group, cited, deceased) for group in page],
        total=len(groups),
        page=filters.page,
        page_size=filters.page_size,
        notices=len(shown),
        residual=residual_sum(shown),
        installment_residual=_installments(shown),
        situations=_situations(shown, cited),
        unassigned=sum(item.subject_id is None for item in overdue),
        unreadable=len(notices) - len(readable),
        synced_at=db.scalar(
            select(func.max(AnagraficaPaymentNotice.synced_at)).where(
                AnagraficaPaymentNotice.source_system == "incass"
            )
        ),
    )


def _selected(item: OpenNotice, filters: DebtorFilters, cited: Cited) -> bool:
    return (
        item.subject_id is not None
        and (filters.year_from is None or item.year >= filters.year_from)
        and (filters.year_to is None or item.year <= filters.year_to)
        and filters.situation in (None, _situation(item, cited))
    )


def _groups(notices: list[OpenNotice], filters: DebtorFilters) -> list[list[OpenNotice]]:
    by_subject = defaultdict(list)
    for item in notices:
        by_subject[item.subject_id].append(item)
    words = (filters.q or "").upper().split()
    groups = [
        sorted(group, key=lambda item: (item.year, item.number))
        for group in by_subject.values()
        if _matches(group, words) and residual_sum(group) >= (filters.min_amount or ZERO)
    ]
    keys = {
        "residuo": lambda group: (-residual_sum(group), _name(group)),
        "nome": lambda group: (_name(group), str(group[0].subject_id)),
        "anno": lambda group: (group[0].year, -residual_sum(group)),
    }
    return sorted(groups, key=keys[filters.order])


def _matches(group: list[OpenNotice], words: list[str]) -> bool:
    texts = {
        text.upper()
        for item in group
        for text in (item.display_name, item.tax_code, item.number)
        if text
    }
    return any(all(word in text for word in words) for text in texts or {""})


def _name(group: list[OpenNotice]) -> str:
    return (group[-1].display_name or "").upper()


def _situation(item: OpenNotice, cited: Cited) -> Situation:
    return cited.get(item.key, NO_ACT).situation


def _situations(notices: list[OpenNotice], cited: Cited) -> dict[Situation, Amount]:
    found: dict[Situation, Amount] = defaultdict(Amount)
    for item in notices:
        amount = found[_situation(item, cited)]
        amount.notices += 1
        amount.residual += item.residual
    return dict(found)


def _installments(notices: Iterable[OpenNotice]):
    return residual_sum(item for item in notices if item.installments)


def _deceased(db: Session, subject_ids: list[UUID]) -> set[UUID]:
    person = AnagraficaPerson
    query = select(person.subject_id).where(
        person.subject_id.in_(subject_ids),
        person.data_decesso.is_not(None) | person.capacitas_deceduto.is_(True),
    )
    return set(db.scalars(query))


def _debtor(group: list[OpenNotice], cited: Cited, deceased: set[UUID]) -> Debtor:
    latest = group[-1]
    return Debtor(
        subject_id=latest.subject_id,
        display_name=latest.display_name,
        tax_code=latest.tax_code,
        deceased=latest.subject_id in deceased,
        years=sorted({item.year for item in group}),
        notices=len(group),
        residual=residual_sum(group),
        installment_residual=_installments(group),
        situations=_situations(group, cited),
    )


def debtor_detail(db: Session, subject_id: UUID, today: date) -> DebtorDetail | None:
    """Tutti gli avvisi aperti del contribuente, anche quelli fuori dal totale moroso."""
    notices = [item for item in open_notices(db, subject_id) if item.residual is not None]
    if not notices:
        return None
    notices.sort(key=lambda item: (item.year is None, item.year or 0, item.number))
    cited = citations(db)
    overdue = [item for item in notices if item.excluded(today) is None]
    documents = {key for item in notices for key in cited.get(item.key, NO_ACT).documents}
    return DebtorDetail(
        subject_id=subject_id,
        display_name=notices[-1].display_name,
        tax_code=notices[-1].tax_code,
        deceased=bool(_deceased(db, [subject_id])),
        residual=residual_sum(overdue),
        installment_residual=_installments(overdue),
        notices=[_detail(item, cited, today) for item in notices],
        acts=subject_acts(db, documents, _tax_codes(db, subject_id)),
    )


def _detail(item: OpenNotice, cited: Cited, today: date) -> DebtorNotice:
    citation = cited.get(item.key, NO_ACT)
    return DebtorNotice(
        id=item.id,
        number=item.number,
        role_code=item.role_code,
        role_label=item.role_label,
        status=item.status,
        due_on=item.due_on,
        charged=item.charged,
        residual=item.residual,
        installments=item.installments,
        last_dispatch=item.last_dispatch,
        synced_at=item.synced_at,
        excluded=item.excluded(today),
        situation=citation.situation,
        document_ids=sorted(citation.documents),
    )


def _tax_codes(db: Session, subject_id: UUID) -> set[str]:
    person, company = AnagraficaPerson, AnagraficaCompany
    codes = [
        *db.scalars(select(person.codice_fiscale).where(person.subject_id == subject_id)),
        *db.scalars(select(company.codice_fiscale).where(company.subject_id == subject_id)),
        *db.scalars(select(company.partita_iva).where(company.subject_id == subject_id)),
    ]
    return {code.strip().upper() for code in codes if code and code.strip()}
