import asyncio
import json
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from app.modules.presenze.services import inaz_hr_month as hr
from app.modules.presenze.services.inaz_hr_password import login_state


def test_month_bounds_and_full_snapshot(tmp_path, monkeypatch):
    assert hr.month_bounds("2026-12")["fine"] == "20270101"
    with pytest.raises(ValueError):
        hr.collector("2026-02' OR 1=1", False)
    datasets = {
        "rapporti": [
            {
                "rapporto": str(i),
                "azienda": "01",
                "matricola": str(i),
                "nome": "Ada",
                "cognome": "De Luca",
                "periodi_qualifica": "1",
                "qualifiche_risolte": "1",
                "qualifica_min": code,
                "qualifica_max": code,
            }
            for i, code in enumerate(["O", "OS", "I", "Q", "c", "D", "X"], 1)
        ],
        "avventizi": [{"rapporto": "1"}],
        "giornate": [{"rapporto": "1"}],
        "movimenti": [{"rapporto": "404"}],
    }
    datasets["rapporti"][-1]["qualifiche_risolte"] = "0"
    read = AsyncMock(side_effect=lambda s, k, b: datasets[k])
    send = AsyncMock()
    monkeypatch.setattr(hr, "read_dataset", read)
    monkeypatch.setattr(hr, "publish_summary", send)
    monkeypatch.setattr(hr, "with_previous_codes", lambda summary: summary)
    service = SimpleNamespace(private=tmp_path)
    for publish in (False, True):
        asyncio.run(hr.collector("2026-10", publish)(service))
    dest = tmp_path / "hr-personale-2026-10.json"
    assert dest.stat().st_mode & 0o777 == 0o600
    stored = json.loads(dest.read_bytes())
    summary = stored["summary"]
    send.assert_awaited_once_with(summary)
    assert (
        summary["altri"],
        summary["operai"],
        summary["impiegati"],
        summary["avventizi_operai"],
    ) == (1, 2, 2, 1)
    assert summary["personale"][0]["nome"] == "Ada"
    assert summary["personale"][0]["cognome"] == "De Luca"
    assert stored["datasets"] == datasets
    datasets["avventizi"].append({"rapporto": "404"})
    with pytest.raises(ValueError, match="organico"):
        asyncio.run(hr.collector("2026-10", True)(service))
    assert json.loads(dest.read_bytes()) == stored
    send.assert_awaited_once()


def test_pagination_refuses_drift_and_duplicate_keys():
    template = hr.month_bounds("2026-10")

    def preview(args):
        return {"plan_id": args["sql"]}

    full = {"columns": ["RapportoClear"], "rows": [[str(i)] for i in range(1, 101)]}
    for ending, error in [
        ({"columns": ["other"], "rows": []}, "Intestazioni"),
        (full, "ordine"),
        ({"columns": ["rapporto"], "rows": []}, None),
    ]:
        execute = AsyncMock(side_effect=[full, ending])
        run = hr.read_dataset(
            SimpleNamespace(preview=preview, execute=execute), "avventizi", template
        )
        if error:
            with pytest.raises(ValueError, match=error):
                asyncio.run(run)
        else:
            assert len(asyncio.run(run)) == 100
        assert "r.kint > 100" in execute.await_args.args[0]


def test_transport_uses_configured_gateway(monkeypatch):
    monkeypatch.setattr(hr.settings, "gate_mobile_gateway_base_url", "")
    with pytest.raises(ValueError):
        asyncio.run(hr.publish_summary({}))
    monkeypatch.setattr(hr.settings, "gate_mobile_gateway_base_url", "https://gate.example")
    monkeypatch.setattr(hr.settings, "gate_mobile_connector_token", "synthetic")
    client = httpx.AsyncClient
    requests = []

    def respond(request):
        requests.append(request)
        return httpx.Response(204)

    monkeypatch.setattr(
        hr.httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(respond), **kw)
    )
    asyncio.run(hr.publish_summary({"rapporti": 2}))
    (req,) = requests
    assert req.url.path == "/api/mobile/connector/presenze/hr/snapshot"
    assert req.headers["authorization"] == "Bearer synthetic"
    assert json.loads(req.content) == {"rapporti": 2}


def test_only_configured_tenant_can_signal_expiry():
    def frame(url, visible):
        return SimpleNamespace(
            url=url,
            get_by_text=lambda _: SimpleNamespace(
                first=SimpleNamespace(is_visible=AsyncMock(return_value=visible))
            ),
        )

    frames = [
        frame("https://unrelated.example/tenant/home", True),
        frame("https://serviziweb.inaz.it/other/home", True),
    ]
    result = {"authentication_state": "failed"}
    assert asyncio.run(login_state(result, SimpleNamespace(frames=frames), "/tenant")) == "failed"
    frames.extend(
        [
            frame("https://serviziweb.inaz.it/tenant/login", False),
            frame("https://serviziweb.inaz.it/tenant/expired", True),
        ]
    )
    assert (
        asyncio.run(login_state(result, SimpleNamespace(frames=frames), "/tenant"))
        == "password_change_required"
    )


def test_recent_uses_two_months_in_order_in_one_session(monkeypatch):
    from datetime import datetime

    class January(datetime):
        @classmethod
        def now(cls, tz):
            return cls(2027, 1, 1, 0, 1, tzinfo=tz)

    called = []

    def collector(month, publish):
        async def collect(service):
            called.append((month, publish, service))
            return month

        return collect

    monkeypatch.setattr(hr, "datetime", January)
    monkeypatch.setattr(hr, "collector", collector)
    registered = []
    monkeypatch.setattr(hr, "register_new_workers", lambda summary: registered.append(summary))
    read = AsyncMock(return_value=["ended"])
    stored = []
    monkeypatch.setattr(hr, "read_dataset", read)
    monkeypatch.setattr(hr, "rome_today", lambda: date(2027, 1, 1))
    monkeypatch.setattr(hr, "store_ended_employments", lambda *args: stored.append(args))
    asyncio.run(hr.recent_collector(True)("session"))
    read.assert_awaited_once_with(
        "session", "fine_rapporto", {"inizio": "20251231", "fine": "20270102"}
    )
    assert stored == [(["ended"], date(2027, 1, 1))]
    assert called == [("2026-12", True, "session"), ("2027-01", True, "session")]
    assert registered == ["2027-01"]


def test_monthly_sql_resolves_names_by_resource_and_preserves_orphan_relationships():
    import sqlite3

    with sqlite3.connect(":memory:") as db:
        db.executescript("""
            ATTACH ':memory:' AS UserhrCBO;
            CREATE TABLE UserhrCBO.rapp_lavoro_ris(kint, codice_azienda, codice_dipendente, risorsa, dini, dend);
            CREATE TABLE UserhrCBO.ris_umane(kint, nome_ris, cogn_ris);
            CREATE TABLE UserhrCBO.rapp_qualifica(kpar, karr, dini, dend);
            CREATE TABLE UserhrCBO.qual(kint, codice);
            INSERT INTO UserhrCBO.rapp_lavoro_ris VALUES
              (1,'01','007',21,'20261001',NULL), (2,'02','007',22,'20261001',NULL),
              (3,'02','008',23,'20261001',NULL);
            INSERT INTO UserhrCBO.ris_umane VALUES (21,'Ada','De Luca'), (22,'Anna Maria','Costa');
        """)
        sql = (hr.SQL / "rapporti.sql").read_text().format(**hr.month_bounds("2026-11"), ultimo=0)
        cursor = db.execute(sql.replace("TOP 100 ", "") + " LIMIT 100")
        assert [c[0] for c in cursor.description] == hr.COLUMNS["rapporti"].split()
        assert [row[:5] for row in cursor] == [
            (1, "01", "007", "Ada", "De Luca"),
            (2, "02", "007", "Anna Maria", "Costa"),
            (3, "02", "008", None, None),
        ]
