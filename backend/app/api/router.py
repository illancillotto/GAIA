from fastapi import APIRouter, Depends

from app.modules.accessi.router import router as accessi_router
from app.modules.accessi.user_management_policy import require_not_ced
from app.modules.catasto.router import router as catasto_router
from app.modules.communications.admin import router as communications_admin_router
from app.modules.communications.router import router as communications_router
from app.modules.core.router import router as core_router
from app.modules.dotazioni.router import router as dotazioni_router
from app.modules.elaborazioni.router import router as elaborazioni_router
from app.modules.gis.router import router as gis_router
from app.modules.inventory.router import router as inventory_router
from app.modules.me.router import router as me_router
from app.modules.me.straordinari_period_router import router as me_straordinari_period_router
from app.modules.network.router import router as network_router
from app.modules.operazioni.router import router as operazioni_router
from app.modules.operazioni.routes.mobile_sync import router as mobile_sync_router
from app.modules.operazioni.routes.operator_invitations import (
    public_router as operator_invitations_public_router,
)
from app.modules.organigramma.router import router as organigramma_router
from app.modules.posta.router import router as posta_router
from app.modules.presenze.gate_router import router as gate_presenze_router
from app.modules.presenze.router import router as presenze_router
from app.modules.presenze.team_organization_router import (
    router as presenze_team_organization_router,
)
from app.modules.riordino.bootstrap import router as riordino_router
from app.modules.ruolo.router import router as ruolo_router
from app.modules.ruolo.routes.query_routes import (
    catasto_router as catasto_parcels_router,
)
from app.modules.search.router import router as search_router
from app.modules.utenze.anpr.routes import router as utenze_anpr_router
from app.modules.utenze.router import router as utenze_router
from app.modules.wiki.router import router as wiki_router

api_router = APIRouter()
api_router.include_router(communications_router)
api_router.include_router(communications_admin_router)
api_router.include_router(core_router)
api_router.include_router(accessi_router)
api_router.include_router(catasto_router)
api_router.include_router(catasto_parcels_router, prefix="/catasto")
api_router.include_router(elaborazioni_router)
api_router.include_router(gis_router)
api_router.include_router(inventory_router)
api_router.include_router(dotazioni_router)
api_router.include_router(posta_router)
api_router.include_router(presenze_router)
api_router.include_router(presenze_team_organization_router)
api_router.include_router(gate_presenze_router)
api_router.include_router(me_router)
api_router.include_router(me_straordinari_period_router)
api_router.include_router(network_router, dependencies=[Depends(require_not_ced)])
api_router.include_router(utenze_router, prefix="/utenze")
api_router.include_router(utenze_anpr_router)
api_router.include_router(operazioni_router)
api_router.include_router(organigramma_router)
api_router.include_router(mobile_sync_router)
api_router.include_router(operator_invitations_public_router)
api_router.include_router(riordino_router, prefix="/api/riordino")
api_router.include_router(ruolo_router, prefix="/ruolo")
api_router.include_router(search_router)
api_router.include_router(search_router, prefix="/api")
api_router.include_router(wiki_router, prefix="/wiki")
