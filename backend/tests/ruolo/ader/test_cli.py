import hashlib

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.modules.ruolo.ader.cli import main
from app.modules.ruolo.ader.models import RuoloAderImport

from .conftest import INTESTAZIONE_ARTICOLI, INTESTAZIONE_CARTELLE, articolo, cartella, csv


def test_importa_piu_file_e_stampa_il_riepilogo(db, tmp_path, capsys):
    articoli = tmp_path / "ruoli_ruoli_partite_articoli_1.txt"
    articoli.write_bytes("".join(csv(INTESTAZIONE_ARTICOLI, [articolo()])).encode())
    cartelle = tmp_path / "ruoli_ruoli_partite_cartelle_1.txt"
    cartelle.write_bytes("".join(csv(INTESTAZIONE_CARTELLE, [cartella()])).encode())
    sessione = sessionmaker(bind=db.get_bind())
    assert main(["--utente", "7", str(cartelle), str(articoli)], sessione=sessione) == 0
    uscita = capsys.readouterr().out.splitlines()
    assert uscita[0].startswith("ruoli_ruoli_partite_cartelle_1.txt: cartelle, 1 righe")
    assert "0 agganciate a un avviso" in uscita[1]
    importati = db.scalars(select(RuoloAderImport).order_by(RuoloAderImport.tipo)).all()
    assert [i.tipo for i in importati] == ["articoli", "cartelle"]
    assert importati[0].sha256 == hashlib.sha256(articoli.read_bytes()).hexdigest()
    assert {i.created_by for i in importati} == {7}
