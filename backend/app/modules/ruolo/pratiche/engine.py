"""Calcolo delle somme dovute di una pratica tributi.

Riproduce il «Calcolo Tributi» dell'ufficio tributi (foglio R16), con in più la
formula degli interessi delle regole ruolo GAIA, a scelta della pratica.
"""

from collections.abc import Sequence
from decimal import Decimal

from app.modules.ruolo.pratiche.acconto import chiudi_linea, imputa_acconto
from app.modules.ruolo.pratiche.engine_types import (
    TRIBUTI,
    ZERO,
    EuriborPoint,
    EuriborUsato,
    Parametri,
    PraticaInput,
    RigaRisultato,
    RisultatoPratica,
    VoceBollettino,
)
from app.modules.ruolo.pratiche.euribor_series import it_date, nearest, round2
from app.modules.ruolo.pratiche.rateizzazione import rateizza
from app.modules.ruolo.pratiche.righe import Contesto, Riga, costruisci_riga

_VOCI = (
    ("648", "Manutenzione"),
    ("668", "Irrigazione"),
    ("985", "Istituzionale"),
    ("MORA", "Maggiorazioni"),
    ("INTERESSI", "Interessi di mora e oneri"),
    ("SPESE", "Spese notifica, postali e oneri"),
)


def euribor_calcolo(
    pratica: PraticaInput, parametri: Parametri, serie: Sequence[EuriborPoint], avvisi: list[str]
) -> EuriborUsato | None:
    """Euribor alla data di calcolo: manuale se indicato, altrimenti il più vicino della serie."""
    if pratica.euribor_manuale is not None:
        return EuriborUsato(pratica.euribor_manuale, pratica.data_calcolo, "manuale")
    trovato = nearest(serie, pratica.data_calcolo)
    if trovato is None:
        return None
    punto, distanza = trovato
    if distanza > parametri.max_giorni_euribor:
        avvisi.append(
            f"Euribor alla data di calcolo: usato il valore più vicino, del {it_date(punto.data)} "
            f"({distanza} giorni di distanza). Aggiornare la serie Euribor."
        )
    return EuriborUsato(punto.valore, punto.data, "automatico", distanza)


def _risultato_riga(riga: Riga) -> RigaRisultato:
    residui = {linea.tributo: linea.residuo for linea in riga.linee}
    maggiorazione = sum((linea.maggiorazione_residua for linea in riga.linee), ZERO)
    interessi = sum((linea.interessi for linea in riga.linee), ZERO) + riga.oneri
    tributi = sum(residui.values(), ZERO)
    tasso = riga.tasso
    return RigaRisultato(
        ruolo=riga.input.ruolo,
        tipo=riga.input.tipo,
        carico=riga.carico,
        tasso=tasso.valore,
        spread=tasso.spread,
        euribor_inizio=tasso.euribor_inizio,
        euribor_inizio_fonte=tasso.euribor_inizio_fonte,
        euribor_fine=tasso.euribor_fine,
        maggiorazione_pct=riga.maggiorazione_pct,
        oneri=riga.oneri,
        inizio=riga.inizio,
        fine=riga.fine,
        netti={linea.tributo: linea.netto for linea in riga.linee},
        residui=residui,
        maggiorazione=maggiorazione,
        interessi=interessi,
        tributi=tributi,
        totale=tributi + maggiorazione + interessi,
    )


def _bollettino(
    pratica: PraticaInput, righe: Sequence[RigaRisultato]
) -> tuple[VoceBollettino, ...]:
    importi = {t: sum((r.residui[t] for r in righe), ZERO) for t in TRIBUTI}
    importi["MORA"] = sum((r.maggiorazione for r in righe), ZERO)
    importi["INTERESSI"] = sum((r.interessi for r in righe), ZERO)
    importi["SPESE"] = pratica.spese_notifica + pratica.spese_postali
    return tuple(VoceBollettino(codice, voce, round2(importi[codice])) for codice, voce in _VOCI)


def calcola_pratica(
    pratica: PraticaInput, parametri: Parametri, serie: Sequence[EuriborPoint]
) -> RisultatoPratica:
    avvisi: list[str] = []
    euribor = euribor_calcolo(pratica, parametri, serie, avvisi)
    valore_euribor = max(ZERO, euribor.valore) if euribor else None
    ctx = Contesto(
        pratica=pratica,
        parametri=parametri,
        serie=serie,
        euribor_calcolo=valore_euribor,
        acconto_attivo=pratica.acconto_importo > 0 and pratica.acconto_data is not None,
    )
    righe = [costruisci_riga(ctx, src, avvisi) for src in pratica.righe if src.selezionata]
    acconto = imputa_acconto(ctx, righe, avvisi)
    for riga in righe:
        for linea in riga.linee:
            chiudi_linea(ctx, linea)
    risultati = tuple(_risultato_riga(riga) for riga in righe)
    bollettino = _bollettino(pratica, risultati)
    totale = round2(sum((voce.importo for voce in bollettino), ZERO))
    rateizzazione = rateizza(pratica, parametri, totale, valore_euribor, avvisi)
    if euribor is None:
        avvisi.append(
            "Euribor alla data di calcolo non disponibile: aggiornare l'Euribor o inserirlo a mano."
        )
    rapporto: Decimal | None = None
    if rateizzazione.piano and totale > 0:
        rapporto = rateizzazione.totale / totale - 1
    return RisultatoPratica(
        euribor_calcolo=euribor,
        righe=risultati,
        acconto=acconto,
        bollettino=bollettino,
        totale=totale,
        rateizzazione=rateizzazione,
        rapporto_incass=rapporto,
        avvisi=tuple(avvisi),
    )
