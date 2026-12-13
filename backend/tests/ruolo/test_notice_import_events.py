"""Distinte, act PDFs and postcards of the 2023 acts: exact links, the rest to review."""

from __future__ import annotations

from datetime import datetime
from io import BytesIO
from types import SimpleNamespace
from uuid import uuid4

import pytest
from openpyxl import Workbook
from sqlalchemy import func, select

from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeAudit,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
)
from app.modules.ruolo.services import notice_import_files as files
from app.modules.ruolo.services import notice_import_shipments as parser
from app.modules.ruolo.services.notice_import_names import same_person
from app.services.nas_connector import NasConnectorError

from .test_notice_import import URL, confirm
from .test_notice_import import api_engine as api_engine
from .test_notice_import_atti import act, atti_csv
from .test_notice_import_atti import preview as preview_acts
from .test_notice_register_api import _headers
from .test_notice_register_api import api as api

CODE = "201774450773"
REASON = {"confirmed": True, "reason": "Controllo sul documento"}
PDF = b"%PDF-1.4"


def letter(number="2023_0001", name="ROSSI MARIO", code="20177445077-3", **extra):
    return [
        1,
        number,
        name,
        "VIA A 1",
        "09098",
        "TERRALBA",
        "OR",
        None,
        *extra.get("cells", [code]),
    ]


def distinta(*rows, title="06112023", headers=parser.HEADERS):
    book = Workbook()
    page = book.active
    page.title = title
    for row in ([None, None, "DISTINTA ANALITICA ITALIA"], headers, *rows):
        page.append(row)
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


def upload(api, content, **kwargs):
    return api.client.post(
        f"{URL}/atti-2023/invii", files={"file": ("distinte.xlsx", content)}, **kwargs
    )


def imported(api, response):
    assert response.status_code == 201, response.text
    result = confirm(api, response.json())
    assert result.status_code == 200, result.text
    return result.json()


def import_acts(api, *rows):
    return imported(api, preview_acts(api, atti_csv(*rows or (act(),))))


def rows(api, batch, **params):
    return api.client.get(f"{URL}/{batch['id']}/righe", params=params).json()["items"]


def decide(api, batch, row, **data):
    body = {**REASON, "fingerprint": row["fingerprint"], "decision": "associate", **data}
    return api.client.post(f"{URL}/{batch['id']}/righe/{row['id']}/abbinamento", json=body)


def retry(api, batch):
    return api.client.post(f"{URL}/{batch['id']}/abbinamenti", json=REASON)


@pytest.fixture
def nas(monkeypatch):
    """In-memory folders; paths follow the configured archive share."""
    state = SimpleNamespace(acts=[], cards=[], content=PDF, commands=[], read=[], closed=0)

    class Client:
        def run_command(self, command):
            state.commands.append(command)
            cards = files.CARDS_FOLDER in command
            names = state.cards if cards else state.acts
            return "\n".join(f"{len(PDF)}|1700000000|/nas/{name}" for name in names)

        def download_file(self, path):
            state.read.append(path)
            if state.content is None:
                raise NasConnectorError("offline")
            return state.content

        def close(self):
            state.closed += 1

    monkeypatch.setattr(files, "get_nas_client", Client)
    monkeypatch.setattr(files.settings, "utenze_nas_archive_root", "/nas/Settore/ARCHIVIO")
    return state


def scan(api, **kwargs):
    return api.client.post(f"{URL}/atti-2023/file", **kwargs)


@pytest.mark.parametrize(
    ("first", "second", "expected"),
    [
        ("ROSSI MARIO", "Rossi Mario Eredi", True),
        ("PAVCIC PIER PAOLO", "PAVCIC PIERPAOLO", True),
        ("DESSI' NICOLÒ", "DESSI NICOLO", True),
        ("CONSORZIO", "CONSORZIO ALFA", True),
        ("ROSSI MARIO", "ROSSI PAOLO", False),
        ("SANNA PIETRO", "SANNIA PIETRO", False),
        (None, "ROSSI MARIO", False),
        ("ROSSI MARIO", "- 1", False),
    ],
)
def test_names_match_only_when_certain(first, second, expected):
    assert same_person(first, second) is expected


def test_shipments_are_normalized_and_exclusions_counted():
    parsed, summary = parser.parse_shipments(
        distinta(
            letter(),
            letter("2023_519", cells=["201774450784", "20177445078-4"]),
            letter(code=None),
            letter("MANCA"),
            letter(None),
            [None, None, None],
        )
    )
    first, second, third = parsed
    assert first["source_key"] == f"2023_0001:{CODE}"
    assert first["payload"]["shipped_on"] == "2023-11-06"
    assert first["anomalies"] == []
    assert second["payload"]["act_number"] == "2023_0519"
    assert second["anomalies"] == ["numero_atto_normalizzato"]
    assert third["source_key"] == "2023_0001:06112023:ROSSI MARIO"
    assert third["anomalies"] == ["raccomandata_senza_numero"]
    assert summary["ignored_reasons"] == {"numero_non_standard": 1, "senza_numero": 1}


def test_invalid_shipment_files_are_rejected(monkeypatch):
    for content, message in (
        (b"no", "non valida"),
        (distinta(letter(), title="Foglio1"), "senza data"),
        (distinta(letter(), headers=["N."]), "non riconosciuto"),
        (distinta(), "vuote"),
    ):
        with pytest.raises(ValueError, match=message):
            parser.parse_shipments(content)
    monkeypatch.setattr(parser, "MAX_ROWS", 0)
    with pytest.raises(ValueError, match="10000"):
        parser.parse_shipments(distinta(letter()))


def test_shipments_become_attempts_without_touching_the_notification(api):
    import_acts(api)
    batch = imported(api, upload(api, distinta(letter())))
    assert batch["summary"]["outcomes"] == {"imported": 1}
    with api.session() as db:
        attempt = db.scalar(select(NoticeAttempt))
        assert (attempt.channel, attempt.tracking_code) == ("raccomandata", CODE)
        assert attempt.sent_at.date() == datetime(2023, 11, 6).date()
        evidence = db.scalar(
            select(NoticeEvidence).where(NoticeEvidence.kind == "spedizione_da_distinta")
        )
        assert evidence.attempt_id == attempt.id
        assert db.scalar(select(NoticeNotification.state)) == "da_verificare"
        document = db.scalar(select(NoticeDocument))
        audit = db.scalar(select(NoticeAudit).where(NoticeAudit.action == "import_event"))
        assert document.version == audit.version == 2
    # The same letters in another file are duplicates; a changed row is a conflict.
    again = upload(api, distinta(letter(), letter("2023_0002"))).json()
    assert again["summary"]["outcomes"] == {"duplicate": 1, "review": 1}
    changed = letter()
    changed[3] = "VIA NUOVA 2"
    conflict = imported(api, upload(api, distinta(changed)))
    assert conflict["summary"]["outcomes"] == {"conflict": 1}
    assert rows(api, conflict)[0]["document_id"] == str(document.id)


def test_doubtful_shipments_wait_for_the_operator(api):
    import_acts(api)
    batch = imported(
        api,
        upload(
            api,
            distinta(
                letter(),
                letter(name="ROSSI PAOLO", code="201774450784"),
                letter("2023_0009", code="201774450795"),
                letter(name="MARIO ROSSI", cells=[CODE]),
                letter("2023_0001", name="ROSSI MARIO EREDI", cells=[CODE, "x"]),
            ),
        ),
    )
    assert batch["summary"]["outcomes"] == {"imported": 1, "review": 2, "conflict": 2}
    assert batch["summary"]["anomalies"] == {
        "destinatario_diverso_dall_atto": 1,
        "atto_non_trovato": 1,
    }
    heir, missing = rows(api, batch, review="open")[:2]
    saved = decide(api, batch, heir, act_number="2023_0001")
    assert saved.status_code == 200, saved.text
    assert saved.json()["resolution"]["decision"] == "associate"
    assert decide(api, batch, heir, act_number="2023_0001").status_code == 409
    assert decide(api, batch, missing, act_number="2023_0009").status_code == 404
    assert decide(api, batch, missing).status_code == 422
    discarded = decide(api, batch, missing, decision="discard").json()
    assert (discarded["resolution"]["document_id"], discarded["document_id"]) == (None, None)
    with api.session() as db:
        assert db.scalar(select(func.count()).select_from(NoticeAttempt)) == 2


def test_a_letter_already_registered_is_never_moved(api):
    import_acts(api, act(), act("2023_0002"))
    imported(api, upload(api, distinta(letter())))
    batch = imported(api, upload(api, distinta(letter("2023_0002"))))
    (row,) = rows(api, batch)
    assert row["anomalies"] == ["raccomandata_gia_registrata"]
    assert decide(api, batch, row, act_number="2023_0002").status_code == 409


def test_open_rows_are_matched_after_the_missing_acts(api):
    import_acts(api)
    batch = imported(api, upload(api, distinta(letter(), letter("2023_0002", code="201774450784"))))
    assert batch["summary"]["outcomes"] == {"imported": 1, "review": 1}
    import_acts(api, act("2023_0002"))
    result = retry(api, batch)
    assert result.status_code == 200, result.text
    assert result.json()["summary"]["outcomes"] == {"imported": 2}
    assert result.json()["summary"]["anomalies"] == {}


def test_matching_is_limited_to_confirmed_event_batches(api):
    acts = import_acts(api)
    assert retry(api, acts).status_code == 409
    pending = upload(api, distinta(letter("2023_0009"))).json()
    (row,) = rows(api, pending)
    assert decide(api, pending, row, act_number="2023_0001").status_code == 409
    confirm(api, pending)
    assert decide(api, pending, {**row, "id": str(uuid4())}, decision="discard").status_code == 404


def test_files_are_linked_by_number_and_name(api, nas):
    import_acts(api)
    imported(api, upload(api, distinta(letter())))
    nas.acts = ["1_AD.pdf", "0001.pdf", "0001 - Copia.pdf"]
    nas.cards = [
        "20177445077-3_ROSSI_MARIO .pdf",
        "201774450779_ROSSI_MARIO.pdf",
        "20177445077-3_VERDI_ANNA.pdf",
        "61959521623-8_BUSIA_GIOVANNI.pdf",
        "indice.pdf",
    ]
    response = scan(api)
    batch = imported(api, response)
    assert "'/nas/Settore/SCANSIONI CARTOLINE'" in nas.commands[1]
    assert batch["summary"]["outcomes"] == {"imported": 3, "review": 3}
    assert batch["summary"]["ignored_reasons"] == {"cartolina_di_altri_invii": 2}
    assert batch["summary"]["anomalies"] == {
        "piu_pdf_per_atto": 2,
        "piu_cartoline_per_raccomandata": 2,
        "atto_non_trovato": 1,
        "raccomandata_non_trovata": 1,
        "destinatario_diverso_dalla_raccomandata": 1,
    }
    items = rows(api, batch)
    wrong_digit = next(row for row in items if "201774450779" in row["source_key"])
    assert wrong_digit["payload"]["suggestions"] == [
        {"act_number": "2023_0001", "name": "ROSSI MARIO", "tracking_code": CODE}
    ]
    saved = decide(api, batch, wrong_digit, act_number="2023_0001")
    assert saved.status_code == 200, saved.text
    copy = next(row for row in items if "Copia" in row["source_key"])
    assert decide(api, batch, copy, act_number="2023_0001").status_code == 200
    with api.session() as db:
        attempt = db.scalar(select(NoticeAttempt.id))
        query = select(NoticeEvidence.attempt_id).where(NoticeEvidence.kind == "cartolina_ar")
        assert db.scalars(query).all() == [attempt, attempt]
        assert db.scalar(select(NoticeNotification.state)) == "da_verificare"
    assert nas.closed == 1


def test_pdf_is_read_from_the_configured_folder_only(api, nas):
    import_acts(api)
    imported(api, upload(api, distinta(letter())))
    nas.acts = ["0001.pdf"]
    batch = imported(api, scan(api))
    (row,) = rows(api, batch)
    row_url = f"{URL}/{batch['id']}/righe/{row['id']}/file"
    opened = api.client.get(row_url)
    assert (opened.status_code, opened.content) == (200, PDF)
    assert opened.headers["content-type"] == "application/pdf"
    assert nas.read == [f"/nas/Settore/{files.ACTS_FOLDER}/0001.pdf"]
    register = URL.removesuffix("/importazioni")
    document = f"{register}/{row['document_id']}/evidenze"
    events = {item["kind"]: item for item in api.client.get(document).json()["items"]}
    assert api.client.get(f"{document}/{events['atto_pdf']['id']}/file").content == PDF
    other = events["spedizione_da_distinta"]["id"]
    assert api.client.get(f"{document}/{other}/file").status_code == 404
    wrong = f"{register}/{uuid4()}/evidenze/{events['atto_pdf']['id']}/file"
    assert api.client.get(wrong).status_code == 404
    assert api.client.get(f"{URL}/{batch['id']}/righe/{uuid4()}/file").status_code == 404
    nas.content = b"%PDF-1.4 sostituito"
    assert api.client.get(row_url).status_code == 409
    nas.content = None
    assert api.client.get(row_url).status_code == 502


def test_scan_needs_shipments_files_and_an_editor(api, nas, monkeypatch):
    assert scan(api, headers=_headers(2)).status_code == 403
    assert upload(api, distinta(letter()), headers=_headers(2)).status_code == 403
    assert scan(api).status_code == 422
    import_acts(api)
    imported(api, upload(api, distinta(letter())))
    monkeypatch.setattr(files.settings, "ruolo_cartoline_nas_path", "/altro/CARTOLINE/")
    assert scan(api).status_code == 422
    assert "/altro/CARTOLINE " in nas.commands[-1]

    def offline():
        raise NasConnectorError("offline")

    monkeypatch.setattr(files, "get_nas_client", offline)
    assert scan(api).status_code == 502


def test_unnumbered_letter_is_kept_and_its_variant_is_decided_by_the_operator(api):
    import_acts(api)
    imported(api, upload(api, distinta(letter(code=None))))
    with api.session() as db:
        assert db.scalar(select(NoticeAttempt.tracking_code)) is None
        version = db.scalar(select(NoticeDocument.version))
    changed = letter(code=None)
    changed[3] = "VIA NUOVA 2"
    batch = imported(api, upload(api, distinta(changed)))
    (row,) = rows(api, batch)
    data = {
        "decision": "keep_existing",
        "document_id": row["document_id"],
        "fingerprint": row["fingerprint"],
        "confirmed": True,
    }
    response = api.client.post(
        f"{URL}/{batch['id']}/righe/{row['id']}/risoluzione",
        json={"expected_version": version, "reason": "Stessa spedizione", "data": data},
    )
    assert response.status_code == 200, response.text
