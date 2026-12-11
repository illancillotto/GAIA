"""Maps and area details supplied by the office, matched to payers.

Uploaded documents are untrusted data: GAIA only reads tax codes from their text
and never follows anything written in them. A detail is matched by the tax code
it prints; a map by the file name it shares with a detail. Anything else waits
for a manual assignment.

Maps and details are the same every year: a file is uploaded once and goes with
the notices of every year. `year` only records where it was uploaded from.
"""

import io
import re
import unicodedata
from hashlib import sha256
from uuid import UUID
from zipfile import BadZipFile, ZipFile

from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import reduction
from app.modules.ruolo.scarichi.common import Conflict, audit, fields, lock_year, require
from app.modules.ruolo.scarichi.models import (
    ScarichiAttachment,
    ScarichiNoticeAttachment,
    ScarichiPayer,
)

# The notice calls the map "Allegato 1" and the detail "Allegato 2".
KINDS = ("map", "detail", "other")
MAX_FILE_BYTES = 100 * 1024 * 1024
MAX_PAGES = 200
_DETAIL = re.compile(r"[_\s-]*dettaglio[_\s-]*aree.*$", re.IGNORECASE)
_REVISION = re.compile(r"[_\s-]+r\d+$", re.IGNORECASE)
_TAX_CODE = re.compile(r"\b(\d{11}|[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z])\b")
LISTED = (
    "id",
    "year",
    "tax_code",
    "kind",
    "filename",
    "source_archive",
    "sha256",
    "size",
    "pages",
    "match_method",
    "match_note",
    "superseded_by",
    "created_at",
)


def _key(name: str) -> str:
    """Comparable file stem: accents, case, spaces and underscores do not matter."""
    stem = re.sub(r"\.(pdf|zip)$", "", name.rsplit("/", 1)[-1], flags=re.IGNORECASE)
    stem = _REVISION.sub("", _DETAIL.sub("", stem))
    ascii_stem = unicodedata.normalize("NFKD", stem).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "", ascii_stem.lower())


def _text(reader: PdfReader, name: str) -> str:
    """Only details carry text worth reading; a heavy map may refuse extraction."""
    parts = []
    for page in reader.pages[:20]:
        try:
            parts.append(page.extract_text() or "")
        except Exception:  # a map without readable text is still a map
            return "\n".join(parts)
    return "\n".join(parts)


def _pdf(content: bytes, name: str) -> tuple[int, str]:
    if not content.startswith(b"%PDF-"):
        raise Conflict(f"{name}: non è un PDF")
    if len(content) > MAX_FILE_BYTES:
        raise Conflict(f"{name}: oltre 100 MB")
    try:
        reader = PdfReader(io.BytesIO(content))
        encrypted = reader.is_encrypted
        pages = 0 if encrypted else len(reader.pages)
    except Exception as exc:
        raise Conflict(f"{name}: PDF illeggibile") from exc
    if encrypted:
        raise Conflict(f"{name}: PDF cifrato")
    if not 1 <= pages <= MAX_PAGES:
        raise Conflict(f"{name}: PDF vuoto o oltre {MAX_PAGES} pagine")
    return pages, _text(reader, name)


def _files(name: str, content: bytes) -> list[tuple[str, bytes, str | None]]:
    """(file name, bytes, archive name): files inside a ZIP remember where they came from."""
    if not name.lower().endswith(".zip"):
        return [(name, content, None)]
    try:
        bundle = ZipFile(io.BytesIO(content))
    except BadZipFile as exc:
        raise Conflict(f"{name}: ZIP illeggibile") from exc
    members = [
        info
        for info in bundle.infolist()
        if not info.is_dir()
        and info.filename.lower().endswith(".pdf")
        and not info.filename.rsplit("/", 1)[-1].startswith(".")
    ]
    if sum(info.file_size for info in members) > 10 * MAX_FILE_BYTES:
        raise Conflict(f"{name}: contenuto troppo grande")
    return [
        (info.filename.rsplit("/", 1)[-1], bundle.read(info), name.rsplit("/", 1)[-1][:255])
        for info in members
    ]


def _kind(name: str, text: str) -> str:
    if _DETAIL.search(re.sub(r"\.pdf$", "", name, flags=re.IGNORECASE)) or (
        "dettaglio aree" in text.lower()
    ):
        return "detail"
    return "map"


def _payers(db: Session, year: int) -> dict[str, ScarichiPayer]:
    rows = db.scalars(select(ScarichiPayer).where(ScarichiPayer.year == year))
    return {row.tax_code.upper(): row for row in rows}


def _codes(text: str, payers: dict) -> set[str]:
    """Payers named in the text, also when a narrow cell breaks a personal code on two lines."""
    joined = "".join(text.split())
    broken = {code for code in payers if len(code) == 16 and code in joined}
    return broken | {code for code in _TAX_CODE.findall(text) if code in payers}


def _detail_match(text: str, payers: dict) -> tuple[str | None, str | None]:
    found = _codes(text.upper(), payers)
    if len(found) == 1:
        return found.pop(), None
    if found:
        return None, "Più codici fiscali nel dettaglio: assegnare a mano"
    return None, "Nessun codice fiscale riconosciuto nel testo"


def _reused(row: ScarichiAttachment) -> ScarichiAttachment:
    """A withdrawn or replaced file uploaded again is back in use, to be matched anew."""
    if row.superseded_by is not None:
        row.superseded_by = row.tax_code = None
        row.match_method = row.match_note = None
    return row


def _store(db, year, member, pages, kind, actor_id) -> ScarichiAttachment:
    name, content, archive = member
    digest = sha256(content).hexdigest()
    existing = db.scalar(select(ScarichiAttachment).where(ScarichiAttachment.sha256 == digest))
    if existing is not None:
        return _reused(existing)
    row = ScarichiAttachment(
        year=year,
        kind=kind,
        filename=name[:255],
        source_archive=archive,
        content=content,
        sha256=digest,
        size=len(content),
        pages=pages,
        actor_id=actor_id,
    )
    db.add(row)
    db.flush()
    return row


def _assign(db, row, tax_code, method, note):
    """Attach to a payer, superseding the previous active file of the same kind and name."""
    # A final notice keeps the files frozen with it, superseded or not.
    row.tax_code, row.match_method, row.match_note = tax_code, method, note
    if tax_code is None:
        return
    for old in db.scalars(
        select(ScarichiAttachment).where(
            ScarichiAttachment.tax_code == tax_code,
            ScarichiAttachment.kind == row.kind,
            ScarichiAttachment.superseded_by.is_(None),
            ScarichiAttachment.id != row.id,
        )
    ):
        if _key(old.filename) == _key(row.filename):
            old.superseded_by = row.id


def _frozen(db: Session, attachment_id: UUID) -> bool:
    return (
        db.scalar(
            select(ScarichiNoticeAttachment.notice_id)
            .where(ScarichiNoticeAttachment.attachment_id == attachment_id)
            .limit(1)
        )
        is not None
    )


def _readable(name: str, content: bytes) -> tuple[list, list[dict]]:
    """PDFs of one uploaded file (a ZIP may hold many) with their text, and the refusals."""
    try:
        members = _files(name, content)
    except Conflict as exc:
        return [], [{"filename": name, "error": str(exc)}]
    readable, errors = [], []
    for member in members:
        try:
            readable.append((member, *_pdf(member[1], member[0])))
        except Conflict as exc:
            errors.append({"filename": member[0], "error": str(exc)})
    return readable, errors


def upload(db: Session, year: int, files: list[tuple[str, bytes]], actor_id: int) -> dict:
    """Store every PDF, then match details by tax code and maps by shared name."""
    lock_year(db, year)
    payers = _payers(db, year)
    stored, results = [], []
    for name, content in files:
        readable, errors = _readable(name, content)
        results.extend(errors)
        for member, pages, text in readable:
            row = _store(db, year, member, pages, _kind(member[0], text), actor_id)
            stored.append((row, text))
    for row, text in stored:
        if row.kind == "detail" and row.match_method != "manual":
            tax_code, note = _detail_match(text, payers)
            _assign(db, row, tax_code, "tax_code" if tax_code else None, note)
    db.flush()
    _pair_maps(db, _waiting(db))
    for row, _text in stored:
        results.append({**describe(row), "error": None})
    audit(db, actor_id, "attachments", f"year:{year}", year=year, after={"files": len(stored)})
    return {"items": results}


def _waiting(db: Session) -> list[ScarichiAttachment]:
    """Active files without a payer: a detail uploaded later can still adopt them."""
    return list(
        db.scalars(
            select(ScarichiAttachment).where(
                ScarichiAttachment.tax_code.is_(None),
                ScarichiAttachment.superseded_by.is_(None),
                ScarichiAttachment.kind != "detail",
            )
        )
    )


def _pair_maps(db: Session, rows: list[ScarichiAttachment]) -> None:
    """Maps and ZIP contents follow the detail with the same name."""
    groups = _known_groups(db)
    for row in rows:
        archive = row.source_archive and _key(row.source_archive)
        tax_code = _group_for(_key(row.filename), groups) or (
            archive and _group_for(archive, groups)
        )
        if row.source_archive and row.kind == "map" and "planimetria" not in row.filename.lower():
            row.kind = "other"
        if tax_code:
            _assign(db, row, tax_code, "filename", None)
        else:
            _assign(db, row, None, None, "Nessun dettaglio aree con lo stesso nome")
    db.flush()


def _known_groups(db: Session) -> dict[str, str]:
    rows = db.scalars(
        select(ScarichiAttachment).where(
            ScarichiAttachment.kind == "detail",
            ScarichiAttachment.tax_code.is_not(None),
            ScarichiAttachment.superseded_by.is_(None),
        )
    )
    return {_key(row.filename): row.tax_code for row in rows}


def _group_for(key: str, groups: dict[str, str]) -> str | None:
    """Exact stem, or the longest detail stem the map name starts with (e.g. split maps)."""
    if key in groups:
        return groups[key]
    prefixes = sorted((stem for stem in groups if stem and key.startswith(stem)), key=len)
    candidates = {groups[stem] for stem in prefixes[-1:]}
    return candidates.pop() if len(candidates) == 1 else None


def describe(row: ScarichiAttachment) -> dict:
    return fields(row, *LISTED)


def listing(db: Session, *, active_only: bool = True) -> dict:
    query = select(ScarichiAttachment)
    if active_only:
        query = query.where(ScarichiAttachment.superseded_by.is_(None))
    query = query.order_by(
        ScarichiAttachment.tax_code, ScarichiAttachment.kind, ScarichiAttachment.filename
    )
    return {"items": [describe(row) for row in db.scalars(query)]}


def _editable(db: Session, attachment_id: UUID) -> ScarichiAttachment:
    """The file belongs to every year: the closure of the one it came from does not matter."""
    row = require(db, ScarichiAttachment, attachment_id, "Allegato")
    lock_year(db, row.year, editable=False)
    if _frozen(db, row.id):
        raise Conflict("Allegato già congelato in un avviso definitivo")
    return row


def assign(
    db: Session, attachment_id: UUID, tax_code: str | None, kind: str, actor_id: int
) -> dict:
    row = _editable(db, attachment_id)
    code = tax_code.strip().upper() if tax_code else None
    payer = select(ScarichiPayer.tax_code).where(ScarichiPayer.tax_code == code).limit(1)
    if code and db.scalar(payer) is None:
        raise Conflict(f"{code}: contribuente non presente in nessuna annualità")
    before = describe(row)
    row.kind = kind
    _assign(db, row, code, "manual" if code else None, None)
    db.flush()
    if kind == "detail" and code:
        _pair_maps(db, _waiting(db))
    audit(
        db,
        actor_id,
        "attachment",
        f"attachment:{row.id}",
        year=row.year,
        before=before,
        after=describe(row),
    )
    db.flush()
    return describe(row)


def withdraw(db: Session, attachment_id: UUID, actor_id: int) -> dict:
    """Leaves the row (and its hash) in place but out of every future notice."""
    row = _editable(db, attachment_id)
    row.superseded_by = row.id
    audit(db, actor_id, "attachment_withdrawn", f"attachment:{row.id}", year=row.year)
    db.flush()
    return describe(row)


def content(db: Session, attachment_id: UUID) -> ScarichiAttachment:
    return require(db, ScarichiAttachment, attachment_id, "Allegato")


def active_for(db: Session, tax_code: str) -> list[ScarichiAttachment]:
    """Maps first, then the detail, then other files: the order of the PEC attachments."""
    order = {kind: index for index, kind in enumerate(KINDS)}
    rows = db.scalars(
        select(ScarichiAttachment).where(
            ScarichiAttachment.tax_code == tax_code,
            ScarichiAttachment.superseded_by.is_(None),
        )
    ).all()
    return sorted(rows, key=lambda row: (order[row.kind], row.filename))


def _reduced(db: Session, row: ScarichiAttachment, actor_id: int) -> ScarichiAttachment:
    """Stores the 150 dpi copy and supersedes the original, which stays archived."""
    try:
        smaller = reduction.shrink(row.content)
    except reduction.ReductionUnavailable as exc:
        raise Conflict(f"{exc}: allegati oltre 70 MB non riducibili") from exc
    if len(smaller) >= row.size:
        return row
    copy = _store(
        db, row.year, (row.filename, smaller, row.source_archive), row.pages, row.kind, actor_id
    )
    copy.tax_code, copy.match_method = row.tax_code, row.match_method
    copy.match_note = f"Copia a 150 dpi dell'originale {row.sha256[:12]} ({row.size} byte)"
    row.superseded_by = copy.id
    audit(
        db,
        actor_id,
        "attachment_reduced",
        f"attachment:{row.id}",
        year=row.year,
        before={"sha256": row.sha256, "size": row.size},
        after={"id": str(copy.id), "sha256": copy.sha256, "size": copy.size},
    )
    return copy


def _fit_pec(db: Session, rows: list[ScarichiAttachment], actor_id: int) -> list:
    """Over 70 MB the files of one notice would not fit in a 100 MB PEC: reduce them."""
    if sum(row.size for row in rows) <= reduction.PEC_BUDGET_BYTES:
        return rows
    reduced = [_reduced(db, row, actor_id) for row in rows]
    db.flush()
    return reduced


def freeze(db: Session, notice_id: UUID, tax_code: str, actor_id: int) -> list[dict]:
    rows = _fit_pec(db, active_for(db, tax_code), actor_id)
    for position, row in enumerate(rows, start=1):
        db.add(
            ScarichiNoticeAttachment(notice_id=notice_id, attachment_id=row.id, position=position)
        )
    db.flush()
    return [describe(row) for row in rows]


def frozen(db: Session, notice_id: UUID) -> list[ScarichiAttachment]:
    return list(
        db.scalars(
            select(ScarichiAttachment)
            .join(
                ScarichiNoticeAttachment,
                ScarichiNoticeAttachment.attachment_id == ScarichiAttachment.id,
            )
            .where(ScarichiNoticeAttachment.notice_id == notice_id)
            .order_by(ScarichiNoticeAttachment.position)
        )
    )
