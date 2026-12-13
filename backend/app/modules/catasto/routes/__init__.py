from fastapi import APIRouter

from app.modules.catasto.routes.anagrafica import router as anagrafica_router
from app.modules.catasto.routes.anomalie import router as anomalie_router
from app.modules.catasto.routes.colture import router as colture_router
from app.modules.catasto.routes.dashboard import router as dashboard_router
from app.modules.catasto.routes.delivery_points_admin import router as delivery_points_admin_router
from app.modules.catasto.routes.distretti import router as distretti_router
from app.modules.catasto.routes.domande_irrigue import router as domande_irrigue_router
from app.modules.catasto.routes.gis import router as gis_router
from app.modules.catasto.routes.gis_popup import router as gis_popup_router
from app.modules.catasto.routes.import_routes import router as import_router
from app.modules.catasto.routes.indici import router as indici_router
from app.modules.catasto.routes.legacy import router as legacy_router
from app.modules.catasto.routes.meter_readings import router as meter_readings_router
from app.modules.catasto.routes.particella_visura import router as particella_visura_router
from app.modules.catasto.routes.particelle import router as particelle_router
from app.modules.catasto.routes.schemi import router as schemi_router
from app.modules.catasto.verifiche.routes import router as verifiche_router

router = APIRouter()
router.include_router(legacy_router)
router.include_router(dashboard_router)
router.include_router(delivery_points_admin_router)
router.include_router(colture_router)
router.include_router(indici_router)
router.include_router(import_router)
router.include_router(distretti_router)
router.include_router(domande_irrigue_router)
router.include_router(particelle_router)
router.include_router(particella_visura_router)
router.include_router(meter_readings_router)
router.include_router(anomalie_router)
router.include_router(anagrafica_router)
router.include_router(schemi_router)
router.include_router(gis_router)
router.include_router(gis_popup_router)
router.include_router(verifiche_router)

__all__ = ["router"]
