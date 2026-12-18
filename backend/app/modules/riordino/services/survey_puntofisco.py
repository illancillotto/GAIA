"""Reads the registry data copied from PuntoFisco, without saving anything.

The text has no documented format: labels and values may share a line, follow each other on
two lines, or be the header and the row of a table. Only what is certain becomes a field;
everything else becomes a warning for the operator.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import date, datetime

from app.modules.riordino.schemas.survey import ContactInput, PuntoFiscoResult
from app.modules.riordino.services.survey_registry import is_valid_tax_code, tax_code_kind
from app.modules.ruolo.scarichi.recipients import split_person

LABELS = {
    "tax_code": ("codice fiscale / partita iva", "codice fiscale", "cod. fiscale", "cod fiscale", "c.f.", "cf"),
    "vat": ("numero partita iva", "partita iva", "p. iva", "p.iva"),
    "full_name": ("cognome e nome", "cognome nome", "nominativo"),
    "last_name": ("cognome",),
    "first_name": ("nome",),
    "company_name": ("denominazione/ragione sociale", "denominazione o ragione sociale", "ragione sociale", "denominazione"),
    "birth_date": ("data di nascita", "data nascita", "nato il", "nata il"),
    "birth_place": (
        "comune o stato estero di nascita", "stato estero di nascita", "comune di nascita",
        "comune nascita", "luogo di nascita", "luogo nascita",
    ),
    "death_date": ("data di decesso", "data decesso", "data di morte"),
    "residence": ("domicilio fiscale", "residenza anagrafica", "residenza", "sede legale", "sede"),
    "address": ("indirizzo",),
    "cap": ("c.a.p.", "cap"),
    "city": ("comune di residenza", "comune"),
    "province": ("provincia di residenza", "provincia", "prov.", "prov"),
    # Recognized only to end the previous value: not stored, or too ambiguous to split.
    "ignored": ("nome e cognome", "provincia di nascita", "provincia nascita", "sesso"),
}  # fmt: skip
NAMES = {
    "tax_code": "codice fiscale",
    "full_name": "nominativo",
    "last_name": "cognome",
    "first_name": "nome",
    "company_name": "denominazione",
    "birth_date": "data di nascita",
    "birth_place": "luogo di nascita",
    "death_date": "data di decesso",
    "vat": "partita IVA",
    "address": "indirizzo",
    "cap": "CAP",
    "city": "comune",
    "province": "provincia",
}
PLACE = ("address", "cap", "city", "province")
PERSON_ONLY = ("last_name", "first_name", "birth_date", "birth_place")
MAX_LENGTH = 255

_BY_LABEL = {label: name for name, labels in LABELS.items() for label in labels}
_LONGEST_FIRST = sorted(_BY_LABEL, key=len, reverse=True)


def _pattern(labels: list[str]) -> str:
    return "|".join(re.escape(label).replace(r"\ ", r"\s+") for label in labels)


_LABEL = re.compile(rf"^({_pattern(_LONGEST_FIRST)})(?:\s*[:=]\s*|\s+|$)(.*)$", re.IGNORECASE)
# Inside a line a new label starts only when it has a colon, or more than one word.
_INNER = re.compile(
    rf"\s+(?=(?:{_pattern(_LONGEST_FIRST)})\s*[:=])"
    rf"|\s+(?=(?:{_pattern([label for label in _LONGEST_FIRST if ' ' in label])})(?:\s|$))",
    re.IGNORECASE,
)
_UNKNOWN_LABEL = re.compile(r"^[^\W\d][^\d:]{2,40}:")
_FULL_ADDRESS = re.compile(
    r"^(?P<address>.+?)[\s,;-]+(?P<cap>\d{5})[\s,;-]+(?P<city>[^()\d]+?)"
    r"(?:[\s,;-]+\(?(?P<province>[A-Z]{2})\)?)?$",
    re.IGNORECASE,
)
_TOWN = re.compile(r"^(?P<city>.+?)\s*\((?P<province>[A-Z]{2})\)$", re.IGNORECASE)
_DATE_FORMATS = ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%Y-%m-%d")
_CODE = re.compile(r"\b[A-Z0-9]{16}\b")
_MONTHS = "ABCDEHLMPRST"
_OMOCODIA = str.maketrans("LMNPQRSTUV", "0123456789")


def _split_labels(piece: str) -> Iterator[str]:
    """Cut a text before each label after the first, whose own words are never cut."""
    while True:
        first = _LABEL.match(piece)
        cut = _INNER.search(piece, first.end(1) if first else 0)
        if cut is None:
            break
        yield piece[: cut.start()]
        piece = piece[cut.end() :]
    yield piece


def _split_cells(line: str) -> list[str]:
    pieces = re.split(r"\t+|\s{2,}", line.strip())
    return [cell for piece in pieces if piece for cell in _split_labels(piece)]


def _read_label(cell: str) -> tuple[str, str] | None:
    found = _LABEL.match(cell)
    if found is None:
        return None
    return _BY_LABEL[" ".join(found[1].lower().split())], found[2].strip()


def _is_bare_label(cell: str) -> bool:
    found = _read_label(cell)
    return found is not None and not found[1]


def _table(header: str, row: str) -> list[tuple[str, str]] | None:
    """Pairs of a header line made only of labels and the line of values below it."""
    titles = [cell.strip() for cell in header.split("\t")]
    values = [cell.strip() for cell in row.split("\t")]
    if len(titles) < 2 or len(titles) != len(values) or not all(map(_is_bare_label, titles)):
        return None
    if any(map(_is_bare_label, values)):
        return None
    return [(_read_label(title)[0], value) for title, value in zip(titles, values, strict=True)]


def _cell_pairs(cells: list[str]) -> Iterator[tuple[str, str]]:
    pending: str | None = None
    for cell in cells:
        found = _read_label(cell)
        starts_label = found is not None and (not found[1] or re.search(r"[:=]", cell))
        if pending and not starts_label:
            if not _UNKNOWN_LABEL.match(cell):
                yield pending, cell
            pending = None
            continue
        if pending == "residence":
            yield pending, ""  # a heading: its own labels follow
        pending = None
        if found is None:
            continue
        name, value = found
        if value:
            yield name, value
        else:
            pending = name


def _labelled_values(text: str) -> Iterator[tuple[str, str]]:
    lines = [line for line in text.replace("\xa0", " ").splitlines() if line.strip()]
    cells: list[str] = []
    position = 0
    while position < len(lines):
        table = _table(lines[position], lines[position + 1]) if position + 1 < len(lines) else None
        if table is None:
            cells.extend(_split_cells(lines[position]))
            position += 1
            continue
        yield from _cell_pairs(cells)
        yield from ((name, value) for name, value in table if value)
        cells, position = [], position + 2
    yield from _cell_pairs(cells)


@dataclass
class _Reader:
    fields: dict[str, str] = field(default_factory=dict)
    # One dictionary per address found: the pieces of two addresses are never mixed.
    places: list[dict[str, str]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    in_birth: bool = False

    def read(self, text: str) -> None:
        for name, value in _labelled_values(text):
            if name == "tax_code" and self.fields.get(name, value) != value:
                self.warnings.append(
                    "Il testo contiene più codici fiscali: letti solo i dati del primo."
                )
                return
            self._take(name, value)

    def _take(self, name: str, value: str) -> None:
        if name == "residence":
            self._take_residence(value)
        elif name in PLACE:
            self._take_place(name, value)
        elif name != "ignored":
            self._take_field(name, value)

    def _take_field(self, name: str, value: str) -> None:
        self.in_birth = name in ("birth_date", "birth_place")
        kept = self.fields.setdefault(name, value)
        if kept != value:
            self.warnings.append(f"Più valori per {NAMES[name]}: tenuto «{kept}».")

    def _take_residence(self, value: str) -> None:
        self.in_birth = False
        self.places.append({})
        if value:
            self._take_place("address", value)

    def _take_place(self, name: str, value: str) -> None:
        if self.in_birth and name == "province" and "birth_place" in self.fields:
            return  # the province of the birth place
        if self.in_birth and name in ("city", "province") and "birth_place" not in self.fields:
            self.warnings.append(
                f"«{value}»: non è chiaro se sia il {NAMES[name]} di nascita o di residenza."
            )
            return
        self.in_birth = False
        if not self.places or name in self.places[-1]:
            self.places.append({})
        self.places[-1].update(_place_parts(name, value))


def _place_parts(name: str, value: str) -> dict[str, str]:
    """An address or a municipality may carry the postal code and the province as well."""
    pattern = {"address": _FULL_ADDRESS, "city": _TOWN}.get(name)
    found = pattern.match(value) if pattern else None
    if found is None:
        return {name: value}
    return {part: text for part, text in found.groupdict().items() if text}


def _parse_date(value: str) -> date | None:
    for pattern in _DATE_FORMATS:
        try:
            parsed = datetime.strptime(value, pattern).date()
        except ValueError:
            continue
        return parsed if date(1850, 1, 1) <= parsed <= date.today() else None
    return None


def _plain(value: str) -> str:
    return unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()


def _birth_matches(tax_code: str, birth: date) -> bool:
    """The code holds year, month and day of birth (plus 40 for women)."""
    digits = (tax_code[6:8] + tax_code[9:11]).translate(_OMOCODIA)
    written = f"{birth:%y}", _MONTHS[birth.month - 1], birth.day
    return written == (digits[:2], tax_code[8], int(digits[2:]) % 40)


class _Certain:
    """Keeps the values that pass their check, and explains the ones that do not."""

    def __init__(self, reader: _Reader, text: str) -> None:
        self.raw = reader.fields
        self.warnings = reader.warnings
        self.values: dict[str, object] = {}
        self._tax_code(text)
        self._names()
        self._dates()
        self._place(reader.places)

    def _keep(self, name: str, value: str | None) -> None:
        if not value:
            return
        if len(value) > MAX_LENGTH:
            self.warnings.append(f"Testo troppo lungo per {NAMES[name]}: da inserire a mano.")
            return
        self.values[name] = value

    def _tax_code(self, text: str) -> None:
        raw = self.raw.get("tax_code")
        if raw is None:
            valid = {code for code in _CODE.findall(text.upper()) if is_valid_tax_code(code)}
            if len(valid) != 1:
                self._missing_tax_code()
                return
            raw = valid.pop()
            self.warnings.append(f"Codice fiscale {raw} letto senza etichetta: controllare.")
        code = re.sub(r"\s+", "", raw).upper()
        if not is_valid_tax_code(code):
            self.warnings.append(f"Codice fiscale «{raw}» non valido: da inserire a mano.")
            return
        self.values["tax_code"] = code
        self.values["kind"] = tax_code_kind(code)

    def _missing_tax_code(self) -> None:
        vat = self.raw.get("vat")
        hint = f" Nel testo c'è la partita IVA {vat}." if vat else ""
        self.warnings.append(f"Codice fiscale non trovato.{hint}")

    def _names(self) -> None:
        if self.values.get("kind") == "PG":
            self._keep("company_name", self.raw.get("company_name"))
            if any(name in self.raw for name in PERSON_ONLY):
                self.warnings.append(
                    "Il codice fiscale è di una società: ignorati i dati di persona fisica."
                )
            return
        self._keep("last_name", self.raw.get("last_name"))
        self._keep("first_name", self.raw.get("first_name"))
        self._keep("birth_place", self.raw.get("birth_place"))
        full_name = self.raw.get("full_name") or self.raw.get("company_name")
        if full_name and "last_name" not in self.raw:
            self._split(full_name)
        self._check_names()

    def _split(self, full_name: str) -> None:
        """Surname and name, only when the tax code proves where one ends."""
        split = split_person(_plain(full_name), str(self.values.get("tax_code", "")))
        if split is None:
            self.warnings.append(f"«{full_name}»: separare a mano cognome e nome.")
            return
        words = full_name.split()
        cut = len(split[0].split())
        self._keep("last_name", " ".join(words[:cut]))
        self._keep("first_name", " ".join(words[cut:]))

    def _check_names(self) -> None:
        names = [_plain(str(self.values.get(name, ""))) for name in ("last_name", "first_name")]
        code = self.values.get("tax_code")
        if not code or not all(names):
            return
        initials = split_person(
            f"{names[0].replace(' ', '')} {names[1].replace(' ', '')}", str(code)
        )
        if initials is None:
            self.warnings.append("Cognome e nome non corrispondono al codice fiscale: controllare.")

    def _dates(self) -> None:
        birth = self._date("birth_date") if self.values.get("kind") != "PG" else None
        if birth is not None:
            self.values["birth_date"] = birth
            code = str(self.values.get("tax_code", ""))
            if code and not _birth_matches(code, birth):
                self.warnings.append(
                    "La data di nascita non corrisponde al codice fiscale: controllare."
                )
        if self._date("death_date") is not None:
            self.values["deceased"] = True
            self.warnings.append("Risulta una data di decesso: la persona è segnata deceduta.")

    def _date(self, name: str) -> date | None:
        raw = self.raw.get(name)
        parsed = _parse_date(raw) if raw else None
        if raw and parsed is None:
            self.warnings.append(f"«{raw}» non è una {NAMES[name]} valida.")
        return parsed

    def _place(self, places: list[dict[str, str]]) -> None:
        found = [place for place in places if place]
        if not found:
            self.warnings.append("Indirizzo non trovato.")
            return
        place = found[0]
        if any(other != place for other in found[1:]):
            self.warnings.append("Più indirizzi nel testo: tenuto il primo.")
        self._keep("address", place.get("address"))
        self._keep("city", place.get("city"))
        self._code(place, "cap", r"\d{5}", "CAP")
        self._code(place, "province", r"[A-Z]{2}", "sigla di provincia")
        missing = [NAMES[name] for name in ("address", "cap", "city") if name not in self.values]
        if missing:
            self.warnings.append(f"Indirizzo incompleto, manca: {', '.join(missing)}.")

    def _code(self, place: dict[str, str], name: str, pattern: str, title: str) -> None:
        raw = place.get(name)
        value = (raw or "").strip("() ").upper()
        if re.fullmatch(pattern, value):
            self.values[name] = value
        elif raw:
            self.warnings.append(f"«{raw}» non è un valore valido per {title}.")


def parse_puntofisco(text: str) -> PuntoFiscoResult:
    reader = _Reader()
    reader.read(text)
    certain = _Certain(reader, text)
    return PuntoFiscoResult(
        fields=ContactInput(**certain.values), warnings=list(dict.fromkeys(certain.warnings))
    )
