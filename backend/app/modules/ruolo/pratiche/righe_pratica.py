"""Dalle righe richieste a quelle del motore: avviso letto da GAIA e importi usati."""

from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche.engine_types import RigaInput, TipoRiga
from app.modules.ruolo.pratiche.errors import NonValido
from app.modules.ruolo.pratiche.models import RuoloPraticaRiga
from app.modules.ruolo.pratiche.pratica_schemas import RigaIn
from app.modules.ruolo.pratiche.registro_legacy import RUOLO_ADER
from app.modules.ruolo.pratiche.righe_gaia import AvvisoGaia, ImportiRiga, avvisi_per_id


@dataclass(frozen=True)
class RigaRisolta:
    richiesta: RigaIn
    avviso: AvvisoGaia | None
    importi: ImportiRiga

    @property
    def ruolo(self) -> str:
        return self.avviso.ruolo if self.avviso else RUOLO_ADER

    @property
    def tipo(self) -> TipoRiga:
        return self.avviso.tipo if self.avviso else TipoRiga.ADER

    def motore(self) -> RigaInput:
        r, importi = self.richiesta, self.importi
        return RigaInput(
            ruolo=self.ruolo,
            tipo=self.tipo,
            carichi=dict(importi.carichi),
            sgravi=dict(importi.sgravi),
            rimborso=importi.rimborso,
            oneri=importi.oneri,
            applica_maggiorazione=r.applica_maggiorazione,
            interessi=r.interessi,
            acconto_su=frozenset(r.acconto_su),
            selezionata=r.selezionata,
            data_inizio=r.data_inizio,
            data_fine=r.data_fine,
        )

    def record(self, posizione: int) -> RuoloPraticaRiga:
        manuali = self.richiesta.importi is not None
        return RuoloPraticaRiga(
            posizione=posizione,
            avviso_id=self.avviso.avviso_id if self.avviso else None,
            ruolo=self.ruolo,
            tipo=self.tipo.value,
            opzioni=self.richiesta.opzioni(),
            importi=self.importi.model_dump(mode="json"),
            importi_manuali=manuali,
            importi_gaia=valori_gaia(self.avviso) if manuali and self.avviso else None,
            motivo=self.richiesta.motivo,
        )


def valori_gaia(avviso: AvvisoGaia) -> dict:
    campi = {"carico", "sgravio", "rimborso_presente", "carichi", "sgravi"}
    return avviso.model_dump(mode="json", include=campi)


def risolvi(
    db: Session, righe: Sequence[RigaIn], *, subject_id: UUID | None = None
) -> list[RigaRisolta]:
    """Con `subject_id` gli avvisi devono essere tutti del contribuente."""
    ids = [r.avviso_id for r in righe if r.avviso_id is not None]
    if len(set(ids)) != len(ids):
        raise NonValido("Lo stesso avviso compare in più righe")
    avvisi = avvisi_per_id(db, ids)
    return [_risolvi_riga(r, avvisi, subject_id) for r in righe]


def richiesta_salvata(riga: RuoloPraticaRiga) -> RigaIn:
    """La riga come è stata richiesta, per ricalcolarla con i valori GAIA attuali."""
    return RigaIn(
        avviso_id=riga.avviso_id,
        importi=riga.importi if riga.importi_manuali else None,
        motivo=riga.motivo,
        **riga.opzioni,
    )


def _risolvi_riga(
    riga: RigaIn, avvisi: dict[UUID, AvvisoGaia], subject_id: UUID | None
) -> RigaRisolta:
    if riga.avviso_id is None:
        return RigaRisolta(riga, None, riga.importi)
    avviso = avvisi.get(riga.avviso_id)
    if avviso is None:
        raise NonValido("Avviso non trovato in GAIA o di un tipo che la pratica non calcola")
    if subject_id is not None and avviso.subject_id != subject_id:
        raise NonValido(f"L'avviso {avviso.numero} non è del contribuente della pratica")
    if riga.importi is None:
        return RigaRisolta(riga, avviso, _importi_da_gaia(riga, avviso))
    if riga.motivo is None and not avviso.coincide(riga.importi):
        raise NonValido(
            f"Avviso {avviso.numero}: gli importi sono diversi da quelli di GAIA, indica il motivo"
        )
    return RigaRisolta(riga, avviso, riga.importi)


def _importi_da_gaia(riga: RigaIn, avviso: AvvisoGaia) -> ImportiRiga:
    mancanti = avviso.da_ripartire()
    if riga.selezionata and mancanti:
        raise NonValido(
            f"Avviso {avviso.numero}: ripartisci fra i tributi {' e '.join(mancanti)}, "
            "GAIA ha solo il totale"
        )
    return avviso.importi()
