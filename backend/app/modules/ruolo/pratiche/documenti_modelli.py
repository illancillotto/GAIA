"""Istanza di rateizzazione, ricevuta di consegna e riepilogo del calcolo.

I testi sono quelli dei documenti stampati dall'app «Calcolo Tributi» dell'ufficio.
"""

from decimal import Decimal
from itertools import pairwise

from app.modules.ruolo.pratiche.documenti_dati import DatiDocumento, RigaDocumento
from app.modules.ruolo.pratiche.documenti_layout import (
    PIEDE,
    campo,
    casella,
    dati,
    euro,
    euro_o_trattino,
    firma,
    firme,
    giorno,
    numero,
    pagina,
    percento,
    riga,
    riga_totale,
    sezione,
    tabella,
    testata_loghi,
    testata_protocollo,
    testo,
)
from app.modules.ruolo.pratiche.engine_types import TRIBUTI, FasciaRate, MetodoInteressi
from app.modules.ruolo.services.bollettino_v2 import _BOLLETTINO_IBAN

_CENTESIMO = Decimal("0.01")
_IMPORTI = ("T648", "T668", "T985")
_METODI = {
    MetodoInteressi.UFFICIO_TRIBUTI: "Euribor 3M medio del periodo + spread",
    MetodoInteressi.REGOLE_GAIA: "tasso annuo del ruolo (regole GAIA)",
}
_DICHIARAZIONI = (
    "di aver preso visione del contenuto degli avvisi di pagamento oggetto della presente istanza "
    "di rateizzazione;",
    "di essere a conoscenza di quanto disposto al punto 7 della Delibera del Consiglio di "
    "Amministrazione n. 89/2021, la quale prevede che in caso di mancato rispetto del piano "
    "dilatorio gli uffici procedano automaticamente, e senza ulteriore avviso, all'avvio della "
    "procedura diretta al recupero coattivo del credito tributario;",
    "di essere a conoscenza che su tale dilazione è applicato lo stesso tasso d'interesse "
    "concordato con l'istituto di tesoreria per le anticipazioni di cassa (euribor 3 mesi base 360 "
    "+ 2,5%), come stabilito al punto 3 della Delibera del Consiglio di Amministrazione n. 131 del "
    "09.10.2023.",
)
_CONSENSO_ISTANZA = (
    "Il richiedente dichiara ai sensi dell'art. 1341 del c.c. di accettare che il Consorzio "
    "utilizzi i dati relativi all'indirizzo di posta elettronica certificata (PEC), mail ordinaria "
    "e numero di telefono, per inviare la notificazione degli atti emessi dal Consorzio di Bonifica "
    "dell'Oristanese e di essere consapevole delle conseguenze penali previste dagli artt. 46, 47 e "
    "76 DPR 445/2000, in caso di dichiarazioni false o mendaci. Autorizza il Consorzio di Bonifica "
    "dell'Oristanese al trattamento dei propri dati contenuti nell'istanza e nei relativi eventuali "
    "allegati, ai sensi del d.lgs 196/2003 e ss.mm.ii., e del Regolamento Generale sulla Protezione "
    "dei Dati, n. 2016/679 (RGPD), per le finalità connesse e strumentali alla trattazione della "
    "presente istanza."
)
_CONSENSO_RICEVUTA = (
    "Il ricevente dichiara di essere consapevole delle conseguenze penali previste dagli artt. 46, "
    "47 e 76 DPR 445/2000, in caso di dichiarazioni false o mendaci. Autorizza il Consorzio di "
    "Bonifica dell'Oristanese al trattamento dei propri dati contenuti nella presente e nei "
    "relativi eventuali allegati, ai sensi del d.lgs 196/2003 e ss.mm.ii., e del Regolamento "
    "Generale sulla Protezione dei Dati, n. 2016/679 (GDPR), per le finalità connesse e strumentali "
    "alla trattazione della presente richiesta."
)


def istanza(d: DatiDocumento) -> str:
    r = d.richiedente
    richiedente = dati(
        campo("Il sottoscritto / la sottoscritta", r.get("nome"), 2)
        + campo("Codice fiscale", r.get("codice_fiscale")),
        campo("Nato/a a", r.get("luogo_nascita"))
        + campo("Il", giorno(r.get("data_nascita")))
        + campo("In qualità di", r.get("qualita")),
        campo("Residente in", r.get("residenza")) + campo("Indirizzo", r.get("indirizzo"), 2),
        campo("Telefono", r.get("telefono")) + campo("Email / PEC", r.get("email"), 2),
        _ditta(d),
    )
    colonne = ("Avviso n.", "Ruolo", *_IMPORTI, "Tot. tributi", *_ACCESSORI)
    avvisi = tabella(
        colonne,
        [
            riga(
                *_avviso(x),
                *_tributi(x),
                euro(x.risultato.tributi),
                *_accessori(x),
                importi_da=2,
            )
            for x in d.righe
        ]
        + _totali(d, len(colonne) - 1),
    )
    dichiarazioni = "".join(f"<li>{voce}</li>" for voce in _DICHIARAZIONI)
    corpo = (
        testata_protocollo()
        + '<div class="tit">ISTANZA DI RATEIZZAZIONE</div>'
        + sezione("Dati del richiedente", richiedente)
        + _chiede(d)
        + sezione("Avvisi oggetto della richiesta", avvisi)
        + _piano_istanza(d)
        + _iban(d)
        + sezione(
            "Dichiara",
            f'<ul class="dich">{dichiarazioni}</ul>'
            + firme(_luogo_e_data(d), firma("Firma del richiedente")),
        )
        + f'<div class="sec"><div class="s">{_CONSENSO_ISTANZA}</div>'
        + firme("<div></div>", firma("Firma del richiedente"))
        + "</div>"
        + _istruttoria(d)
        + PIEDE
    )
    return pagina(f"Istanza di rateizzazione - {d.nome}", d.stato, corpo)


def ricevuta(d: DatiDocumento) -> str:
    r = d.richiedente
    ricevente = dati(
        campo("Il sottoscritto / la sottoscritta", r.get("nome"), 2)
        + campo("Codice fiscale", r.get("codice_fiscale")),
        campo("Nato/a a", r.get("luogo_nascita"))
        + campo("Il", giorno(r.get("data_nascita")))
        + campo("Telefono", r.get("telefono")),
        campo("Residente in", r.get("residenza")) + campo("Indirizzo", r.get("indirizzo"), 2),
        campo("Email / PEC", r.get("email"), 3),
        _ritiro(d),
        _ditta(d),
    )
    colonne = ("Avviso n.", "Ruolo", "Data e modalità di notifica", *_IMPORTI, *_ACCESSORI)
    avvisi = tabella(
        colonne,
        [
            riga(
                *_avviso(x),
                testo(x.richiesta.notifica),
                *_tributi(x),
                *_accessori(x),
                importi_da=3,
            )
            for x in d.righe
        ]
        + _totali(d, len(colonne) - 1),
    )
    corpo = (
        testata_loghi()
        + '<div class="tit">RICEVUTA DI CONSEGNA</div>'
        + sezione("Dati del ricevente", ricevente)
        + sezione("Dichiara di ricevere copia dei seguenti documenti", _consegnati(d) + avvisi)
        + f'<div class="sec"><div class="s">{_CONSENSO_RICEVUTA}</div>'
        + firme(_luogo_e_data(d), firma("Firma del ricevente"))
        + '<div class="s row">In allegato documento di riconoscimento.</div></div>'
        + '<div class="uff"><div class="lab">A cura dell\'ufficio</div>'
        + '<div class="row">SI NOTIFICA A MANI PROPRIE AI FINI DI LEGGE E SI RILASCIA COPIA '
        + 'ALL&rsquo;UTENTE.</div><div class="gr">'
        + f'<div><span class="k">Il funzionario</span>{testo(d.operatore)}</div>'
        + f'<div><span class="k">Data</span>{giorno(d.calcolo.data_calcolo)}</div>'
        + '<div class="intera"><span class="k">Firma del funzionario</span></div></div></div>'
        + PIEDE
    )
    return pagina(f"Ricevuta di consegna - {d.nome}", d.stato, corpo)


def riepilogo(d: DatiDocumento) -> str:
    colonne = ("Ruolo", "Avviso", "648", "668", "985", *_ACCESSORI, "Tasso", "Periodo interessi")
    bollettino = [
        riga(voce.codice, voce.voce, euro(voce.importo), importi_da=2)
        for voce in d.risultato.bollettino
    ]
    corpo = (
        f"<h1>Calcolo somme dovute - {testo(d.nome)}</h1>"
        + f'<div class="c s">{_estremi(d)}</div>'
        + tabella(colonne, [_riga_riepilogo(x) for x in d.righe])
        + _acconto(d)
        + "<h2>Bollettino - centri di costo</h2>"
        + tabella(
            ("Codice", "Voce", "Importo"),
            [*bollettino, riga_totale("TOTALE", d.risultato.totale, 2, "tot")],
        )
        + _rateizzazione(d)
        + _avvertenze(d)
    )
    return pagina(f"Riepilogo - {d.nome}", d.stato, corpo)


_ACCESSORI = ("Maggioraz.", "Interessi / oneri", "Totale")


def _ditta(d: DatiDocumento) -> str:
    return campo("Ditta / contribuente", d.nome, 2) + campo("C.F. / P. IVA ditta", d.codice_fiscale)


def _avviso(x: RigaDocumento) -> tuple[str, str]:
    return testo(x.numero), testo(x.risultato.ruolo)


def _tributi(x: RigaDocumento) -> list[str]:
    return [euro_o_trattino(x.risultato.residui[t]) for t in TRIBUTI]


def _accessori(x: RigaDocumento) -> tuple[str, str, str]:
    r = x.risultato
    return (
        euro_o_trattino(r.maggiorazione),
        euro_o_trattino(r.interessi),
        f"<b>{euro(r.totale)}</b>",
    )


def _totali(d: DatiDocumento, colonne: int) -> list[str]:
    spese = d.calcolo.spese_notifica + d.calcolo.spese_postali
    totale = f"Totale dovuto per pagamento in unica soluzione (al {giorno(d.calcolo.data_calcolo)})"
    return [
        riga_totale("Spese di notifica, postali e altri oneri", spese, colonne),
        riga_totale(totale, d.risultato.totale, colonne, "tot"),
    ]


def _luogo_e_data(d: DatiDocumento) -> str:
    return firma("Luogo e data", f"Oristano, {giorno(d.calcolo.data_calcolo)}")


def testo_fasce(fasce: tuple[FasciaRate, ...]) -> str:
    """Le fasce dei parametri con cui è stata calcolata la pratica."""
    voci = [
        f"da € {numero(fascia.da)} a € {numero(dopo.da - _CENTESIMO)} n. {fascia.rate} rate"
        for fascia, dopo in pairwise(fasce)
        if fascia.rate
    ]
    ultima = fasce[-1]
    return "; ".join([*voci, f"oltre € {numero(ultima.da - _CENTESIMO)} n. {ultima.rate} rate"])


def _chiede(d: DatiDocumento) -> str:
    rate = d.risultato.rateizzazione
    return (
        '<div class="riquadro chiede"><b>CHIEDE</b> la dilazione del pagamento in '
        f'<b class="big">n. {rate.n_rate or "____"}</b> rate mensili, oltre alle spese di '
        f"istruttoria pari a {euro(rate.spese_rata)} per ciascuna rata."
        f'<div class="s">Fasce: {testo_fasce(d.fasce)}.</div></div>'
    )


def _piano_istanza(d: DatiDocumento) -> str:
    rate = d.risultato.rateizzazione
    if not rate.piano:
        return ""
    piano = tabella(
        (
            "Bollettino n.",
            "Importo da rateizzare",
            "Tasso annuo",
            "Interessi di rateizz.",
            "Spese istruttoria",
            "Totale rateizzato",
            "Rata mensile",
        ),
        [
            riga(
                testo(d.richiedente.get("bollettino")),
                euro(rate.importo),
                "esclusi" if rate.interessi_esclusi else percento(rate.tasso),
                euro(rate.interessi),
                euro(rate.spese),
                euro(rate.totale),
                f"<b>{euro(rate.rata_con_spese)}</b>",
                importi_da=1,
            )
        ],
    )
    prima = d.calcolo.data_prima_rata
    scadenza = (
        f'<div class="s">Prima rata con scadenza il {giorno(prima)}, le successive con cadenza '
        "mensile.</div>"
        if prima
        else ""
    )
    return sezione("Piano di rateizzazione", piano + scadenza)


def _iban(d: DatiDocumento) -> str:
    numeri = ", ".join(x.numero for x in d.righe if x.numero) or "n. avviso"
    return (
        '<div class="riquadro iban">Il pagamento potrà essere effettuato anche mediante bonifico '
        "bancario al Conto Corrente:<br>Intestato a: <b>CONSORZIO DI BONIFICA DELL'ORISTANESE - "
        "RISCOSSIONE QUOTE ASSOCIATIVE</b><br>"
        f'Iban: <span class="code">{_BOLLETTINO_IBAN}</span> - Causale: numero avviso, cod.fiscale.'
        f'<div class="s">Causale per questa pratica: {testo(numeri)}, {testo(d.codice_fiscale)}'
        "</div></div>"
    )


def _istruttoria(d: DatiDocumento) -> str:
    esiti = "".join(f"{casella()}{e}" for e in ("accolta", "accolta con modifiche", "non accolta"))
    return (
        '<div class="uff"><div class="lab">Riservato all\'ufficio - istruttoria</div>'
        f'<div class="gr"><div><span class="k">Istruttore</span>{testo(d.operatore)}</div>'
        f'<div><span class="k">Data istruttoria</span>{giorno(d.calcolo.data_calcolo)}</div>'
        f'<div class="intera"><span class="k">Esito</span>{esiti}</div>'
        '<div class="intera"><span class="k">Note</span></div></div>'
        + firme("<div></div>", firma("Firma dell'istruttore"))
        + "</div>"
    )


def _ritiro(d: DatiDocumento) -> str:
    proprio = d.in_proprio
    conto = ""
    if not proprio:
        qualita = d.richiedente.get("qualita")
        generica = qualita in (None, "", "per conto di", "proprietario")
        ruolo = "" if generica else f" (in qualità di {qualita})"
        conto = testo(f"{d.nome} - C.F. {d.codice_fiscale}{ruolo}")
    return (
        '<td colspan="3"><span class="k">Ritira i documenti</span><span class="val">'
        f"{casella(proprio)}In proprio {casella(not proprio)}Per conto di {conto}</span></td>"
    )


def _consegnati(d: DatiDocumento) -> str:
    rate = d.risultato.rateizzazione
    bollettino = d.richiedente.get("bollettino")
    piano = (
        f"; piano di rateizzazione in n. {rate.n_rate} rate mensili da "
        f"<b>{euro(rate.rata_con_spese)}</b> (totale rateizzato {euro(rate.totale)})"
        if rate.piano
        else ""
    )
    return (
        f"<div>Bollettino di pagamento n. <b>{testo(bollettino or '____________')}</b> - importo in "
        f"unica soluzione al {giorno(d.calcolo.data_calcolo)}: <b>{euro(d.risultato.totale)}</b>"
        f"{piano}, relativo ai seguenti avvisi:</div>"
    )


def _estremi(d: DatiDocumento) -> str:
    usato = d.risultato.euribor_calcolo
    euribor = "n.d."
    if usato is not None:
        fonte = "manuale" if usato.fonte == "manuale" else giorno(usato.data)
        euribor = f"{percento(usato.valore)} ({fonte})"
    return (
        f"{testo(d.codice_fiscale)} · calcolo al {giorno(d.calcolo.data_calcolo)} · "
        f"operatore {testo(d.operatore)} · Euribor 3M {euribor}<br>"
        f"Interessi: {_METODI[d.calcolo.metodo_interessi]}"
    )


def _periodo_modificato(x: RigaDocumento) -> bool:
    return bool(x.risultato.tasso and (x.richiesta.data_inizio or x.richiesta.data_fine))


def _riga_riepilogo(x: RigaDocumento) -> str:
    r = x.risultato
    periodo = "-"
    if r.tasso and r.inizio:
        segno = " *" if _periodo_modificato(x) else ""
        periodo = f"{giorno(r.inizio)} - {giorno(r.fine)}{segno}"
    return riga(
        testo(r.ruolo),
        testo(x.numero),
        *_tributi(x),
        *_accessori(x),
        percento(r.tasso) if r.tasso else "-",
        periodo,
        importi_da=2,
    )


def _acconto(d: DatiDocumento) -> str:
    acconto = d.risultato.acconto
    if not acconto.attivo:
        return ""
    return (
        f'<div class="row">Acconto di {euro(acconto.importo)} del '
        f"{giorno(d.calcolo.acconto_data)}: a interessi {euro(acconto.a_interessi)}, a "
        f"maggiorazione {euro(acconto.a_maggiorazione)}, a tributi {euro(acconto.a_tributi)}</div>"
    )


def _rateizzazione(d: DatiDocumento) -> str:
    rate = d.risultato.rateizzazione
    if not rate.piano:
        return ""
    tasso = (
        "senza interessi di rateizzazione"
        if rate.interessi_esclusi
        else f"al tasso annuo {percento(rate.tasso)}"
    )
    piano = tabella(
        ("N.", "Scadenza", "Quota capitale", "Quota interessi", "Spese", "Rata", "Residuo"),
        [
            riga(
                str(q.numero),
                giorno(q.scadenza),
                *(euro(v) for v in (q.capitale, q.interessi, q.spese, q.rata, q.residuo)),
                importi_da=2,
            )
            for q in rate.piano
        ],
    )
    return (
        f'<h2>Rateizzazione</h2><div class="row">{rate.n_rate} rate mensili {tasso}: rata '
        f"{euro(rate.rata)} + spese {euro(rate.spese_rata)} = <b>{euro(rate.rata_con_spese)}</b>; "
        f"totale rateizzato {euro(rate.totale)}</div>"
        f'<div class="row">% INCASS: <b>{percento(d.risultato.rapporto_incass, 6)}</b> '
        f"({euro(rate.totale)} totale rateizzato ÷ {euro(d.risultato.totale)} totale unica "
        f"soluzione) - 1</div>{piano}"
    )


def _avvertenze(d: DatiDocumento) -> str:
    note = []
    if any(_periodo_modificato(x) for x in d.righe):
        note.append("* periodo degli interessi indicato sul ruolo, non quello predefinito.")
    if d.risultato.avvisi:
        note.append("<b>Avvisi:</b> " + " · ".join(testo(a) for a in d.risultato.avvisi))
    return "".join(f'<div class="s row">{nota}</div>' for nota in note)
