import pytest
from pydantic import ValidationError

from app.schemas.catasto import CatastoSingleVisuraCreateRequest

CF_MESSAGE = (
    "Codice fiscale non valido: '{}'. Formato atteso: 6 lettere + 2 cifre + lettera + "
    "2 cifre + lettera + 3 cifre + lettera."
)
PIVA_MESSAGE = "Partita IVA non valida: '{}'. Formato atteso: 11 cifre."
SUBJECT_REQUIRED = "subject_id is required for search_mode='soggetto'"
BAD_MODE = "search_mode must be either 'immobile' o 'soggetto'"
MISSING = "Missing required fields for search_mode='immobile': {}"
IMMOBILE = {"comune": "Oristano", "catasto": "Terreni", "foglio": "1", "particella": "2"}


def _error(**payload) -> str:
    with pytest.raises(ValidationError) as exc_info:
        CatastoSingleVisuraCreateRequest(**payload)
    errors = exc_info.value.errors()
    assert len(errors) == 1
    assert errors[0]["type"] == "value_error"
    return errors[0]["msg"].removeprefix("Value error, ")


@pytest.mark.parametrize(
    ("payload", "expected_id", "expected_kind"),
    [
        ({"subject_id": " rssmra80a01h501u "}, "RSSMRA80A01H501U", "PF"),
        ({"subject_id": "\t01234567890\n"}, "01234567890", "PNF"),
        ({"subject_id": "rssmra80a01h501u", "subject_kind": "PF"}, "RSSMRA80A01H501U", "PF"),
        ({"subject_id": "01234567890", "subject_kind": "PNF"}, "01234567890", "PNF"),
        ({"subject_id": "01234567890", "subject_kind": ""}, "01234567890", "PNF"),
        ({"subject_id": " anything ", "subject_kind": "XX"}, "ANYTHING", "XX"),
        ({"subject_id": "01234567890", "subject_kind": "pf"}, "01234567890", "pf"),
    ],
)
@pytest.mark.parametrize("mode", ["soggetto", " SOGGETTO ", "Soggetto"])
def test_soggetto_normalizes_subject_identity(mode, payload, expected_id, expected_kind) -> None:
    request = CatastoSingleVisuraCreateRequest(search_mode=mode, comune=None, **payload)

    assert (request.subject_id, request.subject_kind) == (expected_id, expected_kind)
    assert request.search_mode == mode
    assert request.comune is None


@pytest.mark.parametrize("subject_id", [None, "", "   ", "\t\n"])
@pytest.mark.parametrize("subject_kind", [None, "PF", "PNF", "XX"])
def test_soggetto_requires_subject_id_before_kind_checks(subject_id, subject_kind) -> None:
    payload = {"search_mode": "soggetto", "subject_id": subject_id, "subject_kind": subject_kind}

    assert _error(**payload) == SUBJECT_REQUIRED


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"subject_id": " bad "}, CF_MESSAGE.format("BAD")),
        ({"subject_id": "0123456789"}, CF_MESSAGE.format("0123456789")),
        ({"subject_id": "01234567890", "subject_kind": "PF"}, CF_MESSAGE.format("01234567890")),
        (
            {"subject_id": "rssmra80a01h501u", "subject_kind": "PNF"},
            PIVA_MESSAGE.format("RSSMRA80A01H501U"),
        ),
        ({"subject_id": " 123 ", "subject_kind": "PNF"}, PIVA_MESSAGE.format("123")),
        ({"subject_id": "{0}", "subject_kind": "PNF"}, PIVA_MESSAGE.format("{0}")),
        ({"subject_id": "{}", "subject_kind": "PF"}, CF_MESSAGE.format("{}")),
    ],
)
def test_soggetto_rejects_identifiers_for_kind(payload, expected) -> None:
    assert _error(search_mode="soggetto", **payload) == expected


def test_soggetto_ignores_immobile_fields() -> None:
    request = CatastoSingleVisuraCreateRequest(
        search_mode="soggetto", subject_id="01234567890", comune=" ", foglio=""
    )

    assert (request.comune, request.foglio) == (" ", "")


@pytest.mark.parametrize("mode", ["unknown", " ", "immobili", "soggetti"])
def test_unknown_mode_is_rejected_before_immobile_fields(mode) -> None:
    assert _error(search_mode=mode) == BAD_MODE


@pytest.mark.parametrize("mode", [" ", "\t"])
def test_blank_mode_with_valid_immobile_fields_is_rejected(mode) -> None:
    assert _error(search_mode=mode, **IMMOBILE) == BAD_MODE


@pytest.mark.parametrize(
    ("overrides", "missing"),
    [
        (
            {"comune": None, "catasto": None, "foglio": None, "particella": None},
            "comune, catasto, foglio, particella",
        ),
        ({"comune": ""}, "comune"),
        ({"catasto": "  "}, "catasto"),
        ({"foglio": "\n"}, "foglio"),
        ({"particella": None}, "particella"),
        ({"comune": " ", "particella": ""}, "comune, particella"),
        ({"catasto": None, "foglio": " "}, "catasto, foglio"),
    ],
)
def test_immobile_reports_missing_fields_in_declared_order(overrides, missing) -> None:
    payload = {**IMMOBILE, **overrides}

    assert _error(search_mode="immobile", **payload) == MISSING.format(missing)


@pytest.mark.parametrize("mode", ["immobile", " IMMOBILE ", None])
def test_immobile_accepts_present_fields_without_normalizing(mode) -> None:
    payload = {**IMMOBILE, "comune": " Oristano ", "sezione": "", "subalterno": None}
    if mode is not None:
        payload["search_mode"] = mode

    request = CatastoSingleVisuraCreateRequest(**payload, subject_id=" x ", subject_kind="PF")

    assert request.comune == " Oristano "
    assert (request.subject_id, request.subject_kind) == (" x ", "PF")
    assert request.search_mode == (mode or "immobile")
    assert request.tipo_visura == "Sintetica"
