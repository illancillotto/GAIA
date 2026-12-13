from __future__ import annotations

from collections.abc import Generator
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatAnomalia, CatParticella
from app.modules.catasto.models.domande_irrigue import (
    CatDomandaIrrigua,
    CatDomandaIrriguaParticella,
)
from app.modules.catasto.services import domande_irrigue as service
from app.modules.catasto.services.domande_irrigue import (
    DIR_ANOMALIA_SUPERFICIE_COLTURA,
    DIR_ANOMALIA_SUPERFICIE_TOTALE,
    persist_capacitas_domande_irrigue_batch,
    scan_domande_irrigue_anomalies,
)

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

_PAYLOAD_KEYS = [
    "tipo",
    "severita",
    "particella_id",
    "utenza_id",
    "anno",
    "descrizione",
    "dati_json",
]
_DATI_KEYS = [
    "group_key",
    "coltura",
    "colture",
    "sup_irrigata_mq",
    "superficie_riferimento_mq",
    "domanda_ids",
    "domanda_particella_ids",
    "domande",
]
_DOMANDA_KEYS = ["id", "numero", "stato", "cco", "com", "fra", "ccs"]
_COLTURA_TEXT = "Superficie irrigata superiore alla superficie catastale per la stessa coltura."
_TOTALE_TEXT = "Superficie irrigata totale superiore alla catastale: verificare sovrapposizione stagionale delle colture."


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


def _domanda(ident: str, *, anno: int = 2026, stato: str | None = "Aperta") -> SimpleNamespace:
    return SimpleNamespace(
        id=ident,
        anno=anno,
        stato=stato,
        domanda_numero=f"n-{ident}",
        cco="000001001",
        com="179",
        fra="16",
        ccs="00000",
    )


def _detail(
    ident: str,
    *,
    particella_id: str | None,
    sup_irr: Any,
    coltura: str | None,
    sup_cat: Any = Decimal("100"),
    utenza_id: str | None = "u1",
) -> SimpleNamespace:
    return SimpleNamespace(
        id=ident,
        particella_id=particella_id,
        utenza_id=utenza_id,
        sup_irr_mq=sup_irr,
        sup_cat_mq=sup_cat,
        coltura=coltura,
        part_com="179",
        foglio="9",
        particella="9",
        sub=None,
    )


def _domanda_entry(domanda: SimpleNamespace) -> dict[str, Any]:
    return {
        "id": domanda.id,
        "numero": domanda.domanda_numero,
        "stato": domanda.stato,
        "cco": "000001001",
        "com": "179",
        "fra": "16",
        "ccs": "00000",
    }


def test_surface_anomaly_payloads_characterizes_types_keys_order_thresholds_and_messages() -> None:
    d1, d2, d3, d4, d5 = (_domanda(f"d{index}") for index in range(1, 6))
    d6, d7, d8 = _domanda("d6"), _domanda("d7"), _domanda("d8")
    d9 = _domanda("d9", anno=2025)
    rows = [
        (
            _detail(
                "r1", particella_id="p1", sup_irr=Decimal("60"), coltura="Mais", utenza_id=None
            ),
            d1,
            None,
        ),
        (
            _detail(
                "r2",
                particella_id="p1",
                sup_irr="50",
                coltura=" MAIS ",
                sup_cat=None,
                utenza_id="u2",
            ),
            d2,
            SimpleNamespace(superficie_mq=Decimal("80")),
        ),
        (_detail("r3", particella_id="p1", sup_irr="30", coltura=None), d3, None),
        (
            _detail("r4", particella_id="p1", sup_irr="500", coltura="Mais"),
            _domanda("d4", stato="Annullata"),
            None,
        ),
        (_detail("r5", particella_id="p1", sup_irr=None, coltura="Mais"), d4, None),
        (_detail("r6", particella_id=None, sup_irr="999", coltura="Mais", sup_cat=None), d5, None),
        (_detail("r7", particella_id="p3", sup_irr="70", coltura="Medica"), d6, None),
        (_detail("r8", particella_id="p3", sup_irr="40", coltura="medica"), d7, None),
        (_detail("r9", particella_id="p4", sup_irr="50", coltura="Mais"), d8, None),
        (_detail("r10", particella_id="p4", sup_irr="50", coltura="Medica"), d8, None),
        (_detail("r11", particella_id="p1", sup_irr="60", coltura="Mais"), d9, None),
    ]

    payloads = service._surface_anomaly_payloads(rows)

    assert [list(payload) for payload in payloads] == [_PAYLOAD_KEYS] * 3
    assert [list(payload["dati_json"]) for payload in payloads] == [_DATI_KEYS] * 3
    assert all(
        list(entry) == _DOMANDA_KEYS
        for payload in payloads
        for entry in payload["dati_json"]["domande"]
    )
    assert payloads == [
        {
            "tipo": DIR_ANOMALIA_SUPERFICIE_COLTURA,
            "severita": "error",
            "particella_id": "p1",
            "utenza_id": "u2",
            "anno": 2026,
            "descrizione": _COLTURA_TEXT,
            "dati_json": {
                "group_key": "2026|p1|mais",
                "coltura": "mais",
                "colture": None,
                "sup_irrigata_mq": "110",
                "superficie_riferimento_mq": "100",
                "domanda_ids": ["d1", "d2"],
                "domanda_particella_ids": ["r1", "r2"],
                "domande": [_domanda_entry(d1), _domanda_entry(d2)],
            },
        },
        {
            "tipo": DIR_ANOMALIA_SUPERFICIE_COLTURA,
            "severita": "error",
            "particella_id": "p3",
            "utenza_id": "u1",
            "anno": 2026,
            "descrizione": _COLTURA_TEXT,
            "dati_json": {
                "group_key": "2026|p3|medica",
                "coltura": "medica",
                "colture": None,
                "sup_irrigata_mq": "110",
                "superficie_riferimento_mq": "100",
                "domanda_ids": ["d6", "d7"],
                "domanda_particella_ids": ["r7", "r8"],
                "domande": [_domanda_entry(d6), _domanda_entry(d7)],
            },
        },
        {
            "tipo": DIR_ANOMALIA_SUPERFICIE_TOTALE,
            "severita": "warning",
            "particella_id": "p1",
            "utenza_id": "u2",
            "anno": 2026,
            "descrizione": _TOTALE_TEXT,
            "dati_json": {
                "group_key": "2026|p1",
                "coltura": None,
                "colture": ["coltura_non_indicata", "mais"],
                "sup_irrigata_mq": "140",
                "superficie_riferimento_mq": "100",
                "domanda_ids": ["d1", "d2", "d3"],
                "domanda_particella_ids": ["r1", "r2", "r3"],
                "domande": [_domanda_entry(d1), _domanda_entry(d2), _domanda_entry(d3)],
            },
        },
    ]


def test_surface_anomaly_payloads_flags_exact_cap_only_when_strictly_greater() -> None:
    rows = [
        (_detail("a", particella_id="p1", sup_irr="60", coltura="Mais"), _domanda("d1"), None),
        (_detail("b", particella_id="p1", sup_irr="40", coltura="Medica"), _domanda("d2"), None),
        (_detail("c", particella_id="p2", sup_irr="100", coltura="Mais"), _domanda("d3"), None),
    ]

    assert service._surface_anomaly_payloads(rows) == []
    assert service._surface_anomaly_payloads([]) == []


def test_service_branches_without_links_foreign_keys_and_digit_variants() -> None:
    db = TestingSessionLocal()
    try:
        assert service._string_variants("abc") == ["abc"]
        assert service._find_utenza(db, anno=2026, cco="1001", com="179", fra="abc") is None
        assert (
            service._find_occupancy(db, cco="1001", com="179", pvc=None, fra="16", ccs=None) is None
        )

        result = {
            "source_row_id": "src-free",
            "domande": [
                {"external_row_id": "dom-free", "anno": "2026", "domanda": "1", "cco": "999"}
            ],
            "details_by_domanda_id": {
                "dom-free": [{"external_row_id": "part-free", "sup_irr": "1"}]
            },
        }
        summary = persist_capacitas_domande_irrigue_batch(db, result)
        db.commit()

        assert summary.domande_inserted == 1
        assert summary.linked_utenze == 0
        assert summary.linked_occupancies == 0
    finally:
        db.close()


def test_scan_keeps_open_anomaly_with_different_group_key_on_same_parcel() -> None:
    db = TestingSessionLocal()
    try:
        particella = CatParticella(
            cod_comune_capacitas=179,
            foglio="10",
            particella="20",
            superficie_mq=Decimal("100.00"),
            is_current=True,
        )
        db.add(particella)
        db.flush()
        for numero, sup_irr in (("1", "60"), ("2", "50")):
            domanda = CatDomandaIrrigua(
                anno=2026,
                domanda_numero=numero,
                stato="Aperta",
                autorinnovo=True,
                data_ins=datetime(2026, 4, 1),
                raw_payload_json={},
            )
            db.add(domanda)
            db.flush()
            db.add(
                CatDomandaIrriguaParticella(
                    domanda_id=domanda.id,
                    particella_id=particella.id,
                    sup_irr_mq=Decimal(sup_irr),
                    coltura="Mais",
                    raw_payload_json={},
                )
            )
        other = CatAnomalia(
            particella_id=particella.id,
            anno_campagna=2026,
            tipo=DIR_ANOMALIA_SUPERFICIE_COLTURA,
            severita="error",
            descrizione="Altro gruppo.",
            dati_json={"group_key": "2026|altro|mais"},
            status="aperta",
        )
        db.add(other)
        db.commit()

        summary = scan_domande_irrigue_anomalies(db, anno=2026)
        db.commit()

        assert (summary.opened, summary.updated, summary.closed) == (1, 0, 1)
        opened = db.execute(select(CatAnomalia).where(CatAnomalia.status == "aperta")).scalar_one()
        assert opened.dati_json["group_key"] == f"2026|{particella.id}|mais"
        assert opened.dati_json["superficie_riferimento_mq"] == "100.00"
    finally:
        db.close()
