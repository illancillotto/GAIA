"""Contributi di scarico: annualita, importazioni, riparti e avvisi."""

from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.routes.poste_dispatch_routes import _command
from app.modules.ruolo.scarichi import (
    batch,
    exports,
    imports,
    notices,
    requested,
    runs,
    schemas,
    wizard,
    years,
)

router = APIRouter(
    prefix="/scarichi",
    tags=["ruolo-scarichi"],
    dependencies=[
        Depends(require_module("ruolo")),
        Depends(require_section("ruolo.scarichi.view")),
    ],
)
Database = Annotated[Session, Depends(get_db)]
Editor = Annotated[ApplicationUser, Depends(require_section("ruolo.scarichi.manage"))]
Approver = Annotated[ApplicationUser, Depends(require_section("ruolo.scarichi.approve"))]
Page = Annotated[int, Query(ge=1)]
PageSize = Annotated[int, Query(ge=1, le=200)]
Upload = Annotated[UploadFile, File()]
MAX_UPLOAD = 20 * 1024 * 1024
PRIVATE = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}


def _download(content: bytes | str, media_type: str, name: str) -> Response:
    headers = {**PRIVATE, "Content-Disposition": f'attachment; filename="{name}"'}
    return Response(content, media_type=media_type, headers=headers)


def _read(file: UploadFile) -> bytes:
    content = file.file.read(MAX_UPLOAD + 1)
    if len(content) > MAX_UPLOAD:
        raise HTTPException(413, "File oltre 20 MB")
    return content


@router.get("/years")
def list_years(db: Database):
    return years.listing(db)


@router.post("/years")
def create_year(body: schemas.YearInput, db: Database, user: Editor):
    return _command(db, lambda: years.create(db, body.year, user.id))


@router.get("/years/{year}")
def year_detail(year: int, db: Database):
    return _command(db, lambda: years.detail(db, year))


@router.patch("/years/{year}")
def update_year(year: int, body: schemas.YearUpdate, db: Database, user: Approver):
    return _command(db, lambda: years.update_year(db, year, body, user.id))


@router.put("/years/{year}/clearance")
def clear_notices(year: int, body: schemas.ClearanceInput, db: Database, user: Approver):
    return _command(db, lambda: years.clear_notices(db, year, body, user.id))


@router.put("/years/{year}/classification")
def classify_payers(year: int, body: schemas.ClassificationInput, db: Database, user: Approver):
    return _command(db, lambda: years.classify(db, year, body, user.id))


@router.post("/years/{year}/copy")
def copy_year(year: int, body: schemas.CopyInput, db: Database, user: Editor):
    return _command(db, lambda: years.copy(db, year, body, user.id))


@router.post("/years/{year}/verify")
def verify_year(year: int, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: years.verify(db, year, body.reason, user.id))


@router.put("/years/{year}/indexes")
def save_index(year: int, body: schemas.IndexInput, db: Database, user: Editor):
    return _command(db, lambda: years.save_index(db, year, body, user.id))


@router.put("/years/{year}/payers/{tax_code}")
def save_payer(
    year: int, tax_code: schemas.TaxCode, body: schemas.PayerInput, db: Database, user: Editor
):
    return _command(db, lambda: years.save_payer(db, year, tax_code, body, user.id))


@router.get("/years/{year}/areas")
def list_areas(
    year: int,
    db: Database,
    q: Annotated[str, Query(max_length=100)] = "",
    page: Page = 1,
    page_size: PageSize = 50,
):
    return years.areas(db, year, q.strip(), page, page_size)


@router.post("/years/{year}/areas")
def create_area(year: int, body: schemas.AreaInput, db: Database, user: Editor):
    return _command(db, lambda: years.save_area(db, year, None, body, user.id))


@router.put("/years/{year}/areas/{area_id}")
def update_area(year: int, area_id: UUID, body: schemas.AreaInput, db: Database, user: Editor):
    return _command(db, lambda: years.save_area(db, year, area_id, body, user.id))


@router.get("/years/{year}/audit")
def year_audit(year: int, db: Database, page: Page = 1, page_size: PageSize = 50):
    return years.history(db, year, page, page_size)


@router.post("/years/{year}/imports")
def stage_import(year: int, db: Database, user: Editor, file: Upload):
    content = _read(file)
    name = file.filename or "riparto.xlsx"
    return _command(db, lambda: imports.stage(db, year, name, content, user.id))


@router.get("/imports/{import_id}")
def get_import(import_id: UUID, db: Database):
    return _command(db, lambda: imports.get(db, import_id))


@router.get("/imports/{import_id}/anomalies.csv")
def import_anomalies(import_id: UUID, db: Database):
    rows = _command(db, lambda: imports.get(db, import_id))["anomalies"]
    content = exports.to_csv(["severity", "code", "row", "message"], rows)
    return _download(content, "text/csv; charset=utf-8", "anomalie_scarichi.csv")


@router.post("/imports/{import_id}/confirm")
def confirm_import(import_id: UUID, db: Database, user: Editor):
    return _command(db, lambda: imports.confirm(db, import_id, user.id))


@router.post("/imports/{import_id}/rollback")
def rollback_import(import_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: imports.rollback(db, import_id, body.reason, user.id))


@router.post("/years/{year}/simulate")
def simulate(year: int, body: schemas.SimulationInput, db: Database, user: Editor):
    return _command(db, lambda: runs.simulate(db, year, body.amount))


@router.post("/runs")
def calculate(body: schemas.BatchInput, db: Database, user: Editor):
    """Each year is its own transaction: one failure does not stop the others."""
    actor_id, items = user.id, []
    for year in dict.fromkeys(body.years):
        try:
            run = _command(db, lambda year=year: runs.calculate(db, year, body.note, actor_id))
            items.append({"year": year, "run": run, "error": None})
        except HTTPException as exc:
            items.append({"year": year, "run": None, "error": exc.detail})
    return {"items": items}


@router.get("/runs/{run_id}")
def get_run(run_id: UUID, db: Database):
    return _command(db, lambda: runs.get(db, run_id))


@router.get("/runs/{run_id}/export.csv")
def export_run(run_id: UUID, db: Database):
    run = _command(db, lambda: runs.get(db, run_id))
    content = exports.to_csv(["tax_code", "name", "surface", "weighted", "amount"], run["payers"])
    name = f"riparto_scarichi_{run['year']}_v{run['version']}.csv"
    return _download(content, "text/csv; charset=utf-8", name)


@router.get("/runs/{run_id}/compare/{other_id}")
def compare_runs(
    run_id: UUID,
    other_id: UUID,
    db: Database,
    threshold: Annotated[Decimal, Query(ge=0, le=10000)] = Decimal(20),
):
    return _command(db, lambda: runs.compare(db, run_id, other_id, threshold))


@router.get("/runs/{run_id}/payers/{tax_code}")
def run_lines(run_id: UUID, tax_code: schemas.TaxCode, db: Database):
    return _command(db, lambda: runs.lines(db, run_id, tax_code))


@router.post("/runs/{run_id}/approve")
def approve_run(run_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: runs.approve(db, run_id, body.reason, user.id))


@router.get("/matrix")
def matrix(db: Database):
    return runs.matrix(db)


@router.get("/requested/template.xlsx")
def requested_template(user: Editor):
    media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return _download(requested.template(), media_type, "importi_scarichi_richiesti.xlsx")


@router.post("/requested/preview")
def preview_requested(db: Database, user: Editor, file: Upload):
    content = _read(file)
    return _command(db, lambda: requested.preview(db, content))


@router.post("/requested/confirm")
def confirm_requested(db: Database, user: Editor, file: Upload, sha256: Annotated[str, Form()]):
    content, name = _read(file), file.filename or "importi"
    return _command(db, lambda: requested.confirm(db, name, content, sha256, user.id))


@router.get("/subjects/{subject_id}")
def subject_position(subject_id: UUID, db: Database):
    return runs.position(db, subject_id)


@router.get("/notices")
def list_notices(db: Database, year: int | None = None):
    return notices.listing(db, year)


@router.post("/notices")
def create_notices(body: schemas.NoticeInput, db: Database, user: Editor):
    return _command(db, lambda: notices.create(db, body, user.id))


@router.post("/notices/plan")
def plan_notices(body: schemas.NoticePlanInput, db: Database, user: Editor):
    """Preview of the drafts for the selected years; it creates nothing."""
    return _command(db, lambda: batch.plan(db, body))


@router.post("/notices/refresh-drafts")
def refresh_notice_drafts(db: Database, user: Editor):
    return _command(db, lambda: notices.refresh_drafts(db, user.id))


@router.post("/wizard/texts")
def save_wizard_texts(body: schemas.WizardTexts, db: Database, user: Approver):
    """The texts of the Comunicazioni page on every chosen year; the drafts are redrawn."""
    return _command(db, lambda: wizard.save_texts(db, body, user.id))


@router.post("/wizard/preview")
def preview_wizard_texts(body: schemas.WizardPreview, db: Database, user: Editor):
    """The notice of a real payer drawn with texts not yet saved; nothing is stored."""
    content = _command(db, lambda: wizard.preview(db, body))
    return _download(content, "application/pdf", "anteprima_avviso_scarichi.pdf")


@router.post("/notices/archive")
def archive_notices(body: schemas.ArchiveInput, db: Database):
    content = _command(db, lambda: notices.archive(db, body.ids))
    return _download(content, "application/zip", "avvisi_scarichi.zip")


@router.get("/notices/{notice_id}/pdf")
def notice_pdf(notice_id: UUID, db: Database):
    notice = _command(db, lambda: notices.pdf(db, notice_id))
    return _download(notice.pdf, "application/pdf", notices.filename(db, notice))


@router.post("/notices/{notice_id}/finalize")
def finalize_notice(notice_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: notices.finalize(db, notice_id, body.reason, user.id))


@router.post("/notices/{notice_id}/cancel")
def cancel_notice(notice_id: UUID, body: schemas.ReasonInput, db: Database, user: Approver):
    return _command(db, lambda: notices.cancel(db, notice_id, body.reason, user.id))


@router.put("/notices/{notice_id}/protocol")
def set_protocol(notice_id: UUID, body: schemas.ProtocolInput, db: Database, user: Approver):
    return _command(db, lambda: notices.set_protocol(db, notice_id, body.reference, user.id))
