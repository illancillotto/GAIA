from __future__ import annotations

import csv
from io import StringIO
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Uuid, bindparam, delete, func, select, text

from app.modules.ruolo.notice_register_api_schemas import Pagination
from app.modules.ruolo.notice_register_models import (
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
    NoticeRecovery,
)
from app.modules.ruolo.services import notice_eligibility
from app.modules.ruolo.services import notice_import as importer
from app.modules.ruolo.services import notice_import_atti as parser
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson

from .test_notice_import import URL, confirm, workbook
from .test_notice_import import api_engine as api_engine
from .test_notice_register import _avviso
from .test_notice_register_api import _headers
from .test_notice_register_api import api as api

DEBTOR = "RSSMRA80A01H501Z"
HEIR = "BNCLGU80A01H501Y"
REFS = {2018: "120180000000011", 2019: "020190000000022", 2020: "020200000000033"}


def act(number="2023_0001", **columns):
    """One row of the approved layout; keyword names are positions, e.g. c8 for column 8."""
    row = [""] * len(parser.HEADERS)
    defaults = {0: number, 1: "04.12.2023", 3: "D", 4: DEBTOR, 6: "Vivente", 7: "ROSSI MARIO"}
    defaults |= {8: "12/13/2023", 40: "20.00", 41: "1,050.50"}
    defaults |= {21: "1,000.00", 30: "30.50", 39: "0.00", 19: "5%"}
    defaults |= {43: REFS[2018], 44: REFS[2019], 45: REFS[2020]}
    for index, value in (defaults | {int(key[1:]): v for key, v in columns.items()}).items():
        row[index] = value
    return row


def atti_csv(*rows, headers=parser.HEADERS, encoding="latin-1"):
    stream = StringIO()
    csv.writer(stream).writerows([headers, *rows])
    return stream.getvalue().encode(encoding)


def parse_one(*rows):
    parsed, _ = parser.parse_atti(atti_csv(*rows))
    assert len(parsed) == 1
    return parsed[0]


def preview(api, content, **kwargs):
    return api.client.post(
        f"{URL}/atti-2023", files={"file": ("atti.csv", content, "text/csv")}, **kwargs
    )


def test_act_groups_debtor_and_assignees():
    heir = act(c3="A", c4=HEIR.lower(), c6="", c7="BIANCHI NICOLÒ", c8="1/17/2024")
    row = parse_one(heir, act(c6="DECEDUTO", c8="Comp.Giac.", c51="RITIRO", c52="1/20/2024"))
    payload = row["payload"]
    assert (row["row_number"], row["source_key"], payload["tax_code"]) == (3, "2023_0001", DEBTOR)
    assert payload["positions"] == [
        {"source_namespace": "incass", "source_reference": REFS[year], "tax_year": year}
        for year in REFS
    ]
    assert payload["dates"] == {
        "Distinta del": "2023-12-04",
        "Notifica": None,
        "data": "2024-01-20",
    }
    assert payload["motivation"] == "RITIRO"
    first, second = payload["recipients"]
    assert (first["role"], first["tax_code"], first["name"], first["outcome_date"]) == (
        "avente_causa",
        HEIR,
        "BIANCHI NICOLÒ",
        "2024-01-17",
    )
    assert (second["role"], second["outcome"]) == ("debitore", "Comp.Giac.")
    assert payload["amounts"]["totale"] == "1050.50"
    assert payload["amounts"]["years"]["2018"]["totale"] == "1000.00"
    assert payload["amounts"]["years"]["2018"]["maggiorazione_pct"] == "5"
    # Both "Notifica" columns survive in the retained original.
    assert [label for label, _ in payload["original"][0]].count("Notifica") == 2
    assert row["anomalies"] == [
        "notifica_da_verificare",
        "step_da_verificare",
        "debitore_deceduto",
        "aventi_causa_presenti",
        "compiuta_giacenza_da_verificare",
    ]


@pytest.mark.parametrize(
    ("columns", "anomaly"),
    [
        ({"c8": ""}, "esito_assente"),
        ({"c8": "Irreperibile"}, "mancato_recapito"),
        ({"c8": "XX/03/2024"}, "esito_non_interpretabile"),
        ({"c8": "NO"}, "esito_non_interpretabile"),
        ({"c8": "12/1/2023"}, "esito_precedente_alla_distinta"),
        ({"c8": "1/17/3024"}, "esito_non_interpretabile"),
        ({"c1": "---"}, "distinta_assente"),
        ({"c5": "nome@pec.example.test"}, "invio_pec"),
        ({"c48": "ATTO ANNULLATO - NON DOVUTO"}, "atto_annullato_o_sostituito"),
        ({"c48": "2018 pag con boll 2021"}, "pagamento_in_nota"),
        ({"c3": "A"}, "debitore_assente"),
        ({"c3": ""}, "ruolo_destinatario_assente"),
        ({"c4": "0120325095"}, "codice_fiscale_assente_o_non_valido"),
        ({"c43": "2021"}, "riferimento_2018_non_valido"),
        ({"c43": "0", "c44": "---", "c45": ""}, "posizioni_assenti"),
        ({"c41": ""}, "totale_assente"),
        ({"c41": "999.00"}, "totale_non_coerente"),
    ],
)
def test_each_doubt_is_reported(columns, anomaly):
    assert anomaly in parse_one(act(**columns))["anomalies"]
    assert anomaly not in parse_one(act())["anomalies"]


def test_rows_of_one_act_that_disagree_are_never_resolved_silently():
    twice = parse_one(act(), act(c4=HEIR))
    assert twice["payload"]["tax_code"] is None
    assert "debitore_non_univoco" in twice["anomalies"]
    heirs = parse_one(act(c3="A"), act(c3="A", c4=HEIR, c43="---"))
    assert heirs["payload"]["tax_code"] is None
    assert {"debitore_assente", "debitore_non_univoco", "riferimenti_discordanti_fra_righe"} <= set(
        heirs["anomalies"]
    )


def test_excluded_rows_are_counted_by_reason():
    blank = [""] * len(parser.HEADERS)
    content = atti_csv(
        act(), act("MANCA"), act("eliperi"), act("2023_9999"), act(""), blank, encoding="utf-8-sig"
    )
    rows, summary = parser.parse_atti(content)
    assert len(rows) == summary["rows"] == 1
    assert summary["ignored_non_operational"] == 4
    assert summary["ignored_reasons"] == {
        "numero_non_standard": 2,
        "numero_segnaposto": 1,
        "senza_numero": 1,
    }


def test_invalid_files_are_rejected(monkeypatch):
    for content in (
        b"",
        atti_csv(act(), headers=["Atto n."]),
        atti_csv(act()[:5]),
        atti_csv(act("MANCA")),
        atti_csv(act(c7="x" * 200_000)),
    ):
        with pytest.raises(ValueError):
            parser.parse_atti(content)
    with monkeypatch.context() as patch:
        patch.setattr(parser, "MAX_ROWS", 1)
        with pytest.raises(ValueError, match="10000"):
            parser.parse_atti(atti_csv(act()))
    monkeypatch.setattr(parser, "MAX_BYTES", 1)
    with pytest.raises(ValueError, match="12 MiB"):
        parser.parse_atti(atti_csv(act()))


def _subject(api, model, **values):
    identity = uuid4()
    with api.session() as db:
        db.execute(text("INSERT INTO ana_subjects (id) VALUES (:id)").bindparams(_id(identity)))
        db.add(model(subject_id=identity, **values))
        db.commit()
    return str(identity)


def _id(value):
    return bindparam("id", value, type_=Uuid)


def _registry(api):
    """DEBTOR is known once, HEIR twice; 2018 belongs to DEBTOR, 2019 to HEIR, 2020 is missing."""
    subject = _subject(api, AnagraficaPerson, cognome="ROSSI", nome="MARIO", codice_fiscale=DEBTOR)
    _subject(api, AnagraficaPerson, cognome="BIANCHI", nome="LUIGI", codice_fiscale=HEIR)
    _subject(
        api, AnagraficaCompany, ragione_sociale="B", partita_iva="01234567890", codice_fiscale=HEIR
    )
    identities = {}
    with api.session() as db:
        for year, code in ((2018, f" {DEBTOR.lower()} "), (2019, HEIR)):
            avviso = _avviso(db, year=year)
            avviso.codice_cnc = f"01.{REFS[year][:14]}"
            avviso.codice_fiscale_raw = code
            identities[year] = str(avviso.id)
        db.commit()
    return subject, identities


def test_preview_proposes_taxpayer_and_notices_without_linking(api):
    subject, notices = _registry(api)
    content = atti_csv(
        act(), act("2023_0002", c4=HEIR), act("2023_0003", c4="0120325095"), act("2023_0004", c4="")
    )
    response = preview(api, content)
    assert response.status_code == 201, response.text
    batch = response.json()
    assert (batch["source"], batch["parser_version"]) == ("atti_2023", "atti-2023-v1")
    assert batch["summary"]["outcomes"] == {"new": 4}
    assert batch["summary"]["anomalies"]["avviso_2020_non_presente"] == 4
    assert preview(api, content).json()["id"] == batch["id"]
    rows_url = f"{URL}/{batch['id']}/righe"
    first, second, third, _ = api.client.get(rows_url).json()["items"]
    assert first["payload"]["proposed_links"] == {
        "subject_id": subject,
        "notices": [
            {"tax_year": 2018, "avviso_id": notices[2018]},
            {"tax_year": 2019, "avviso_id": notices[2019]},
            {"tax_year": 2020, "avviso_id": None},
        ],
    }
    assert "avviso_2019_altro_codice_fiscale" in first["anomalies"]
    assert "avviso_2018_altro_codice_fiscale" not in first["anomalies"]
    assert second["payload"]["proposed_links"]["subject_id"] is None
    assert "contribuente_non_univoco" in second["anomalies"]
    assert third["payload"]["proposed_links"]["subject_id"] is None
    assert not any(name.startswith("contribuente") for name in third["anomalies"])

    def filtered(anomaly):
        return api.client.get(rows_url, params={"anomaly": anomaly})

    assert filtered("contribuente_non_univoco").json()["total"] == 1
    # A partial code or a wildcard must not match.
    assert filtered("contribuente_non").json()["total"] == 0
    assert filtered("contribuente%").status_code == 422


def test_unknown_taxpayer_is_reported(api):
    batch = preview(api, atti_csv(act())).json()
    assert batch["summary"]["anomalies"]["contribuente_non_trovato"] == 1


def test_confirmation_registers_only_unverified_facts(api):
    _registry(api)
    complete = atti_csv(act())
    assert confirm(api, preview(api, complete).json()).status_code == 200
    with api.session() as db:
        document = db.scalar(select(NoticeDocument))
        assert (document.source_system, document.source_key) == ("atti_2023", "2023_0001")
        assert (document.document_number, document.tax_code) == ("2023_0001", DEBTOR)
        assert set(db.scalars(select(NoticePosition.avviso_id))) == {None}
        assert set(db.scalars(select(NoticeNotification.state))) == {"da_verificare"}
        assert set(db.scalars(select(NoticeRecovery.state))) == {"da_verificare"}
        assert "Atti 2023" in db.scalar(select(NoticeEvidence.reference))
    # A wider file adds the remaining acts: rows already imported move but stay duplicates.
    wider = preview(api, atti_csv(act("2023_0000"), act())).json()
    assert wider["summary"]["outcomes"] == {"new": 1, "duplicate": 1}
    changed = preview(api, atti_csv(act(c8="Rifiutato"))).json()
    assert changed["summary"]["outcomes"] == {"conflict": 1}
    assert confirm(api, changed).json()["summary"]["outcomes"] == {"conflict": 1}
    with api.session() as db:
        assert db.scalar(select(func.count()).select_from(NoticeDocument)) == 1


def test_imported_acts_do_not_block_notices_of_other_years(api):
    assert confirm(api, preview(api, atti_csv(act(c45="---"))).json()).status_code == 200
    with api.session() as db:
        reasons = {}
        for year in (2018, 2020, 2022, 2023):
            avviso = _avviso(db, year=year)
            avviso.codice_fiscale_raw = DEBTOR
            reasons[year] = notice_eligibility._ambiguous_history(db, avviso)
        assert reasons == {2018: True, 2020: False, 2022: False, 2023: False}
        # Any other source keeps the wider veto, and so does an act without references.
        document = db.scalar(select(NoticeDocument))
        document.source_system = "excel_2022_2023"
        db.flush()
        assert notice_eligibility._ambiguous_history(db, avviso)
        document.source_system = "atti_2023"
        db.execute(delete(NoticeRecovery))
        db.execute(delete(NoticePosition))
        db.flush()
        assert notice_eligibility._ambiguous_history(db, avviso)


def test_route_requires_editor_and_the_approved_layout(api):
    content = atti_csv(act())
    assert preview(api, content, headers=_headers(2)).status_code == 403
    assert preview(api, workbook()).status_code == 422
    with api.session() as db:
        assert db.scalar(select(func.count()).select_from(NoticeDocument)) == 0


def test_rows_can_be_listed_without_filters(api):
    batch = preview(api, atti_csv(act(), act("2023_0002"))).json()
    with api.session() as db:
        page = importer.list_imports(db, Pagination(), UUID(batch["id"]))
        assert page["total"] == 2
