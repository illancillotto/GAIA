from decimal import Decimal

from sqlalchemy import select

from app.modules.ruolo.ader.import_service import importa
from app.modules.ruolo.ader.models import RuoloAderArticolo, RuoloAderCartella
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob

from .conftest import CNC, INTESTAZIONE_ARTICOLI, INTESTAZIONE_CARTELLE, articolo, cartella, csv


def _avviso(db, cnc: str, anno: int) -> RuoloAvviso:
    job = RuoloImportJob(anno_tributario=anno, status="completed")
    db.add(job)
    db.flush()
    avviso = RuoloAvviso(
        import_job_id=job.id, codice_cnc=f"01.{cnc[:4]}.{cnc[4:]}", anno_tributario=anno
    )
    db.add(avviso)
    db.flush()
    return avviso


def _importa(db, linee, nome="file.txt"):
    return importa(db, linee, nome_file=nome, sha256="0" * 64, actor_id=None)


def test_articoli_agganciati_al_avviso_dello_stesso_anno(db):
    avviso = _avviso(db, CNC, 2013)
    _avviso(db, "20140123456789", 2014)
    righe = [
        articolo(),
        articolo(**{"PROGRESSIVO TRIBUTO IN PARTITA": "2", "CODICE TRIBUTO": "0985"}),
        articolo(**{"PROGRESSIVO TRIBUTO IN PARTITA": "3", "ANNO TRIBUTO": "2014"}),
        articolo(**{"PROGRESSIVO TRIBUTO IN PARTITA": "4", "ID. PARTITA ENTE": "2013ABC"}),
        articolo(**{"COD.ENTE": "1"}),
    ]
    esito = _importa(db, csv(INTESTAZIONE_ARTICOLI, righe))
    assert (esito.tipo, esito.righe, esito.scartate, esito.nuove, esito.sparite) == (
        "articoli",
        5,
        1,
        4,
        0,
    )
    assert esito.agganciate == 2
    collegati = db.scalars(
        select(RuoloAderArticolo.progressivo_tributo).where(
            RuoloAderArticolo.avviso_id == avviso.id
        )
    ).all()
    assert sorted(collegati) == [1, 2]


def test_reimport_aggiorna_e_conta_le_sparite(db):
    righe = [articolo(), articolo(**{"PROGRESSIVO TRIBUTO IN PARTITA": "2"})]
    primo = _importa(db, csv(INTESTAZIONE_ARTICOLI, righe))
    secondo = _importa(db, csv(INTESTAZIONE_ARTICOLI, [articolo(**{"IMPORTO RESIDUO": "0"})]))
    assert (secondo.nuove, secondo.sparite, secondo.agganciate) == (0, 1, 0)
    articoli = {a.progressivo_tributo: a for a in db.scalars(select(RuoloAderArticolo))}
    assert articoli[1].residuo == Decimal("0") and articoli[1].ultimo_import_id == secondo.id
    assert articoli[2].ultimo_import_id == primo.id


def test_cartelle_ripetute_contate_una_volta(db):
    righe = [cartella(), cartella(), cartella(**{"CARTELLA": "07520130000000200000"})]
    esito = _importa(db, csv(INTESTAZIONE_CARTELLE, righe))
    assert (esito.tipo, esito.righe, esito.nuove, esito.agganciate) == ("cartelle", 3, 2, 0)
    assert len(db.scalars(select(RuoloAderCartella)).all()) == 2
