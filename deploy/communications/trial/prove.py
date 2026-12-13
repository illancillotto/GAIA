import json
from datetime import date
from hashlib import sha256
from pathlib import Path
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select, text
from trial_settings import BATCH, CHANNEL, DATABASE, LABEL, TAX_PREFIX
from trial_settings import PREFIX as NUMBER_PREFIX

import app.db.base
from app.api.deps import require_section
from app.core.database import get_db
from app.modules.communications import ruolo_source, store
from app.modules.communications.models import CommunicationTemplate
from app.modules.communications.rich_template import PREFIX, decode
from app.modules.communications.schemas import address
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloTributiNoticeNumber,
    RuoloTributiReminderBatch,
    RuoloTributiReminderBatchItem,
)
from app.modules.ruolo.notice_register_models import (
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
    NoticeRecovery,
)
from app.modules.ruolo.services import campaign_2021_pdf as pdf
from app.modules.utenze.contact_models import AnagraficaElectronicContact
from app.modules.utenze.models import AnagraficaSubject
from app.services.elaborazioni_credentials import get_credential_fernet

app = FastAPI()
TITLE = f"UTENZA FITTIZIA • PROVA {LABEL}"


class Trial(BaseModel):
    recipient: str
    request_id: UUID


def guard(db):
    url = db.get_bind().url
    if (url.host, url.database) != ("db", DATABASE):
        raise RuntimeError("Ambiente di collaudo richiesto")


def office(db):
    source = json.loads(Path("/setup/template-v5.json").read_text())
    template = db.scalar(
        select(CommunicationTemplate).where(CommunicationTemplate.code == f"collaudo_{CHANNEL}_v5")
    )
    if template:
        return template
    if (source["code"], source["version"]) != (f"sollecito_2021_ufficio_{CHANNEL}", 5):
        raise RuntimeError("Modello ufficio v5 del canale richiesto")
    blocks = decode(source["body"])
    blocks.insert(
        0,
        {
            "kind": "paragraph",
            "text": "COLLAUDO GAIA • Dati fittizi. Nessun pagamento richiesto. I riferimenti e gli accessi riportati servono esclusivamente alla prova.",
        },
    )
    template = CommunicationTemplate(
        code=f"collaudo_{CHANNEL}_v5",
        name=f"Collaudo • modello ufficio {LABEL}",
        module="ruolo",
        channel=CHANNEL,
        version=5,
        status="approved",
        subject="[COLLAUDO GAIA] " + source["subject"],
        body=PREFIX + json.dumps(blocks, ensure_ascii=False),
        approved_by=1,
    )
    db.add(template)
    db.flush()
    return template


def material(ref, code):
    return {
        "notice_number": ref,
        "notice_emission_year": 2026,
        "codice_fiscale": code,
        "display_name": TITLE,
        "years": [2021],
        "due_amount": "1.00",
        "saldo_amount": "1.00",
        "paid_amount": "0.00",
        "notice_total_amount": "1.00",
        "notification_amount": "0.00",
        "generated_at": date.today().isoformat(),
        "due_date": "2026-12-31",
        "template_path": pdf.GAIA_PROPOSAL_TEMPLATE_KEY,
        "bollettino_version": "v2",
        "bollettino_causale": ref,
        "taxpayer_portal_access": [
            {
                "account_code": "00000000000000000000",
                "pin_encrypted": get_credential_fernet().encrypt(b"00000000").decode(),
            }
        ],
        "campaign_2021_snapshot": {
            "load": "1.00",
            "residual": "1.00",
            "difference": "0.00",
            "total": "1.00",
        },
        "avvisi": [
            {
                "anno_tributario": 2021,
                "codice_cnc": ref,
                "nominativo_raw": TITLE,
                "residenza_raw": "VIA DEL COLLAUDO 0 09170 ORISTANO (OR)",
                "importo_totale_euro": "1.00",
                "importo_totale_0648": "1.00",
                "importo_totale_0668": "0.00",
                "importo_totale_0985": "0.00",
                "surcharge_amount": "0.00",
                "interest_amount": "0.00",
                "paid_amount": "0.00",
                "saldo_amount": "1.00",
            }
        ],
    }


def _create_trial_position(db, number, code, recipient):
    job = RuoloImportJob(anno_tributario=2021)
    subject = AnagraficaSubject(
        subject_type="person", source_name_raw=TITLE, source_system="collaudo"
    )
    db.add_all([job, subject, number])
    db.flush()
    db.add(
        AnagraficaElectronicContact(
            subject_id=subject.id,
            address=recipient,
            channel=CHANNEL,
            state="active",
            source="collaudo",
            evidence_reference=number.notice_number,
        )
    )
    avviso = RuoloAvviso(
        import_job_id=job.id,
        anno_tributario=2021,
        codice_cnc=number.notice_number,
        subject_id=subject.id,
        codice_fiscale_raw=code,
        nominativo_raw=TITLE,
        importo_totale_euro=1,
        importo_totale_0648=1,
    )
    db.add(avviso)
    db.flush()
    return avviso


def _register_trial_documents(db, item, avviso, ref):
    for system, identity in [("manual", ref), ("gaia_batch_item", str(item.id))]:
        doc = NoticeDocument(
            source_system=system,
            source_key=identity,
            document_number=ref,
            tax_code=item.codice_fiscale,
            original_json={"collaudo": True},
        )
        db.add(doc)
        db.flush()
        pos = NoticePosition(
            document_id=doc.id,
            source_namespace="gaia",
            source_reference=str(avviso.id),
            tax_year=2021,
            avviso_id=avviso.id,
        )
        db.add(pos)
        db.flush()
        db.add_all(
            [
                NoticeRecovery(
                    position_id=pos.id,
                    state="non_affidato_verificato",
                    verified_on=date.today(),
                    evidence_reference="Utenza sintetica di collaudo",
                ),
                NoticeNotification(document_id=doc.id, state="nessuna_evidenza"),
            ]
        )
    db.flush()


@app.post("/nuova")
def make_trial(
    req: Trial, db=Depends(get_db), actor=Depends(require_section("ruolo.tributi.manage_status"))
):
    guard(db)
    try:
        recipient = address(req.recipient)
    except ValueError:
        raise HTTPException(422, f"Inserisci un indirizzo {LABEL} valido") from None
    db.execute(text("select pg_advisory_xact_lock(91082021)"))
    key = sha256((f"prova-{CHANNEL}:" + str(req.request_id)).encode()).hexdigest()
    nr = db.scalar(
        select(RuoloTributiNoticeNumber).where(RuoloTributiNoticeNumber.identity_key == key)
    )
    if nr:
        return {"numero": nr.notice_number}
    office(db)
    batch = db.scalar(
        select(RuoloTributiReminderBatch).where(RuoloTributiReminderBatch.title == BATCH)
    )
    if not batch:
        batch = RuoloTributiReminderBatch(title=BATCH, status="generated")
        db.add(batch)
        db.flush()
    n = 1 + (
        db.scalar(
            select(func.max(RuoloTributiNoticeNumber.progressive)).where(
                RuoloTributiNoticeNumber.emission_year == 2026
            )
        )
        or 0
    )
    ref = f"{NUMBER_PREFIX}{n:08d}"
    code = f"{TAX_PREFIX}{n:08d}"
    source = material(ref, code)
    payload = pdf.render_preview(source)
    path = Path("/facsimili") / (ref + ".pdf")
    nr = RuoloTributiNoticeNumber(
        emission_year=2026, progressive=n, notice_number=ref, identity_key=key, status="generated"
    )
    avviso = _create_trial_position(db, nr, code, recipient)
    item = RuoloTributiReminderBatchItem(
        batch_id=batch.id,
        subject_id=avviso.subject_id,
        notice_number_id=nr.id,
        codice_fiscale=code,
        display_name=TITLE,
        years_json=[2021],
        avviso_ids_json=[str(avviso.id)],
        due_amount=1,
        paid_amount=0,
        saldo_amount=1,
        status="generated",
        generated_document_path=str(path),
        payload_json=source,
    )
    db.add(item)
    db.flush()
    _register_trial_documents(db, item, avviso, ref)
    try:
        path.write_bytes(payload)
        ruolo_source.inspect(db, item.id)
        store.event(db, item.id, "trial_notice_created", actor_id=actor.id, notice_number=ref)
        db.commit()
    except Exception:
        try:
            path.unlink(missing_ok=True)
        finally:
            db.rollback()
        raise
    return {"numero": ref}
