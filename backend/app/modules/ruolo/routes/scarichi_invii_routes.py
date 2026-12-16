"""Contributi di scarico: allegati, destinatari e preparazione degli invii."""

import os
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from fastapi.responses import StreamingResponse

from app.api.deps import require_module, require_section
from app.modules.communications.policy import Missing
from app.modules.ruolo.routes.poste_dispatch_routes import _command
from app.modules.ruolo.routes.scarichi_routes import PRIVATE, Approver, Database, Editor
from app.modules.ruolo.scarichi import (
    attachments,
    delivery,
    downloads,
    extra_pecs,
    holder_commands,
    pec_message,
    pec_test,
    recipient_box_commands,
    recipients,
    schemas,
)

router = APIRouter(
    prefix="/scarichi",
    tags=["ruolo-scarichi"],
    dependencies=[
        Depends(require_module("ruolo")),
        Depends(require_section("ruolo.scarichi.view")),
    ],
)
# The proxy accepts 128 MB per request: the interface sends files one request at a time.
MAX_FILE = 120 * 1024 * 1024


def _read(file: UploadFile) -> tuple[str, bytes]:
    content = file.file.read(MAX_FILE + 1)
    if len(content) > MAX_FILE:
        raise HTTPException(413, f"{file.filename}: file oltre 120 MB")
    return file.filename or "allegato.pdf", content


@router.post("/years/{year}/attachments")
def upload_attachments(
    year: int, db: Database, user: Editor, files: Annotated[list[UploadFile], File()]
):
    contents = [_read(file) for file in files]
    return _command(db, lambda: attachments.upload(db, year, contents, user.id))


# The files are the same for every year: `year` is only the page that asks.
@router.get("/years/{year}/attachments")
def list_attachments(year: int, db: Database, include_superseded: bool = False):
    return attachments.listing(db, active_only=not include_superseded)


@router.get("/attachments/{attachment_id}/pdf")
def attachment_pdf(attachment_id: UUID, db: Database):
    row = _command(db, lambda: attachments.content(db, attachment_id))
    headers = {**PRIVATE, "Content-Disposition": f'inline; filename="{row.id}.pdf"'}
    return Response(row.content, media_type="application/pdf", headers=headers)


@router.put("/attachments/{attachment_id}")
def assign_attachment(
    attachment_id: UUID, body: schemas.AttachmentInput, db: Database, user: Editor
):
    return _command(
        db, lambda: attachments.assign(db, attachment_id, body.tax_code, body.kind, user.id)
    )


@router.delete("/attachments/{attachment_id}")
def withdraw_attachment(attachment_id: UUID, db: Database, user: Editor):
    return _command(db, lambda: attachments.withdraw(db, attachment_id, user.id))


@router.get("/years/{year}/recipients")
def year_recipients(year: int, db: Database):
    return _command(db, lambda: recipients.overview(db, year))


@router.post("/years/{year}/recipients/subjects")
def recipient_subjects(year: int, body: schemas.SubjectsInput, db: Database, user: Editor):
    return _command(
        db, lambda: recipients.subjects(db, year, body.tax_codes, body.confirm, user.id)
    )


@router.put("/years/{year}/recipients/{tax_code}/province")
def recipient_province(
    year: int, tax_code: str, body: schemas.ProvinceInput, db: Database, user: Editor
):
    return _command(
        db,
        lambda: recipients.set_province(db, year, tax_code, body.province, body.reason, user.id),
    )


@router.post("/years/{year}/recipients/{tax_code}/pec")
def recipient_pec(
    year: int, tax_code: str, body: schemas.PecDecisionInput, db: Database, user: Approver
):
    return _command(
        db, lambda: recipients.decide_pec(db, year, tax_code, body.use, body.reason, user.id)
    )


# Additional PECs belong to the taxpayer, for every year: no year in the path.
@router.get("/recipients/{tax_code}/extra-pecs")
def recipient_extra_pecs(tax_code: str, db: Database):
    return extra_pecs.listing(db, tax_code)


@router.post("/recipients/{tax_code}/extra-pecs", status_code=201)
def add_extra_pec(tax_code: str, body: schemas.ExtraPecInput, db: Database, user: Approver):
    return _command(db, lambda: extra_pecs.add(db, tax_code, body, user.id))


@router.delete("/extra-pecs/{extra_id}")
def revoke_extra_pec(extra_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: extra_pecs.revoke(db, extra_id, body.reason, user.id))


# The recipient box belongs to the taxpayer, for every year: no year in the path.
@router.get("/recipients/{tax_code}/box")
def recipient_box(tax_code: str, db: Database):
    return recipient_box_commands.listing(db, tax_code)


@router.put("/recipients/{tax_code}/box")
def save_recipient_box(
    tax_code: str, body: schemas.RecipientBoxInput, db: Database, user: Approver
):
    return _command(db, lambda: recipient_box_commands.save(db, tax_code, body, user.id))


@router.delete("/recipient-boxes/{box_id}")
def revoke_recipient_box(box_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: recipient_box_commands.revoke(db, box_id, body.reason, user.id))


# The holder of a taxpayer's notices is chosen in Utenze: the module is required.
@router.get("/recipients/{tax_code}/holder")
def recipient_holder(tax_code: str, db: Database):
    return _command(db, lambda: holder_commands.listing(db, tax_code))


@router.post(
    "/recipients/{tax_code}/holder",
    status_code=201,
    dependencies=[Depends(require_module("utenze"))],
)
def assign_holder(tax_code: str, body: schemas.HolderInput, db: Database, user: Approver):
    return _command(db, lambda: holder_commands.assign(db, tax_code, body, user.id))


@router.delete("/holders/{holder_id}")
def revoke_holder(holder_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: holder_commands.revoke(db, holder_id, body.reason, user.id))


def _delivery(db, action):
    """Communications report a missing notice with its own exception."""
    try:
        return _command(db, action)
    except Missing as exc:
        db.rollback()
        raise HTTPException(404, str(exc)) from exc


@router.get("/notices/{notice_id}/delivery")
def notice_delivery(notice_id: UUID, db: Database):
    return _delivery(db, lambda: delivery.status(db, notice_id))


@router.post("/notices/{notice_id}/pec", status_code=201)
def notice_pec(notice_id: UUID, body: schemas.PecInput, db: Database, user: Approver):
    return _delivery(db, lambda: delivery.create_draft(db, notice_id, body, user.id))


@router.get("/notices/{notice_id}/pec/preview")
def notice_pec_preview(
    notice_id: UUID, db: Database, user: Approver, account_id: UUID | None = None
):
    return _delivery(db, lambda: pec_test.preview(db, notice_id, account_id, user.id))


@router.get("/notices/{notice_id}/pec/preview/zip")
def notice_pec_preview_zip(
    notice_id: UUID, db: Database, user: Approver, account_id: UUID | None = None
):
    name, content = _delivery(db, lambda: pec_test.preview_zip(db, notice_id, account_id, user.id))
    headers = {**PRIVATE, "Content-Disposition": f'attachment; filename="{name}"'}
    return Response(content, media_type="application/zip", headers=headers)


@router.get("/notices/{notice_id}/pec/test-options")
def notice_pec_test_options(notice_id: UUID, db: Database, user: Approver):
    return pec_test.options(db, user.id)


@router.post("/notices/{notice_id}/pec/test", status_code=201)
def notice_pec_test(notice_id: UUID, body: schemas.PecTestInput, db: Database, user: Approver):
    return _delivery(db, lambda: pec_test.send(db, notice_id, body, user.id))


@router.get("/notices/{notice_id}/pec/tests")
def notice_pec_tests(notice_id: UUID, db: Database, user: Approver):
    return _delivery(db, lambda: pec_test.listing(db, notice_id))


@router.get("/notices/{notice_id}/pec/tests/{test_id}")
def notice_pec_test_detail(notice_id: UUID, test_id: UUID, db: Database, user: Approver):
    return _delivery(db, lambda: pec_test.detail(db, notice_id, test_id))


# Reading the documents of a notice: the same permission that opens its PDF.
@router.post("/notices/documents.zip")
def all_notice_documents(body: schemas.ArchiveInput, db: Database):
    name, output = _command(db, lambda: downloads.all_zip(db, body.ids))
    headers = {
        **PRIVATE,
        "Content-Disposition": f'attachment; filename="{name}"',
        "Content-Length": str(os.fstat(output.fileno()).st_size),
    }
    return StreamingResponse(
        downloads.chunks(output), media_type="application/zip", headers=headers
    )


@router.get("/notices/{notice_id}/documents.zip")
def notice_documents(notice_id: UUID, db: Database):
    name, content = _command(db, lambda: downloads.notice_zip(db, notice_id))
    headers = {**PRIVATE, "Content-Disposition": f'attachment; filename="{name}"'}
    return Response(content, media_type="application/zip", headers=headers)


@router.get("/dispatch")
def dispatch_overview(db: Database):
    return delivery.overview(db)


@router.get("/pec/message")
def read_pec_message(db: Database):
    return pec_message.describe(db)


@router.put("/pec/message")
def save_pec_message(body: schemas.PecMessage, db: Database, user: Approver):
    return _command(db, lambda: pec_message.save(db, body, user.id))


@router.get("/pec/options")
def pec_options(db: Database, user: Approver):
    return delivery.options(db, user.id)
