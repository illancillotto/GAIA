"""PDF dei documenti della pratica, generati a richiesta dai dati salvati."""

import re
import subprocess
import tempfile
import unicodedata
from enum import StrEnum
from pathlib import Path
from uuid import UUID

from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche import documenti_dati, documenti_modelli
from app.modules.ruolo.pratiche.errors import NonDisponibile
from app.modules.ruolo.services.notice_html_pdf import _render_gaia_html_to_pdf
from app.modules.ruolo.services.tributi_reminder_service import (
    _chromium_accessible_temp_parent,
    _find_chromium_binary,
)


class TipoDocumento(StrEnum):
    ISTANZA = "istanza"
    RICEVUTA = "ricevuta"
    RIEPILOGO = "riepilogo"


_MODELLI = {
    TipoDocumento.ISTANZA: ("Istanza_rateizzazione", documenti_modelli.istanza),
    TipoDocumento.RICEVUTA: ("Ricevuta_consegna", documenti_modelli.ricevuta),
    TipoDocumento.RIEPILOGO: ("Riepilogo_calcolo", documenti_modelli.riepilogo),
}


def genera(db: Session, pratica_id: UUID, tipo: TipoDocumento) -> tuple[str, bytes]:
    """Nome del file e contenuto."""
    dati = documenti_dati.carica(db, pratica_id)
    prefisso, modello = _MODELLI[tipo]
    nome = f"{prefisso}_{_per_file(dati.nome)}_{dati.calcolo.data_calcolo.isoformat()}.pdf"
    return nome, _stampa(modello(dati))


def _per_file(nome: str) -> str:
    ascii_ = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "_", ascii_).strip("_")[:40] or "pratica"


def _stampa(html: str) -> bytes:
    binario = _find_chromium_binary()
    if not binario:
        raise NonDisponibile("Chromium non disponibile: impossibile generare il PDF")
    with tempfile.TemporaryDirectory(
        prefix="gaia_pratiche_", dir=_chromium_accessible_temp_parent(binario)
    ) as cartella:
        try:
            percorso = _render_gaia_html_to_pdf(
                html, chromium_binary=binario, working_dir=Path(cartella), stem="documento"
            )
        except (subprocess.SubprocessError, RuntimeError) as exc:
            raise NonDisponibile("Generazione del PDF non riuscita: riprova") from exc
        return percorso.read_bytes()
