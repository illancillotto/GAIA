"""Router principale del modulo Ruolo."""

from fastapi import APIRouter

from app.modules.ruolo.routes.campaign_2021_routes import router as campaign_2021_router
from app.modules.ruolo.routes.crea_avviso_district_routes import (
    router as crea_avviso_district_router,
)
from app.modules.ruolo.routes.crea_avviso_routes import router as crea_avviso_router
from app.modules.ruolo.routes.import_routes import router as import_router
from app.modules.ruolo.routes.morosi_routes import router as morosi_router
from app.modules.ruolo.routes.notice_confirmation_routes import router as notice_confirmation_router
from app.modules.ruolo.routes.notice_cumulative_routes import router as notice_cumulative_router
from app.modules.ruolo.routes.notice_document_routes import router as notice_document_router
from app.modules.ruolo.routes.notice_import_routes import files_router as notice_files_router
from app.modules.ruolo.routes.notice_import_routes import router as notice_import_router
from app.modules.ruolo.routes.notice_recipient_copy_routes import (
    router as notice_recipient_copy_router,
)
from app.modules.ruolo.routes.notice_regeneration_routes import router as notice_regeneration_router
from app.modules.ruolo.routes.notice_register_routes import router as notice_register_router
from app.modules.ruolo.routes.parcel_control_routes import router as parcel_control_router
from app.modules.ruolo.routes.parcel_history_routes import router as parcel_history_router
from app.modules.ruolo.routes.payer_assignment_routes import router as payer_assignment_router
from app.modules.ruolo.routes.poste_dispatch_routes import router as poste_dispatch_router
from app.modules.ruolo.routes.pratiche_routes import router as pratiche_router
from app.modules.ruolo.routes.query_routes import catasto_router as catasto_router
from app.modules.ruolo.routes.query_routes import router as query_router
from app.modules.ruolo.routes.registered_mail_atti_routes import (
    router as registered_mail_atti_router,
)
from app.modules.ruolo.routes.registered_mail_document_routes import (
    router as registered_mail_document_router,
)
from app.modules.ruolo.routes.registered_mail_routes import router as registered_mail_router
from app.modules.ruolo.routes.reminder_batch_overview_routes import (
    router as reminder_batch_overview_router,
)
from app.modules.ruolo.routes.reminder_document_routes import router as reminder_document_router
from app.modules.ruolo.routes.scarichi_invii_routes import router as scarichi_invii_router
from app.modules.ruolo.routes.scarichi_poste_routes import router as scarichi_poste_router
from app.modules.ruolo.routes.scarichi_routes import router as scarichi_router
from app.modules.ruolo.routes.solleciti_workspace_routes import router as solleciti_workspace_router
from app.modules.ruolo.routes.tributi_routes import router as tributi_router

router = APIRouter()
router.include_router(campaign_2021_router)
router.include_router(import_router)
router.include_router(query_router)
router.include_router(parcel_control_router)
router.include_router(parcel_history_router)
router.include_router(tributi_router)
router.include_router(reminder_document_router)
router.include_router(reminder_batch_overview_router)
router.include_router(payer_assignment_router)
router.include_router(notice_confirmation_router)
router.include_router(notice_document_router)
router.include_router(notice_regeneration_router)
router.include_router(notice_recipient_copy_router)
router.include_router(notice_cumulative_router)
router.include_router(poste_dispatch_router)
router.include_router(notice_import_router)
router.include_router(notice_files_router)
router.include_router(notice_register_router)
router.include_router(morosi_router)
router.include_router(registered_mail_router)
router.include_router(registered_mail_atti_router)
router.include_router(registered_mail_document_router)
router.include_router(solleciti_workspace_router)
router.include_router(scarichi_router)
router.include_router(scarichi_invii_router)
router.include_router(scarichi_poste_router)
router.include_router(crea_avviso_router)
router.include_router(crea_avviso_district_router)
router.include_router(pratiche_router)
