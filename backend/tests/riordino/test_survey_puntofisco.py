"""PuntoFisco reader. Names, codes and addresses are made up."""

from datetime import date

import pytest
from riordino.survey_dataset import ANNA, CLARA, COMPANY, MARIO

from app.modules.riordino.services.survey_puntofisco import parse_puntofisco

PLACE = {"address": "VIA PROVA 1", "cap": "09094", "city": "MARRUBIU", "province": "OR"}
PERSON = {
    "tax_code": MARIO,
    "kind": "PF",
    "last_name": "ROSSI",
    "first_name": "MARIO",
    "birth_date": date(1980, 1, 1),
    "birth_place": "ROMA",
}
SAME_LINE = f"""Codice fiscale: {MARIO}
Cognome: ROSSI
Nome: MARIO
Sesso: M
Data di nascita: 01/01/1980
Comune di nascita: ROMA
Provincia: RM
Domicilio fiscale: VIA PROVA 1 - 09094 MARRUBIU (OR)
Stato: attivo"""
NEXT_LINE = f"""Codice fiscale
{MARIO}
Cognome
ROSSI
Nome
MARIO
Sesso
M
Data di nascita
01-01-1980
Luogo di nascita
ROMA
Domicilio fiscale
Indirizzo
VIA PROVA 1
CAP
09094
Comune
MARRUBIU
Provincia
OR"""
TABLE = f"""Anagrafica
Codice fiscale\tCognome\tNome\tSesso\tData di nascita\tComune di nascita
{MARIO}\tROSSI\tMARIO\t\t1980-01-01\tROMA
Indirizzo\tCAP\tComune\tProvincia
VIA PROVA 1\t09094\tMARRUBIU\tOR"""
ONE_LINE = (
    f"Codice fiscale {MARIO}  Cognome ROSSI  Nome MARIO Data di nascita 01.01.1980 "
    "Comune di nascita ROMA Indirizzo: VIA PROVA 1 CAP: 09094 Comune: MARRUBIU Prov.: OR"
)


def read(text):
    result = parse_puntofisco(text)
    return result.fields.model_dump(exclude_none=True), result.warnings


@pytest.mark.parametrize("text", [SAME_LINE, NEXT_LINE, TABLE, ONE_LINE])
def test_every_layout_gives_the_same_person_without_warnings(text):
    assert read(text) == (PERSON | PLACE, [])


def test_company_keeps_its_own_data_only():
    fields, warnings = read(
        f"Denominazione: AGRICOLA PROVA SRL\nPartita IVA: {COMPANY}\nCodice fiscale: {COMPANY}\n"
        f"Sede legale: VIA PROVA 1 09094 MARRUBIU OR\nRappresentante\nCodice fiscale: {MARIO}\n"
        "Cognome: ROSSI"
    )
    assert fields == {
        "tax_code": COMPANY, "kind": "PG", "company_name": "AGRICOLA PROVA SRL", **PLACE,
    }  # fmt: skip
    assert warnings == ["Il testo contiene più codici fiscali: letti solo i dati del primo."]


def test_person_data_beside_a_company_code_are_not_used():
    fields, warnings = read(f"Cognome: ROSSI\nData di nascita: 01/01/1980\nC.F.: {COMPANY}")
    assert fields == {"tax_code": COMPANY, "kind": "PG"}
    assert "Il codice fiscale è di una società: ignorati i dati di persona fisica." in warnings


@pytest.mark.parametrize("label", ["Denominazione", "Cognome e nome"])
def test_full_name_is_split_only_when_the_tax_code_proves_it(label):
    fields, _ = read(f"Codice fiscale: {ANNA}\n{label}: DE MARTIS ANNA")
    assert (fields["last_name"], fields["first_name"]) == ("DE MARTIS", "ANNA")
    fields, warnings = read(f"Codice fiscale: {ANNA}\n{label}: TALE CARLA")
    assert "last_name" not in fields
    assert "«TALE CARLA»: separare a mano cognome e nome." in warnings


def test_values_that_fail_their_check_are_left_out():
    fields, warnings = read(
        "Codice fiscale: RSSMRA80A01H501X\nData di nascita: 31/02/1980\nCAP: 9094\n"
        f"Comune: URAS (OR)\nIndirizzo: {'A' * 300}\nProvincia: ORISTANO"
    )
    assert fields == {"city": "URAS", "province": "OR"}
    assert warnings == [
        "Codice fiscale «RSSMRA80A01H501X» non valido: da inserire a mano.",
        "«31/02/1980» non è una data di nascita valida.",
        "Più indirizzi nel testo: tenuto il primo.",
        "Testo troppo lungo per indirizzo: da inserire a mano.",
        "«9094» non è un valore valido per CAP.",
        "Indirizzo incompleto, manca: indirizzo, CAP.",
    ]


def test_dates_outside_a_life_are_refused():
    for value in ("01/01/1700", "01/01/2999"):
        fields, warnings = read(f"Data di nascita: {value}")
        assert "birth_date" not in fields
        assert f"«{value}» non è una data di nascita valida." in warnings


def test_data_that_contradict_the_tax_code_are_reported():
    _, warnings = read(
        f"Codice fiscale: {CLARA}\nCognome: ROSSI\nNome: CLARA\nData di nascita: 11/05/1975"
    )
    assert warnings[:2] == [
        "Cognome e nome non corrispondono al codice fiscale: controllare.",
        "La data di nascita non corrisponde al codice fiscale: controllare.",
    ]
    # Women have 40 added to the day: this one matches.
    fields, warnings = read(f"Codice fiscale: {CLARA}\nData di nascita: 10/05/1975")
    assert fields["birth_date"] == date(1975, 5, 10)
    assert warnings == ["Indirizzo non trovato."]


def test_missing_label_and_missing_code():
    fields, warnings = read(f"Anagrafica di {MARIO}")
    assert fields["tax_code"] == MARIO
    assert warnings[0] == f"Codice fiscale {MARIO} letto senza etichetta: controllare."
    assert read("testo qualunque")[1][0] == "Codice fiscale non trovato."
    assert read(f"{MARIO} e {CLARA}")[0] == {}
    assert read(f"Partita IVA: {COMPANY}")[1][0] == (
        f"Codice fiscale non trovato. Nel testo c'è la partita IVA {COMPANY}."
    )


def test_unclear_municipality_is_reported_not_guessed():
    fields, warnings = read("Data di nascita: 01/01/1980\nComune: URAS\nProvincia: OR")
    assert "city" not in fields and "province" not in fields
    assert "«URAS»: non è chiaro se sia il comune di nascita o di residenza." in warnings


def test_first_value_and_first_address_win():
    fields, warnings = read(
        "Cognome: ROSSI\nCognome: BIANCHI\nResidenza\nIndirizzo: VIA UNO 1\nComune: URAS\n"
        "Domicilio fiscale: VIA DUE 2, 09098 TERRALBA"
    )
    assert (fields["last_name"], fields["address"], fields["city"]) == (
        "ROSSI",
        "VIA UNO 1",
        "URAS",
    )
    assert "cap" not in fields
    assert "Più valori per cognome: tenuto «ROSSI»." in warnings
    assert "Più indirizzi nel testo: tenuto il primo." in warnings


def test_date_of_death_marks_the_person():
    fields, warnings = read("Data di decesso: 02/03/2020")
    assert fields == {"deceased": True}
    assert "Risulta una data di decesso: la persona è segnata deceduta." in warnings


def test_empty_labels_do_not_take_what_follows():
    fields, _ = read("CAP\nTelefono: 0783\nDomicilio fiscale\nNome\tCognome\nNome\tCognome")
    assert fields == {}
