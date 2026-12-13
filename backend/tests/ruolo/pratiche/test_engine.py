"""Casi del motore non coperti dall'oracolo JS: formula GAIA, serie vuota, dati legacy sporchi."""

from datetime import date
from decimal import Decimal

from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.engine_types import (
    EuriborPoint,
    FasciaRate,
    MetodoInteressi,
    Parametri,
    ParametriRuolo,
    PraticaInput,
    RigaInput,
)
from app.modules.ruolo.pratiche.euribor_series import add_months
from app.modules.ruolo.pratiche.registro_legacy import (
    data,
    numero,
    pratica_da_legacy,
    serie_da_legacy,
)

D = Decimal
_FASCE = (FasciaRate(D(0), 0), FasciaRate(D(100), 2), FasciaRate(D("1000.01"), 12))
_SERIE = (EuriborPoint(date(2024, 1, 2), D("0.04")), EuriborPoint(date(2026, 12, 1), D("0.02")))


def _parametri(**ruolo: object) -> Parametri:
    defaults = {"ruolo": "2022", "scadenza": date(2024, 1, 31), "maggiorazione": D("0.06")}
    return Parametri(ruoli=(ParametriRuolo(**{**defaults, **ruolo}),), fasce=_FASCE)


def _pratica(**kwargs: object) -> PraticaInput:
    riga = RigaInput(ruolo="2022", carichi={"648": D(1000), "668": D(0), "985": D(0)})
    defaults = {"data_calcolo": date(2026, 12, 1), "righe": (riga,)}
    return PraticaInput(**{**defaults, **kwargs})


def test_regole_gaia_usa_tasso_fisso_e_base_365() -> None:
    parametri = _parametri(tasso_regole_gaia=D("0.05"))
    pratica = _pratica(metodo_interessi=MetodoInteressi.REGOLE_GAIA)

    riga = calcola_pratica(pratica, parametri, _SERIE).righe[0]

    giorni = (date(2026, 12, 1) - date(2024, 1, 31)).days
    assert riga.tasso == D("0.05") and riga.spread is None
    assert riga.interessi == D(1000) * D("0.05") * giorni / 365
    assert riga.maggiorazione == D(60)


def test_regole_gaia_senza_tasso_segnala_e_non_calcola() -> None:
    pratica = _pratica(metodo_interessi=MetodoInteressi.REGOLE_GAIA)

    risultato = calcola_pratica(pratica, _parametri(), _SERIE)

    assert risultato.righe[0].interessi == 0
    assert risultato.avvisi[0] == (
        "Ruolo 2022: manca la data di inizio o il tasso delle regole ruolo GAIA (interessi non calcolati)."
    )


def test_serie_vuota_usa_euribor_dei_parametri_e_blocca_le_rate() -> None:
    parametri = _parametri(euribor_scadenza=D("0.03"))

    risultato = calcola_pratica(_pratica(n_rate=2), parametri, ())

    assert risultato.euribor_calcolo is None
    assert risultato.righe[0].euribor_inizio_fonte == "parametri"
    assert risultato.rateizzazione.piano == () and risultato.rateizzazione.totale == 0
    assert risultato.rapporto_incass is None
    assert risultato.avvisi[-2:] == (
        "Manca l'Euribor alla data di calcolo: impossibile calcolare la rateizzazione.",
        "Euribor alla data di calcolo non disponibile: aggiornare l'Euribor o inserirlo a mano.",
    )


def test_date_forzate_senza_euribor_sono_segnalate() -> None:
    inizio = RigaInput(ruolo="2022", carichi={"648": D(10)}, data_inizio=date(2025, 1, 1))
    fine = RigaInput(ruolo="2022", carichi={"648": D(10)}, data_fine=date(2025, 2, 1))
    pratica = _pratica(righe=(inizio, fine), euribor_manuale=D("0.02"))

    avvisi = calcola_pratica(pratica, _parametri(), ()).avvisi

    assert "manca l'Euribor 3M al 01/01/2025 (data di inizio indicata)" in avvisi[0]
    assert "manca l'Euribor 3M al 01/02/2025 (data finale indicata)" in avvisi[1]


def test_ruolo_senza_scadenza_e_periodo_invertito() -> None:
    senza = RigaInput(ruolo="2030", carichi={"648": D(10)})
    invertita = RigaInput(ruolo="2022", carichi={"648": D(10)}, data_fine=date(2023, 1, 1))

    avvisi = calcola_pratica(_pratica(righe=(senza, invertita)), _parametri(), _SERIE).avvisi

    assert (
        avvisi[0] == "Ruolo 2030: manca la data di scadenza o l'Euribor (interessi non calcolati)."
    )
    assert avvisi[1].startswith("Ruolo 2022: la data finale degli interessi è precedente")


def test_conversione_legacy_tollera_valori_sporchi() -> None:
    assert numero("12,5") == D("12.5") and numero("abc") == 0 and numero("NaN") == 0
    assert numero(True) == 0 and data("31/12/2024") is None and data("") is None
    serie = serie_da_legacy(
        [{"date": "2024-01-02", "value": 0.01}, {"date": "x", "value": 1}],
        [{"date": "2024-01-02", "value": 0.02}, {"date": "2024-02-01", "value": "1"}],
    )
    assert serie == (EuriborPoint(date(2024, 1, 2), D("0.02")),)


def test_spese_rata_legacy() -> None:
    def spese(value: object) -> Decimal | None:
        return pratica_da_legacy({"dataCalcolo": "2026-01-01", "speseRata": value}).spese_rata

    assert spese(None) is None and spese("") is None and spese("2,5") is None
    assert spese("Infinity") is None and spese("1.5") == D("1.5") and spese(0) == 0


def test_add_months_limita_a_fine_mese() -> None:
    assert add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert add_months(date(2026, 11, 30), 3) == date(2027, 2, 28)
