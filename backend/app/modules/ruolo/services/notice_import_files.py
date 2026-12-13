"""Read-only index of the scanned 2023 acts and postcards kept on the NAS.

Files stay where they are: GAIA stores name, size and date, and reads the PDF
on request from the configured folders only.
"""

import re
import shlex
from collections import Counter
from datetime import UTC, datetime
from pathlib import PurePosixPath

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.ruolo.notice_register_models import NoticeEvidence
from app.modules.ruolo.services.notice_import_events import (
    ACT_FILE,
    CARD_FILE,
    FILES_SOURCE,
    SHIPMENTS_SOURCE,
)
from app.modules.ruolo.services.notice_import_excel import MAX_ROWS, digest, json_bytes
from app.modules.ruolo.services.notice_import_names import same_person
from app.modules.ruolo.services.notice_register import RegisterConflict, RegisterNotFound
from app.services.nas_connector import get_nas_client

FILES_PARSER_VERSION = "atti-2023-file-v1"
MAX_SUGGESTIONS = 5
ACTS_FOLDER = (
    "TRIBUTI/Ruoli Tributi/SOLLECITI ATTO_2023_R2018_2019_2020_OTTOBRE2023/"
    "Atto_2023/ATTI_PDF_STAMPATI"
)
CARDS_FOLDER = "SCANSIONI CARTOLINE"
_CARD_NAME = re.compile(r"\s*(\d+)(?:[-_](\d))?[_\s]+(.*)\.pdf", re.IGNORECASE)
_ACT_NAME = re.compile(r"(\d{1,4})(?:_?(?:AD|A|D))?\.pdf", re.IGNORECASE)


def _root(kind: str) -> str:
    configured, folder = {
        ACT_FILE: (settings.ruolo_atti_2023_nas_path, ACTS_FOLDER),
        CARD_FILE: (settings.ruolo_cartoline_nas_path, CARDS_FOLDER),
    }[kind]
    archive = settings.utenze_nas_archive_root or settings.anagrafica_nas_archive_root
    return (configured or str(PurePosixPath(archive).parent / folder)).rstrip("/")


def _listing(client, kind: str) -> list[dict]:
    root = shlex.quote(_root(kind))
    output = client.run_command(
        f"find {root} -mindepth 1 -maxdepth 1 -type f -iname '*.pdf' "
        "-exec stat -c '%s|%Y|%n' {} +"
    )
    files = []
    for line in output.splitlines():
        size, modified, path = line.split("|", 2)
        files.append(
            {
                "kind": kind,
                "name": path.rsplit("/", 1)[-1],
                "size": int(size),
                "modified_at": datetime.fromtimestamp(int(modified), UTC).isoformat(),
            }
        )
    return sorted(files, key=lambda item: item["name"])


def _shipments(db: Session) -> list[dict]:
    """Letters already on a 2023 act, as (act, name, code) for prefixes and suggestions."""
    query = select(NoticeEvidence.original_json).where(
        NoticeEvidence.source_system == SHIPMENTS_SOURCE
    )
    return [
        {key: payload[key] for key in ("act_number", "name", "tracking_code")}
        for payload in db.scalars(query)
    ]


def _row(file: dict, **payload) -> dict:
    return {
        "source_key": f"{file['kind']}:{file['name']}"[:200],
        "fingerprint": digest(json_bytes(file)),
        "payload": {
            "document_number": file["name"],
            "tax_code": None,
            "positions": [],
            "sheet": "NAS",
            "file": file,
            "original": file,
            **payload,
        },
        "anomalies": [],
    }


def _act_row(file: dict) -> dict:
    match = _ACT_NAME.fullmatch(file["name"].strip())
    number = f"2023_{match[1].zfill(4)}" if match else None
    return _row(file, act_number=number, name=None, tracking_code=None, suggestions=[])


def _suggestions(tracking: str, name: str, shipments: list[dict]) -> list[dict]:
    # The first 11 digits identify the letter: a typed check digit is often wrong.
    by_code = [item for item in shipments if (item["tracking_code"] or "")[:11] == tracking[:11]]
    by_name = [item for item in shipments if same_person(name, item["name"])]
    unique = {(item["act_number"], item["name"]): item for item in [*by_code, *by_name]}
    return list(unique.values())[:MAX_SUGGESTIONS]


def _card_row(file: dict, shipments: list[dict], known: dict, prefixes: set[str]) -> dict | None:
    match = _CARD_NAME.fullmatch(file["name"])
    tracking = f"{match[1]}{match[2] or ''}" if match else ""
    if tracking[:4] not in prefixes:
        return None
    name = match[3].replace("_", " ").strip()
    exact = same_person(name, known.get(tracking))
    suggestions = [] if exact else _suggestions(tracking, name, shipments)
    return _row(file, act_number=None, name=name, tracking_code=tracking, suggestions=suggestions)


def _flag_repeated(rows: list[dict]) -> None:
    for field, anomaly in (
        ("act_number", "piu_pdf_per_atto"),
        ("tracking_code", "piu_cartoline_per_raccomandata"),
    ):
        counts = Counter(row["payload"][field] for row in rows)
        for row in rows:
            value = row["payload"][field]
            if value and counts[value] > 1:
                row["anomalies"].append(anomaly)


def scan_files(db: Session) -> tuple[bytes, list[dict], dict]:
    shipments = _shipments(db)
    if not shipments:
        raise ValueError("Importare e confermare prima le distinte di spedizione")
    client = get_nas_client()
    try:
        acts, cards = _listing(client, ACT_FILE), _listing(client, CARD_FILE)
    finally:
        client.close()
    known = {item["tracking_code"]: item["name"] for item in shipments if item["tracking_code"]}
    prefixes = {tracking[:4] for tracking in known}
    found = [_card_row(file, shipments, known, prefixes) for file in cards]
    rows = [*map(_act_row, acts), *(row for row in found if row is not None)]
    if not rows or len(rows) > MAX_ROWS:
        raise ValueError("Nessun PDF nelle cartelle NAS o oltre il limite di 10000")
    _flag_repeated(rows)
    for number, row in enumerate(rows, 1):
        row["row_number"] = number
    ignored = found.count(None)
    return (
        json_bytes([row["payload"]["file"] for row in rows]),
        rows,
        {
            "rows": len(rows),
            "ignored_non_operational": ignored,
            "ignored_reasons": {"cartolina_di_altri_invii": ignored},
            "anomalies": {},
        },
    )


def read_file(source_system: str, payload: dict) -> tuple[str, bytes]:
    """Return a file indexed by the server; the folder never comes from stored data."""
    file = payload.get("file")
    if source_system != FILES_SOURCE or not file or "/" in file["name"]:
        raise RegisterNotFound("Nessun PDF collegato")
    client = get_nas_client()
    try:
        content = client.download_file(f"{_root(file['kind'])}/{file['name']}")
    finally:
        client.close()
    if len(content) != file["size"] or not content.startswith(b"%PDF"):
        raise RegisterConflict("Il PDF sul NAS e cambiato dopo l'importazione")
    return file["name"], content
