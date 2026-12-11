"""Conservative eligibility, evaluated from current accounting and reviewed history."""

from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from sqlalchemy import and_, case, func, literal, or_, select
from sqlalchemy.orm import Session

from app.modules.elaborazioni.step.models import StepDocumento, StepRuoloLink
from app.modules.ruolo.models import RuoloAvviso, RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
    NoticeRecovery,
)
from app.modules.ruolo.services.notice_import_atti import ATTI_SOURCE
from app.modules.ruolo.services.payer_assignments import payer_tax_code

GAIA_SOURCES = ("gaia_reminder", "gaia_batch_item")
# Years GAIA reviews notice by notice; elsewhere an avviso handed to STEP stays with STEP.
GAIA_REVIEWED_YEARS = (2022, 2023)


def _recovery_blocks(recovery, generated: bool) -> bool:
    # A newly generated draft has no STEP decision of its own yet; historical
    # positions must still be cleared. An explicit later assignment always blocks.
    if generated and recovery is not None and recovery.state == "da_verificare":
        return False
    return recovery is None or recovery.state not in {"non_affidato_verificato", "revocato"}


def _document_matches_avviso(document, recipients, avviso_id):
    payload = (document.original_json or {}).get("payload", {})
    if payload.get("cumulative_id") and document.source_system == "gaia_batch_item":
        return any(row.get("id") == str(avviso_id) for row in payload["avvisi"])
    return (document.tax_code or "").strip().upper() in recipients


@dataclass
class NoticeEligibility:
    db: Session
    allowed_attempts: frozenset = frozenset()
    mailed_document_id: UUID | None = None

    def evaluate(self, item: dict) -> dict:
        avviso = item["avviso"]
        reasons = _accounting_reasons(item)
        unregistered = self.db.scalar(
            select(RuoloTributiRegisteredMail.id)
            .where(
                RuoloTributiRegisteredMail.avviso_id == avviso.id,
                ~select(NoticeAttempt.id)
                .where(
                    NoticeAttempt.registered_mail_id == RuoloTributiRegisteredMail.id,
                )
                .exists(),
            )
            .limit(1)
        )
        if unregistered is not None:
            reasons.append("poste_da_importare")
        reasons.extend(self._history_reasons(avviso))
        if _ambiguous_history(self.db, avviso):
            reasons.append("storici_da_collegare")
        return {
            "avviso_id": str(avviso.id),
            "eligible": not reasons,
            "reasons": sorted(set(reasons)),
        }

    def _history_reasons(self, avviso) -> list[str]:
        rows = self.db.execute(
            select(NoticePosition, NoticeDocument, NoticeNotification, NoticeRecovery)
            .join(NoticeDocument, NoticeDocument.id == NoticePosition.document_id)
            .outerjoin(NoticeNotification, NoticeNotification.document_id == NoticeDocument.id)
            .outerjoin(NoticeRecovery, NoticeRecovery.position_id == NoticePosition.id)
            .where(
                NoticePosition.avviso_id == avviso.id, NoticeDocument.reconciled_into_id.is_(None)
            )
        ).all()
        reasons = []
        historical = False
        # A notice addressed to the assigned payer (heir, buyer) is not a mismatch.
        recipients = {
            (avviso.codice_fiscale_raw or "").strip().upper(),
            payer_tax_code(self.db, avviso.id),
        }
        for position, document, notification, recovery in rows:
            generated = document.source_system in GAIA_SOURCES
            historical |= not generated or document.id == self.mailed_document_id
            reasons.extend(self._document_reasons(document, notification))
            if position.tax_year != avviso.anno_tributario:
                reasons.append("annualita_discordante")
            if not _document_matches_avviso(document, recipients, avviso.id):
                reasons.append("destinatario_discordante")
            if _recovery_blocks(recovery, generated):
                reasons.append("step_non_liberato")
        if not historical:
            reasons.append("storico_non_verificato")
        return reasons

    def _document_reasons(self, document, notification) -> list[str]:
        reasons = self._notification_reasons(document, notification)
        unlinked = self.db.scalar(
            select(NoticePosition.id)
            .where(
                NoticePosition.document_id == document.id,
                NoticePosition.avviso_id.is_(None),
            )
            .limit(1)
        )
        if unlinked is not None:
            reasons.append("collegamenti_mancanti")
        return reasons

    def _notification_reasons(self, document, notification):
        attempts = set(
            self.db.scalars(
                select(NoticeAttempt.id).where(NoticeAttempt.document_id == document.id)
            )
        )
        state = notification.state if notification else "da_verificare"
        if self._documented_delivery(attempts, notification):
            return []
        reasons = []
        if state not in {"nessuna_evidenza", "tentativo_senza_notifica"}:
            reasons.append(f"notifica_{state}")
        if attempts and (state != "tentativo_senza_notifica" or notification.evidence_id is None):
            reasons.append("invii_non_chiariti")
        return reasons

    def _documented_delivery(self, attempts, notification):
        if not attempts or not attempts <= self.allowed_attempts or notification is None:
            return False
        if notification.state == "da_verificare":
            return False
        if notification.evidence_id is None:
            return True
        evidence = self.db.get(NoticeEvidence, notification.evidence_id)
        return evidence.attempt_id in self.allowed_attempts


def _unlinked_position(tax_year: int):
    return (
        select(NoticePosition.id)
        .where(
            NoticePosition.document_id == NoticeDocument.id,
            NoticePosition.avviso_id.is_(None),
            # The 2023 acts list one reference per year (2018-2020): they cannot
            # hide the history of a notice of another year.
            or_(NoticeDocument.source_system != ATTI_SOURCE, NoticePosition.tax_year == tax_year),
        )
        .exists()
    )


def _ambiguous_history(db, avviso) -> bool:
    linked = (
        select(NoticePosition.id).where(NoticePosition.document_id == NoticeDocument.id).exists()
    )
    # A shared tax code can veto an unsafe decision, never establish a link.
    return (
        db.scalar(
            select(NoticeDocument.id)
            .where(
                NoticeDocument.reconciled_into_id.is_(None),
                func.upper(func.trim(NoticeDocument.tax_code))
                == (avviso.codice_fiscale_raw or "").strip().upper(),
                (~linked | _unlinked_position(avviso.anno_tributario)),
            )
            .limit(1)
        )
        is not None
    )


def _accounting_reasons(item: dict) -> list[str]:
    avviso = item["avviso"]
    reasons = []
    saldo = item.get("saldo_amount")
    if saldo is None or not Decimal(str(saldo)).is_finite():
        reasons.append("saldo_non_verificato")
    elif Decimal(str(saldo)) <= 0 or item["payment_status"] not in {"unpaid", "partial"}:
        reasons.append("saldo_non_esigibile")
    if not (avviso.codice_fiscale_raw or "").strip():
        reasons.append("destinatario_non_verificato")
    if item.get("calculation_policy") != "internal_gaia":
        reasons.append("gestione_esterna")
    if item.get("workflow_status") in {"contestato", "sospeso", "annullato"}:
        reasons.append("posizione_bloccata")
    if item.get("mailing_delivery"):
        reasons.append("invio_incass_da_riconciliare")
    return reasons


def eligibility(db, item: dict) -> dict:
    return NoticeEligibility(db).evaluate(item)


def step_assigned_avvisi():
    """Select linked positions whose STEP recovery is not revoked (see desired_recovery)."""
    link = StepRuoloLink
    charged = func.coalesce(link.imp_carico, 0)
    paid = func.coalesce(link.imp_carico_pagato, 0)
    discharged = func.coalesce(link.imp_discaricato, 0)
    covered = and_(charged > 0, paid + discharged >= charged)
    return (
        select(link.ruolo_avviso_id)
        .join(StepDocumento, StepDocumento.id == link.documento_id)
        .where(link.status == "linked")
        .group_by(link.ruolo_avviso_id)
        .having(
            or_(
                func.min(case((covered, 1), else_=0)) == 0, func.sum(discharged) < func.sum(charged)
            )
        )
    )


def _step_assigned_avviso_ids(db) -> set:
    cache_key = "ruolo_step_assigned_avviso_ids"
    if cache_key not in db.info:
        db.info[cache_key] = set(db.scalars(step_assigned_avvisi()))
    return db.info[cache_key]


def generation_allowed(db, item: dict, otherwise_allowed: bool) -> bool:
    if not otherwise_allowed:
        return False
    if item["avviso"].anno_tributario not in GAIA_REVIEWED_YEARS:
        return item["avviso"].id not in _step_assigned_avviso_ids(db)
    return set(eligibility(db, item)["reasons"]) <= {"storico_non_verificato"}


def manager_scope_clause(db, manager, year_clauses: list):
    """Avvisi listed under ``manager``: a GAIA manager leaves out those STEP keeps."""
    scope = and_(*year_clauses) if year_clauses else literal(True)
    if manager.calculation_policy != "internal_gaia":
        return scope
    step_assigned = _step_assigned_avviso_ids(db)
    if not step_assigned:
        return scope
    return and_(
        scope,
        or_(
            RuoloAvviso.anno_tributario.in_(GAIA_REVIEWED_YEARS),
            RuoloAvviso.id.not_in(step_assigned),
        ),
    )
