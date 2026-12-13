"""Fixed production aggregates; individual records never leave the database."""

from sqlalchemy import case, distinct, func, select

from app.models.catasto_phase1 import CatDistretto, CatParticella
from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.notice_register_models import (
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
)
from app.modules.utenze.models import AnagraficaSubject, AnagraficaSubjectStatus


def utenze_summary(db):
    query = select(
        func.count(AnagraficaSubject.id).label("soggetti_totali"),
        func.count()
        .filter(AnagraficaSubject.status == AnagraficaSubjectStatus.ACTIVE)
        .label("soggetti_attivi"),
        func.count()
        .filter(AnagraficaSubject.status == AnagraficaSubjectStatus.INACTIVE)
        .label("soggetti_inattivi"),
        func.count()
        .filter(AnagraficaSubject.status == AnagraficaSubjectStatus.DUPLICATE)
        .label("soggetti_duplicati"),
    )
    return dict(db.execute(query).mappings().one())


def catasto_summary(db):
    districts = select(func.count(CatDistretto.id)).where(CatDistretto.attivo.is_(True))
    query = select(
        func.count(CatParticella.id).label("particelle_correnti"),
        func.count(CatParticella.superficie_mq).label("particelle_con_superficie"),
        func.sum(CatParticella.superficie_mq).label("superficie_registrata_mq"),
        districts.scalar_subquery().label("distretti_attivi"),
    ).where(CatParticella.is_current.is_(True), CatParticella.suppressed.is_(False))
    return dict(db.execute(query).mappings().one())


def ruolo_summary(db, tax_year):
    notifications = (
        select(
            NoticePosition.avviso_id,
            func.max(case((NoticeNotification.state == "perfezionata", 1), else_=0)).label(
                "perfezionata"
            ),
        )
        .join(NoticeDocument, NoticeDocument.id == NoticePosition.document_id)
        .outerjoin(NoticeNotification, NoticeNotification.document_id == NoticeDocument.id)
        .where(
            NoticePosition.tax_year == tax_year,
            NoticeDocument.reconciled_into_id.is_(None),
        )
        .group_by(NoticePosition.avviso_id)
        .subquery()
    )
    missing_proof = func.coalesce(notifications.c.perfezionata, 0) == 0
    query = (
        select(
            func.count(RuoloAvviso.id).label("avvisi_importati"),
            func.count(RuoloAvviso.importo_totale_euro).label("avvisi_con_importo"),
            func.sum(RuoloAvviso.importo_totale_euro).label("importo_importato_eur"),
            func.count(notifications.c.avviso_id).label("avvisi_collegati_al_registro"),
            func.count()
            .filter(~missing_proof)
            .label("avvisi_con_notifica_perfezionata_nel_registro"),
            func.count()
            .filter(missing_proof)
            .label("avvisi_senza_notifica_perfezionata_nel_registro"),
            func.count(distinct(RuoloAvviso.subject_id))
            .filter(missing_proof)
            .label("soggetti_collegati_con_avvisi_senza_notifica_perfezionata_nel_registro"),
            func.count()
            .filter(missing_proof, RuoloAvviso.subject_id.is_(None))
            .label("avvisi_senza_notifica_perfezionata_e_senza_soggetto_collegato"),
        )
        .outerjoin(notifications, notifications.c.avviso_id == RuoloAvviso.id)
        .where(RuoloAvviso.anno_tributario == tax_year)
    )
    return {"anno_tributario": tax_year, **db.execute(query).mappings().one()}
