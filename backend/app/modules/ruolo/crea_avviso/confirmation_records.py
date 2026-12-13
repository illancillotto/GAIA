"""The ruolo rows of a confirmed «Crea avviso» draft: import job, avviso, partite, particelle."""

from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice
from app.modules.ruolo.crea_avviso.schemas import (
    DraftLineOut,
    DraftOut,
    PartitaOut,
    SubjectOption,
)
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita

SOURCE = "crea_avviso"
_SQUARE_METRES_PER_HECTARE = Decimal("10000")
_SQUARE_METRES_PER_ARE = Decimal("100")
_CROP_WIDTH = 8
_FOUR_DECIMALS = Decimal("0.0001")


def codice_cnc(row: RuoloCreatedNotice) -> str:
    """GAIA code of a hand-made avviso: never mistaken for an inCASS or Capacitas number."""
    return f"GAIA.{row.anno_tributario}.{row.id.hex[:8].upper()}"


def write_avviso(
    db: Session, row: RuoloCreatedNotice, out: DraftOut, *, actor_id: int
) -> RuoloAvviso:
    """Write the avviso as if it had been imported, under a synthetic completed import job."""
    job = RuoloImportJob(
        anno_tributario=row.anno_tributario,
        filename="crea-avviso",
        status="completed",
        finished_at=datetime.now(UTC),
        total_partite=len(out.partite),
        records_imported=1,
        records_skipped=0,
        records_errors=0,
        triggered_by=actor_id,
        params_json={"source": SOURCE, "draft_id": str(row.id)},
    )
    db.add(job)
    db.flush()
    address = _address(out.subject)
    avviso = RuoloAvviso(
        import_job_id=job.id,
        codice_cnc=codice_cnc(row),
        anno_tributario=row.anno_tributario,
        subject_id=out.subject.subject_id,
        codice_fiscale_raw=row.codice_fiscale,
        nominativo_raw=out.subject.display_name[:300],
        domicilio_raw=address,
        residenza_raw=address,
        codice_utenza=None,
        importo_totale_0648=out.totale_0648,
        importo_totale_0985=out.totale_0985,
        importo_totale_0668=out.totale_0668,
        importo_totale_euro=out.totale,
    )
    db.add(avviso)
    db.flush()
    for partita in out.partite:
        _write_partita(db, avviso, partita)
    db.flush()
    return avviso


def _address(subject: SubjectOption) -> str | None:
    parts = (subject.indirizzo, subject.cap, subject.comune)
    return " ".join(part.strip() for part in parts if part and part.strip()) or None


def _write_partita(db: Session, avviso: RuoloAvviso, partita: PartitaOut) -> None:
    row = RuoloPartita(
        avviso_id=avviso.id,
        codice_partita=partita.codice_partita,
        comune_nome=partita.comune_nome,
        comune_codice=partita.comune_codice,
        contribuente_cf=avviso.codice_fiscale_raw,
        importo_0648=partita.importo_0648,
        importo_0985=partita.importo_0985,
        importo_0668=partita.importo_0668,
    )
    db.add(row)
    db.flush()
    db.add_all(_particella(avviso.anno_tributario, row, line) for line in partita.lines)


def _particella(anno: int, partita: RuoloPartita, line: DraftLineOut) -> RuoloParticella:
    """Same units and crop names as the imported rows, which statistics and partitario read.

    There ``sup_catastale_are`` holds square metres and ``sup_catastale_ha`` holds ares.
    """
    reason = "Inserita con «Crea avviso»"
    return RuoloParticella(
        partita_id=partita.id,
        anno_tributario=anno,
        distretto=line.num_distretto,
        foglio=line.foglio,
        particella=line.particella,
        subalterno=line.subalterno,
        sup_catastale_are=_cadastral_surface(line),
        sup_catastale_ha=_scaled(_cadastral_surface(line), _SQUARE_METRES_PER_ARE),
        sup_irrigata_ha=_scaled(line.sup_irrigata_mq, _SQUARE_METRES_PER_HECTARE),
        coltura=line.coltura and line.coltura[:_CROP_WIDTH],
        importo_manut=line.importo_0648,
        importo_ist=line.importo_0985,
        importo_irrig=line.importo_0668,
        cat_particella_id=line.cat_particella_id,
        cat_particella_match_status="exact_sub" if line.subalterno else "exact_no_sub",
        cat_particella_match_confidence=SOURCE,
        cat_particella_match_reason=f"{reason}: {line.motivazione}" if line.motivazione else reason,
    )


def _cadastral_surface(line: DraftLineOut) -> Decimal:
    return line.sup_irrigabile_mq if line.superficie_mq is None else line.superficie_mq


def _scaled(square_metres: Decimal | None, unit: Decimal) -> Decimal | None:
    if square_metres is None:
        return None
    return (square_metres / unit).quantize(_FOUR_DECIMALS, ROUND_HALF_UP)
