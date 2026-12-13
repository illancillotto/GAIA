import uuid
from collections.abc import Generator
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto import CatastoDocument
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaDocument,
    AnagraficaImportJob,
    AnagraficaImportJobItem,
    AnagraficaImportJobItemStatus,
    AnagraficaImportJobStatus,
    AnagraficaPaymentNotice,
    AnagraficaSubject,
    AnagraficaVisuraRoutingAnomaly,
)
from app.modules.utenze.router import get_anagrafica_import_service
from app.modules.utenze.services.import_service import (
    AnagraficaImportPreviewService,
    prepare_registry_import_jobs_for_recovery,
    process_registry_bulk_import_job,
)
from app.modules.utenze.services.registry_import_service import (
    _scheduled_registry_job_date,
    claim_next_registry_import_job,
    ensure_scheduled_registry_bulk_import_job,
)

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


client = TestClient(app)


class FakeNasConnector:
    def run_command(self, command: str) -> str:
        outputs = {
            "find '/archive' -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort": "/archive/O",
            "find '/archive/O' -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort": (
                "/archive/O/Obinu_Santina_BNOSTN34L64I743F"
            ),
            (
                "find '/archive/O/Obinu_Santina_BNOSTN34L64I743F' -type f 2>/dev/null | sort"
            ): "/archive/O/Obinu_Santina_BNOSTN34L64I743F/INGIUNZIONE-2024.pdf",
        }
        return outputs.get(command, "")

    def download_file(self, path: str) -> bytes:
        if path.endswith("INGIUNZIONE-2024.pdf"):
            return b"%PDF-1.4 fake pdf bytes"
        raise RuntimeError(f"Unexpected download path: {path}")


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_anagrafica_import_service] = lambda: AnagraficaImportPreviewService(
        FakeNasConnector(),
        archive_root="/archive",
    )
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def create_user(username: str, *, module_utenze: bool) -> None:
    db = TestingSessionLocal()
    user = ApplicationUser(
        username=username,
        email=f"{username}@example.local",
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_accessi=True,
        module_utenze=module_utenze,
    )
    db.add(user)
    db.commit()
    db.close()


def login(username: str) -> str:
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    assert response.status_code == 200
    return response.json()["access_token"]


def test_import_preview_returns_structured_payload() -> None:
    create_user("alice", module_utenze=True)
    token = login("alice")

    response = client.post(
        "/utenze/import/preview",
        json={"letter": "o"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["letter"] == "O"
    assert body["total_folders"] == 1
    assert body["parsed_subjects"] == 1
    assert body["total_documents"] == 1
    assert body["subjects"][0]["subject_type"] == "person"
    assert body["subjects"][0]["documents"][0]["doc_type"] == "ingiunzione"


def test_import_preview_without_letter_scans_full_archive() -> None:
    create_user("alice_all", module_utenze=True)
    token = login("alice_all")

    response = client.post(
        "/utenze/import/preview",
        json={},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["letter"] == "ALL"
    assert body["total_folders"] == 1
    assert body["parsed_subjects"] == 1


def test_import_preview_requires_module_flag() -> None:
    create_user("bob", module_utenze=False)
    token = login("bob")

    response = client.post(
        "/utenze/import/preview",
        json={"letter": "O"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 403


def test_import_preview_validates_letter() -> None:
    create_user("carla", module_utenze=True)
    token = login("carla")

    response = client.post(
        "/utenze/import/preview",
        json={"letter": "12"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def test_import_run_persists_job_and_returns_summary() -> None:
    create_user("dario", module_utenze=True)
    token = login("dario")

    response = client.post(
        "/utenze/import/run",
        json={"letter": "O"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 202
    body = response.json()
    assert body["status"] == "completed"
    assert body["total_folders"] == 1
    assert body["imported_ok"] == 1

    jobs_response = client.get("/utenze/import/jobs", headers={"Authorization": f"Bearer {token}"})
    assert jobs_response.status_code == 200
    jobs = jobs_response.json()
    assert len(jobs) == 1
    assert jobs[0]["job_id"] == body["job_id"]
    assert jobs[0]["items"][0]["payload_json"]["source_name_raw"] == "Obinu_Santina_BNOSTN34L64I743F"

    detail_response = client.get(
        f"/utenze/import/jobs/{body['job_id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert detail_response.status_code == 200
    assert detail_response.json()["status"] == "completed"


def test_import_run_without_letter_imports_full_archive() -> None:
    create_user("dario_all", module_utenze=True)
    token = login("dario_all")

    response = client.post(
        "/utenze/import/run",
        json={},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 202
    body = response.json()
    assert body["letter"] == "ALL"
    assert body["total_folders"] == 1


def test_import_job_detail_includes_items_and_resume_endpoint() -> None:
    create_user("franco", module_utenze=True)
    token = login("franco")
    headers = {"Authorization": f"Bearer {token}"}

    run_response = client.post("/utenze/import/run", json={}, headers=headers)
    assert run_response.status_code == 202
    job_id = run_response.json()["job_id"]

    detail_response = client.get(f"/utenze/import/jobs/{job_id}", headers=headers)
    assert detail_response.status_code == 200
    completed_job = detail_response.json()
    assert completed_job["items"]
    assert completed_job["items"][0]["folder_name"] == "Obinu_Santina_BNOSTN34L64I743F"
    assert completed_job["items"][0]["payload_json"]["documents"][0]["filename"] == "INGIUNZIONE-2024.pdf"

    resume_response = client.post(f"/utenze/import/jobs/{job_id}/resume", headers=headers)
    assert resume_response.status_code == 409


    create_user("csv_user", module_utenze=True)
    token = login("csv_user")
    headers = {"Authorization": f"Bearer {token}"}

    csv_payload = (
        "Codice Fiscale;Cognome;Nome;Sesso;Data_Nascita;Com_Nascita;Com_Residenza;CAP;PR;Indirizzo_Residenza;Variaz_Anagr;STATO;Decesso\n"
        "RSSMRA80A01H501Z;Rossi;Mario;M;01/01/1980;Oristano;Oristano;09170;OR;Via Roma 1;;ATTIVO;\n"
    )

    import_response = client.post(
        "/utenze/subjects/import-csv",
        headers=headers,
        files={"file": ("anagrafica.csv", csv_payload.encode("utf-8"), "text/csv")},
    )
    assert import_response.status_code == 200
    payload = import_response.json()
    assert payload["total_rows"] == 1
    assert payload["created_subjects"] == 1
    assert payload["updated_subjects"] == 0

    list_response = client.get("/utenze/subjects?search=RSSMRA80A01H501Z", headers=headers)
    assert list_response.status_code == 200
    assert list_response.json()["total"] == 1
    subject_id = list_response.json()["items"][0]["id"]

    detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
    assert detail_response.status_code == 200
    detail = detail_response.json()
    assert detail["person"]["cognome"] == "Rossi"
    assert detail["person"]["data_nascita"] == "1980-01-01"
    assert detail["person"]["comune_residenza"] == "Oristano (OR)"

    csv_update_payload = (
        "Codice Fiscale;Cognome;Nome;Sesso;Data_Nascita;Com_Nascita;Com_Residenza;CAP;PR;Indirizzo_Residenza;Variaz_Anagr;STATO;Decesso\n"
        "RSSMRA80A01H501Z;Rossi;Mario;M;01/01/1980;Oristano;Cabras;09072;OR;Via Diaz 3;Cambio residenza;ATTIVO;\n"
    )
    update_response = client.post(
        "/utenze/subjects/import-csv",
        headers=headers,
        files={"file": ("anagrafica.csv", csv_update_payload.encode("utf-8"), "text/csv")},
    )
    assert update_response.status_code == 200
    assert update_response.json()["created_subjects"] == 0
    assert update_response.json()["updated_subjects"] == 1

    updated_detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
    assert updated_detail_response.status_code == 200
    updated_detail = updated_detail_response.json()
    assert updated_detail["person"]["comune_residenza"] == "Cabras (OR)"
    assert "[CSV IMPORT]" in (updated_detail["person"]["note"] or "")


def test_csv_import_handles_duplicate_codice_fiscale_rows_without_500() -> None:
    create_user("csv_duplicates", module_utenze=True)
    token = login("csv_duplicates")
    headers = {"Authorization": f"Bearer {token}"}

    csv_payload = (
        "Codice Fiscale;Cognome;Nome;Sesso;Data_Nascita;Com_Nascita;Com_Residenza;CAP;PR;Indirizzo_Residenza;Variaz_Anagr;STATO;Decesso\n"
        "SRRPQL38P11I743U;Serra;Pasquale;M;11/09/1938;Simaxis;Ollastra;09088;OR;Via Marconi 33;;ATTIVO;\n"
        "SRRPQL38P11I743U;Serra;Pasquale;M;11/09/1938;Simaxis;Simaxis;09088;OR;Via Marconi 33;Aggiornamento;ATTIVO;\n"
    )

    response = client.post(
        "/utenze/subjects/import-csv",
        headers=headers,
        files={"file": ("anagrafica.csv", csv_payload.encode("utf-8"), "text/csv")},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["total_rows"] == 2
    assert payload["created_subjects"] == 1
    assert payload["updated_subjects"] == 1
    assert payload["skipped_rows"] == 0

    detail_search = client.get("/utenze/subjects?search=SRRPQL38P11I743U", headers=headers)
    assert detail_search.status_code == 200
    assert detail_search.json()["total"] == 1


def test_csv_import_rejects_missing_required_headers() -> None:
    create_user("csv_invalid", module_utenze=True)
    token = login("csv_invalid")

    csv_payload = "Cognome;Nome\nRossi;Mario\n"
    response = client.post(
        "/utenze/subjects/import-csv",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("anagrafica.csv", csv_payload.encode("utf-8"), "text/csv")},
    )
    assert response.status_code == 422


def test_subjects_crud_search_and_stats() -> None:
    create_user("eva", module_utenze=True)
    token = login("eva")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Rossi_Mario_RSSMRA80A01H501Z",
            "nas_folder_letter": "R",
            "requires_review": False,
            "person": {
                "cognome": "Rossi",
                "nome": "Mario",
                "codice_fiscale": "RSSMRA80A01H501Z",
                "email": "mario.rossi@example.local",
            },
        },
    )

    assert create_response.status_code == 201
    created = create_response.json()
    subject_id = created["id"]
    assert created["person"]["cognome"] == "Rossi"

    list_response = client.get("/utenze/subjects?search=rossi", headers=headers)
    assert list_response.status_code == 200
    list_payload = list_response.json()
    assert list_payload["total"] >= 1
    assert list_payload["items"][0]["display_name"] == "Rossi Mario"

    detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
    assert detail_response.status_code == 200
    detail_payload = detail_response.json()
    assert detail_payload["person"]["codice_fiscale"] == "RSSMRA80A01H501Z"
    assert len(detail_payload["audit_log"]) == 1
    assert detail_payload["person_snapshots"] == []

    update_response = client.put(
        f"/utenze/subjects/{subject_id}",
        headers=headers,
        json={
            "requires_review": True,
            "person": {
                "cognome": "Rossi",
                "nome": "Mario",
                "codice_fiscale": "RSSMRA80A01H501Z",
                "telefono": "0783123456",
            },
        },
    )
    assert update_response.status_code == 200
    updated = update_response.json()
    assert updated["requires_review"] is True
    assert updated["person"]["telefono"] == "0783123456"
    assert len(updated["person_snapshots"]) == 1
    assert updated["person_snapshots"][0]["is_capacitas_history"] is False
    assert updated["person_snapshots"][0]["email"] == "mario.rossi@example.local"
    assert updated["person_snapshots"][0]["telefono"] is None

    search_response = client.get("/utenze/search?q=mario", headers=headers)
    assert search_response.status_code == 200
    assert search_response.json()["total"] >= 1

    stats_response = client.get("/utenze/stats", headers=headers)
    assert stats_response.status_code == 200
    stats = stats_response.json()
    assert stats["total_subjects"] >= 1
    assert stats["total_persons"] >= 1
    assert "deceased_updates_last_24h" in stats
    assert "deceased_updates_current_month" in stats
    assert "deceased_updates_current_year" in stats
    assert stats["by_letter"]["R"] >= 1

    deactivate_response = client.delete(f"/utenze/subjects/{subject_id}", headers=headers)
    assert deactivate_response.status_code == 200
    assert deactivate_response.json()["status"] == "inactive"

    by_code = client.get("/utenze/subjects?search=Rssmra80a01h501z", headers=headers)
    assert by_code.status_code == 200
    assert [(row["id"], row["status"]) for row in by_code.json()["items"]] == [
        (subject_id, "inactive")
    ]

    token_search_response = client.get("/utenze/search?q=rossi RSSMRA80A01H501Z", headers=headers)
    assert token_search_response.status_code == 200
    assert token_search_response.json()["total"] >= 1


def test_subject_payment_notices_endpoint_returns_sorted_notices() -> None:
    create_user("payment_reader", module_utenze=True)
    token = login("payment_reader")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "company",
            "source_name_raw": "Acme_Srl_01154130957",
            "nas_folder_letter": "A",
            "requires_review": False,
            "company": {
                "ragione_sociale": "Acme Srl",
                "partita_iva": "01154130957",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    db = TestingSessionLocal()
    try:
        db.add_all(
            [
                AnagraficaPaymentNotice(
                    subject_id=uuid.UUID(subject_id),
                    source_notice_id="020240000224300",
                    source_internal_id="15",
                    codice_fiscale="01154130957",
                    partita_iva="01154130957",
                    display_name="Acme Srl",
                    anno="2025",
                    stato_code="NP",
                    stato_label="Non pagato",
                    data_scadenza=date(2025, 12, 31),
                    importo_residuo="124,55",
                    detail_url="https://incass.example.local/dettaglio/1",
                    detail_info_text="Riga informativa 1",
                    pdf_links_json=[{"label": "Avviso", "url": "https://incass.example.local/pdf/1"}],
                    synced_at=datetime(2026, 5, 21, 8, 0, tzinfo=UTC),
                ),
                AnagraficaPaymentNotice(
                    subject_id=uuid.UUID(subject_id),
                    source_notice_id="020230000111000",
                    source_internal_id="16",
                    codice_fiscale="01154130957",
                    partita_iva="01154130957",
                    display_name="Acme Srl",
                    anno="2024",
                    stato_code="PAG",
                    stato_label="Pagato",
                    data_scadenza=date(2024, 6, 30),
                    importo_residuo="0,00",
                    detail_info_text="Riga informativa 2",
                    pdf_links_json=[],
                    synced_at=datetime(2026, 5, 20, 8, 0, tzinfo=UTC),
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    response = client.get(f"/utenze/subjects/{subject_id}/payment-notices", headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 2
    assert payload[0]["source_notice_id"] == "020240000224300"
    assert payload[0]["stato_label"] == "Non pagato"
    assert payload[0]["payment_status"] == "unpaid"
    assert payload[0]["pdf_links"][0]["label"] == "Avviso"
    assert payload[1]["source_notice_id"] == "020230000111000"
    assert payload[1]["payment_status"] == "paid"


def test_create_subject_rejects_duplicate_codice_fiscale() -> None:
    create_user("eva_duplicate_cf", module_utenze=True)
    token = login("eva_duplicate_cf")
    headers = {"Authorization": f"Bearer {token}"}

    payload = {
        "subject_type": "person",
        "source_name_raw": "Rossi_Mario_RSSMRA80A01H501Z",
        "nas_folder_letter": "R",
        "requires_review": False,
        "person": {
            "cognome": "Rossi",
            "nome": "Mario",
            "codice_fiscale": "RSSMRA80A01H501Z",
        },
    }

    first_response = client.post("/utenze/subjects", headers=headers, json=payload)
    assert first_response.status_code == 201

    duplicate_response = client.post("/utenze/subjects", headers=headers, json=payload)
    assert duplicate_response.status_code == 409
    assert "codice fiscale" in duplicate_response.json()["detail"].lower()


def test_document_summary_returns_breakdown_and_recent_unclassified() -> None:
    create_user("doc_summary", module_utenze=True)
    token = login("doc_summary")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Rossi_Mario_RSSMRA80A01H501Z",
            "nas_folder_letter": "R",
            "person": {
                "cognome": "Rossi",
                "nome": "Mario",
                "codice_fiscale": "RSSMRA80A01H501Z",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    db = TestingSessionLocal()
    try:
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="altro",
                filename="documento-non-classificato.pdf",
                classification_source="auto",
                storage_type="local_upload",
                local_path="/tmp/documento-non-classificato.pdf",
            )
        )
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="visura",
                filename="visura.pdf",
                classification_source="manual",
                storage_type="local_upload",
                local_path="/tmp/visura.pdf",
            )
        )
        db.commit()
    finally:
        db.close()

    response = client.get("/utenze/documents/summary", headers=headers)
    assert response.status_code == 200
    payload = response.json()
    assert payload["total_documents"] == 2
    assert payload["documents_unclassified"] == 1
    assert payload["classified_documents"] == 1
    assert any(bucket["doc_type"] == "altro" and bucket["count"] == 1 for bucket in payload["by_doc_type"])
    assert any(bucket["doc_type"] == "visura" and bucket["count"] == 1 for bucket in payload["by_doc_type"])
    assert payload["recent_unclassified"][0]["filename"] == "documento-non-classificato.pdf"
    assert payload["recent_unclassified"][0]["subject_display_name"] == "Rossi Mario"


def test_subject_detail_skips_thumbs_db_documents() -> None:
    create_user("thumbs_filter", module_utenze=True)
    token = login("thumbs_filter")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Rossi_Mario_RSSMRA80A01H501Z",
            "nas_folder_letter": "R",
            "person": {
                "cognome": "Rossi",
                "nome": "Mario",
                "codice_fiscale": "RSSMRA80A01H501Z",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    db = TestingSessionLocal()
    try:
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="altro",
                filename="Thumbs.db",
                classification_source="auto",
                storage_type="nas_link",
                nas_path="/archive/R/Rossi_Mario_RSSMRA80A01H501Z/Thumbs.db",
            )
        )
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="visura",
                filename="visura.xlsx",
                classification_source="manual",
                storage_type="local_upload",
                local_path="/tmp/visura.xlsx",
            )
        )
        db.commit()
    finally:
        db.close()

    detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
    assert detail_response.status_code == 200
    filenames = [item["filename"] for item in detail_response.json()["documents"]]
    assert "Thumbs.db" not in filenames
    assert "visura.xlsx" in filenames


def test_visure_routing_anomalies_list_and_resolve() -> None:
    create_user("visure_admin", module_utenze=True)
    token = login("visure_admin")
    headers = {"Authorization": f"Bearer {token}"}

    db = TestingSessionLocal()
    try:
        open_anomaly = AnagraficaVisuraRoutingAnomaly(
            source_path="/volume1/pubblica condivisa/GAIA/Visure/RSSMRA80A01H501Z_2026-06-08_09-03-35.pdf",
            filename="RSSMRA80A01H501Z_2026-06-08_09-03-35.pdf",
            identifier="RSSMRA80A01H501Z",
            identifier_kind="person",
            reason="subject_not_found",
            details_json={"visura_kind": "soggetto"},
            occurrences=2,
        )
        resolved_anomaly = AnagraficaVisuraRoutingAnomaly(
            source_path="/volume1/pubblica condivisa/GAIA/Visure/visure-immobili-01154130957-2026-06-06.pdf",
            filename="visure-immobili-01154130957-2026-06-06.pdf",
            identifier="01154130957",
            identifier_kind="company",
            reason="subject_path_unresolved",
            details_json={"subject_id": "fake"},
            occurrences=1,
            resolved_at=datetime.now(UTC),
        )
        db.add_all([open_anomaly, resolved_anomaly])
        db.commit()
        db.refresh(open_anomaly)
    finally:
        db.close()

    list_response = client.get("/utenze/visure-routing-anomalies", headers=headers)
    assert list_response.status_code == 200
    payload = list_response.json()
    assert payload["total"] == 2
    assert payload["unresolved"] == 1
    assert payload["resolved"] == 1
    assert payload["items"][0]["reason"] == "subject_not_found"

    resolve_response = client.post(f"/utenze/visure-routing-anomalies/{open_anomaly.id}/resolve", headers=headers)
    assert resolve_response.status_code == 200
    assert resolve_response.json()["resolved_at"] is not None

    unresolved_response = client.get("/utenze/visure-routing-anomalies?resolved=false", headers=headers)
    assert unresolved_response.status_code == 200
    assert unresolved_response.json()["total"] == 0


def test_documents_summary_skips_thumbs_db_documents() -> None:
    create_user("thumbs_summary", module_utenze=True)
    token = login("thumbs_summary")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Verdi_Luca_VRDLCU80A01H501Z",
            "nas_folder_letter": "V",
            "person": {
                "cognome": "Verdi",
                "nome": "Luca",
                "codice_fiscale": "VRDLCU80A01H501Z",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    db = TestingSessionLocal()
    try:
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="altro",
                filename="Thumbs.db",
                classification_source="auto",
                storage_type="nas_link",
                nas_path="/archive/V/Verdi_Luca_VRDLCU80A01H501Z/Thumbs.db",
            )
        )
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="visura",
                filename="visura-valida.pdf",
                classification_source="manual",
                storage_type="local_upload",
                local_path="/tmp/visura-valida.pdf",
            )
        )
        db.commit()
    finally:
        db.close()

    response = client.get("/utenze/documents/summary", headers=headers)
    assert response.status_code == 200
    payload = response.json()
    assert payload["total_documents"] == 1
    assert payload["documents_unclassified"] == 0
    assert payload["classified_documents"] == 1
    assert payload["recent_unclassified"] == []
    assert all(bucket["doc_type"] != "altro" for bucket in payload["by_doc_type"])
    assert any(bucket["doc_type"] == "visura" and bucket["count"] == 1 for bucket in payload["by_doc_type"])


def test_document_update_and_delete() -> None:
    create_user("franco", module_utenze=True)
    token = login("franco")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Rossi_Mario_RSSMRA80A01H501Z",
            "nas_folder_letter": "R",
            "requires_review": False,
            "person": {
                "cognome": "Rossi",
                "nome": "Mario",
                "codice_fiscale": "RSSMRA80A01H501Z",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    db = TestingSessionLocal()
    try:
        user = db.query(ApplicationUser).filter(ApplicationUser.username == "franco").one()
        db.add(
            CatastoDocument(
                user_id=user.id,
                request_id=None,
                comune="Oristano",
                foglio="1",
                particella="2",
                subalterno=None,
                catasto="fabbricati",
                tipo_visura="storica",
                filename="visura.pdf",
                filepath="/catasto/visura.pdf",
                codice_fiscale="RSSMRA80A01H501Z",
            )
        )
        db.add(
            AnagraficaDocument(
                subject_id=uuid.UUID(subject_id),
                doc_type="ingiunzione",
                filename="INGIUNZIONE-2024.pdf",
                nas_path="/archive/R/Rossi_Mario_RSSMRA80A01H501Z/INGIUNZIONE-2024.pdf",
                classification_source="auto",
                storage_type="nas_link",
                mime_type="application/pdf",
            )
        )
        db.commit()
    finally:
        db.close()

    documents_response = client.get(f"/utenze/subjects/{subject_id}/documents", headers=headers)
    assert documents_response.status_code == 200
    documents = documents_response.json()
    assert len(documents) == 1
    document_id = documents[0]["id"]
    assert documents[0]["smart_category"] == "legal_action"
    assert documents[0]["smart_category_label"] == "Azioni legali"
    assert documents[0]["smart_priority"] == 100
    assert documents[0]["content_classification_status"] == "not_started"

    classify_response = client.post(
        f"/utenze/documents/{document_id}/content-classification",
        headers=headers,
        json={"text": "Relata di notifica consegnata dal messo notificatore al destinatario."},
    )
    assert classify_response.status_code == 200
    classified = classify_response.json()
    assert classified["content_classification_status"] == "classified"
    assert classified["content_category"] == "notification"
    assert classified["content_category_label"] == "Notifiche e relate"
    assert classified["content_classification_source"] == "provided_text"

    detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
    assert detail_response.status_code == 200
    assert len(detail_response.json()["documents"]) == 1
    assert detail_response.json()["documents"][0]["content_category"] == "notification"

    patch_response = client.patch(
        f"/utenze/documents/{document_id}",
        headers=headers,
        json={"doc_type": "visura", "notes": "riclassificato"},
    )
    assert patch_response.status_code == 200
    patched = patch_response.json()
    assert patched["doc_type"] == "visura"
    assert patched["smart_category"] == "cadastral"
    assert "riclassificato" in ",".join(patched["warnings"]) or patched["warnings"] == []

    delete_headers = dict(headers)
    expected_delete_password = (settings.utenze_delete_password or settings.anagrafica_delete_password or "").strip()
    if expected_delete_password:
        delete_headers["X-GAIA-Delete-Password"] = expected_delete_password
    delete_response = client.delete(f"/utenze/documents/{document_id}", headers=delete_headers)
    assert delete_response.status_code == 204

    documents_after_delete = client.get(f"/utenze/subjects/{subject_id}/documents", headers=headers)
    assert documents_after_delete.status_code == 200
    assert documents_after_delete.json() == []


def test_export_and_catasto_correlation() -> None:
    create_user("gina", module_utenze=True)
    token = login("gina")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
          "subject_type": "person",
          "source_name_raw": "Pinna_Giulia_PNNGLI80A01H501Z",
          "nas_folder_letter": "P",
          "person": {
            "cognome": "Pinna",
            "nome": "Giulia",
            "codice_fiscale": "PNNGLI80A01H501Z",
          },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    db = TestingSessionLocal()
    db.add(
        CatastoDocument(
            user_id=1,
            request_id=None,
            comune="Oristano",
            foglio="12",
            particella="345",
            subalterno="2",
            catasto="Terreni",
            tipo_visura="Sintetica",
            filename="visura-pinna.pdf",
            filepath="/tmp/visura-pinna.pdf",
            file_size=1024,
            codice_fiscale="PNNGLI80A01H501Z",
        )
    )
    db.commit()
    db.close()

    detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
    assert detail_response.status_code == 200
    detail = detail_response.json()
    assert len(detail["catasto_documents"]) == 1
    assert detail["catasto_documents"][0]["comune"] == "Oristano"
    assert detail["catasto_documents"][0]["filename"] == "visura-pinna.pdf"

    csv_response = client.get("/utenze/export?format=csv&search=Pinna", headers=headers)
    assert csv_response.status_code == 200
    assert csv_response.headers["content-type"].startswith("text/csv")
    assert "display_name" in csv_response.text
    assert "Pinna Giulia" in csv_response.text

    xlsx_response = client.get("/utenze/export?format=xlsx&search=Pinna", headers=headers)
    assert xlsx_response.status_code == 200
    assert xlsx_response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )


def test_import_single_subject_from_existing_registry_persists_nas_link(tmp_path) -> None:
    create_user("henry", module_utenze=True)
    token = login("henry")
    headers = {"Authorization": f"Bearer {token}"}
    original_storage_path = settings.utenze_document_storage_path
    settings.utenze_document_storage_path = str(tmp_path / "utenze-docs")

    try:
        create_response = client.post(
            "/utenze/subjects",
            headers=headers,
            json={
                "subject_type": "person",
                "source_name_raw": "Obinu_Santina_BNOSTN34L64I743F",
                "person": {
                    "cognome": "Obinu",
                    "nome": "Santina",
                    "codice_fiscale": "BNOSTN34L64I743F",
                },
            },
        )
        assert create_response.status_code == 201
        subject_id = create_response.json()["id"]

        import_response = client.post(f"/utenze/subjects/{subject_id}/import-from-nas", headers=headers)
        assert import_response.status_code == 200
        payload = import_response.json()
        assert payload["created_documents"] == 1
        assert payload["matched_folder_name"] == "Obinu_Santina_BNOSTN34L64I743F"

        detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
        assert detail_response.status_code == 200
        detail = detail_response.json()
        assert detail["nas_folder_path"] == "/archive/O/Obinu_Santina_BNOSTN34L64I743F"
        assert len(detail["documents"]) == 1

        db = TestingSessionLocal()
        try:
            document = db.query(AnagraficaDocument).filter(AnagraficaDocument.subject_id == uuid.UUID(subject_id)).one()
            assert document.storage_type == "nas_link"
            assert document.local_path is None
            assert document.nas_path == "/archive/O/Obinu_Santina_BNOSTN34L64I743F/INGIUNZIONE-2024.pdf"
        finally:
            db.close()
    finally:
        settings.utenze_document_storage_path = original_storage_path


def test_subject_nas_candidates_returns_scored_matches() -> None:
    create_user("manual_match", module_utenze=True)
    token = login("manual_match")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Obinu_Santina_BNOSTN34L64I743F",
            "person": {
                "cognome": "Obinu",
                "nome": "Santina",
                "codice_fiscale": "BNOSTN34L64I743F",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    candidates_response = client.get(f"/utenze/subjects/{subject_id}/nas-candidates", headers=headers)
    assert candidates_response.status_code == 200
    candidates = candidates_response.json()
    assert len(candidates) >= 1
    assert candidates[0]["folder_name"] == "Obinu_Santina_BNOSTN34L64I743F"
    assert candidates[0]["score"] > 0
    assert candidates[0]["nas_folder_path"] == "/archive/O/Obinu_Santina_BNOSTN34L64I743F"


def test_subject_nas_import_status_uses_identifier_and_reports_missing_subject_in_nas() -> None:
    create_user("nas_status", module_utenze=True)
    token = login("nas_status")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "ATZORI_TOMASA_TZRTMS31L61F840T",
            "person": {
                "cognome": "ATZORI",
                "nome": "TOMASA",
                "codice_fiscale": "TZRTMS31L61F840T",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    status_response = client.get(f"/utenze/subjects/{subject_id}/nas-import-status", headers=headers)
    assert status_response.status_code == 200
    payload = status_response.json()
    assert payload["can_import_from_nas"] is False
    assert payload["missing_in_nas"] is True
    assert payload["pending_files_in_nas"] == 0


def test_subject_nas_import_status_ignores_stale_saved_nas_path_with_different_identifier() -> None:
    create_user("nas_stale_path", module_utenze=True)
    token = login("nas_stale_path")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "ATZORI_TOMASA_TZRTMS31L61F840T",
            "nas_folder_letter": "A",
            "person": {
                "cognome": "ATZORI",
                "nome": "TOMASA",
                "codice_fiscale": "TZRTMS31L61F840T",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    update_response = client.put(
        f"/utenze/subjects/{subject_id}",
        headers=headers,
        json={
            "nas_folder_path": "/volume1/Settore Catasto/ARCHIVIO/A/Atzori Andrea_Tzrndr62s16g113n",
        },
    )
    assert update_response.status_code == 200

    status_response = client.get(f"/utenze/subjects/{subject_id}/nas-import-status", headers=headers)
    assert status_response.status_code == 200
    payload = status_response.json()
    assert payload["can_import_from_nas"] is False
    assert payload["missing_in_nas"] is True
    assert payload["matched_folder_path"] is None


def test_subject_nas_import_status_does_not_fallback_to_name_when_primary_identifier_differs() -> None:
    class WrongSurnameOnlyNasConnector:
        def run_command(self, command: str) -> str:
            outputs = {
                "find '/archive/A' -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort": (
                    "/archive/A/Atzori Andrea_Tzrndr62s16g113n"
                ),
                "find '/archive/A/Atzori Andrea_Tzrndr62s16g113n' -type f 2>/dev/null | sort": (
                    "/archive/A/Atzori Andrea_Tzrndr62s16g113n/INGIUNZIONE-2024.pdf"
                ),
            }
            return outputs.get(command, "")

        def download_file(self, path: str) -> bytes:
            if path.endswith("INGIUNZIONE-2024.pdf"):
                return b"%PDF-1.4 fake pdf bytes"
            raise RuntimeError(f"Unexpected download path: {path}")

    app.dependency_overrides[get_anagrafica_import_service] = lambda: AnagraficaImportPreviewService(
        WrongSurnameOnlyNasConnector(),
        archive_root="/archive",
    )

    create_user("nas_no_name_fallback", module_utenze=True)
    token = login("nas_no_name_fallback")
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "ATZORI_TOMASA_TZRTMS31L61F840T",
            "person": {
                "cognome": "ATZORI",
                "nome": "TOMASA",
                "codice_fiscale": "TZRTMS31L61F840T",
            },
        },
    )
    assert create_response.status_code == 201
    subject_id = create_response.json()["id"]

    status_response = client.get(f"/utenze/subjects/{subject_id}/nas-import-status", headers=headers)
    assert status_response.status_code == 200
    payload = status_response.json()
    assert payload["can_import_from_nas"] is False
    assert payload["missing_in_nas"] is True
    assert payload["matched_folder_path"] is None
    assert payload["total_files_in_nas"] == 0
    assert payload["pending_files_in_nas"] == 0


def test_manual_document_upload_creates_local_document(tmp_path) -> None:
    create_user("manual_upload", module_utenze=True)
    token = login("manual_upload")
    headers = {"Authorization": f"Bearer {token}"}
    original_storage_path = settings.utenze_document_storage_path
    settings.utenze_document_storage_path = str(tmp_path / "utenze-docs")

    try:
      create_response = client.post(
          "/utenze/subjects",
          headers=headers,
          json={
              "subject_type": "person",
              "source_name_raw": "ATZORI_TOMASA_TZRTMS31L61F840T",
              "person": {
                  "cognome": "ATZORI",
                  "nome": "TOMASA",
                  "codice_fiscale": "TZRTMS31L61F840T",
              },
          },
      )
      assert create_response.status_code == 201
      subject_id = create_response.json()["id"]

      upload_response = client.post(
          f"/utenze/subjects/{subject_id}/documents/upload",
          headers=headers,
          files={"file": ("manuale.pdf", b"%PDF-1.4 manual", "application/pdf")},
          data={"doc_type": "visura", "notes": "upload manuale"},
      )
      assert upload_response.status_code == 200
      payload = upload_response.json()
      assert payload["filename"] == "manuale.pdf"
      assert payload["doc_type"] == "visura"

      download_response = client.get(f"/utenze/documents/{payload['id']}/download", headers=headers)
      assert download_response.status_code == 200
      assert download_response.content == b"%PDF-1.4 manual"
      assert download_response.headers["content-type"] == "application/pdf"

      detail_response = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
      assert detail_response.status_code == 200
      assert len(detail_response.json()["documents"]) == 1
    finally:
      settings.utenze_document_storage_path = original_storage_path


def test_document_download_recovers_missing_local_copy_from_nas(tmp_path, monkeypatch) -> None:
    create_user("recover_doc", module_utenze=True)
    token = login("recover_doc")
    headers = {"Authorization": f"Bearer {token}"}
    original_storage_path = settings.utenze_document_storage_path
    settings.utenze_document_storage_path = str(tmp_path / "utenze-docs")

    db = TestingSessionLocal()
    subject = AnagraficaSubject(
        source_system="nas",
        source_external_id="recover-doc-subject",
        source_name_raw="RECOVER_DOC_SUBJECT",
        subject_type="company",
        status="active",
        nas_folder_path="/volume1/Settore Catasto/ARCHIVIO/R/RECOVER_DOC_SUBJECT",
    )
    db.add(subject)
    db.flush()
    document = AnagraficaDocument(
        subject_id=subject.id,
        doc_type="altro",
        filename="A357_C_37_739.pdf",
        nas_path="/volume1/Settore Catasto/ARCHIVIO/COOP/A357_C_37_739.pdf",
        local_path=str(tmp_path / "missing" / "A357_C_37_739.pdf"),
        mime_type="application/pdf",
    )
    db.add(document)
    db.commit()
    db.refresh(document)
    document_id = document.id
    db.close()

    class FakeNasClient:
        def download_file(self, path: str) -> bytes:
            assert path == "/volume1/Settore Catasto/ARCHIVIO/COOP/A357_C_37_739.pdf"
            return b"%PDF-1.4 recovered from nas"

        def close(self) -> None:
            return None

    monkeypatch.setattr("app.modules.utenze.router.get_nas_client", lambda: FakeNasClient())

    try:
        download_response = client.get(f"/utenze/documents/{document_id}/download", headers=headers)
        assert download_response.status_code == 200
        assert download_response.content == b"%PDF-1.4 recovered from nas"

        db = TestingSessionLocal()
        refreshed = db.get(AnagraficaDocument, document_id)
        assert refreshed is not None
        assert refreshed.local_path is not None
        recovered_path = Path(refreshed.local_path)
        assert recovered_path.exists()
        assert recovered_path.read_bytes() == b"%PDF-1.4 recovered from nas"
        db.close()
    finally:
        settings.utenze_document_storage_path = original_storage_path


def test_manual_document_upload_syncs_to_nas_when_subject_has_nas_path(tmp_path, monkeypatch) -> None:
    create_user("manual_upload_nas", module_utenze=True)
    token = login("manual_upload_nas")
    headers = {"Authorization": f"Bearer {token}"}
    original_storage_path = settings.utenze_document_storage_path
    settings.utenze_document_storage_path = str(tmp_path / "utenze-docs")
    uploaded: dict[str, bytes] = {}

    class FakeNasClient:
        def __init__(self) -> None:
            self.existing_paths = {
                "/volume1/Settore Catasto/ARCHIVIO/A/Atzori_Antonio_TZRNTN56E11B314E/manuale-sync.pdf"
            }

        def ensure_directory(self, path: str) -> None:
            uploaded[f"dir:{path}"] = b""

        def path_exists(self, path: str) -> bool:
            return path in self.existing_paths or path in uploaded

        def upload_file(self, path: str, content: bytes) -> None:
            uploaded[path] = content

        def close(self) -> None:
            return None

    monkeypatch.setattr("app.modules.utenze.services.import_service.get_nas_client", lambda: FakeNasClient())

    try:
        create_response = client.post(
            "/utenze/subjects",
            headers=headers,
            json={
                "subject_type": "person",
                "source_name_raw": "ATZORI_ANTONIO_TZRNTN56E11B314E",
                "nas_folder_letter": "A",
                "person": {
                    "cognome": "ATZORI",
                    "nome": "ANTONIO",
                    "codice_fiscale": "TZRNTN56E11B314E",
                },
            },
        )
        assert create_response.status_code == 201
        subject_id = create_response.json()["id"]

        update_response = client.put(
            f"/utenze/subjects/{subject_id}",
            headers=headers,
            json={
                "nas_folder_path": "/volume1/Settore Catasto/ARCHIVIO/A/Atzori_Antonio_TZRNTN56E11B314E",
            },
        )
        assert update_response.status_code == 200

        upload_response = client.post(
            f"/utenze/subjects/{subject_id}/documents/upload",
            headers=headers,
            files={"file": ("manuale-sync.pdf", b"%PDF-1.4 manual sync", "application/pdf")},
            data={"doc_type": "visura", "notes": "upload con sync nas"},
        )
        assert upload_response.status_code == 200
        payload = upload_response.json()
        assert payload["filename"] == "manuale-sync.pdf"
        assert payload["nas_path"].endswith("/manuale-sync (1).pdf")

        matching_paths = [path for path in uploaded if path.endswith(".pdf")]
        assert len(matching_paths) == 1
        assert matching_paths[0].endswith("/manuale-sync (1).pdf")
        assert uploaded[matching_paths[0]] == b"%PDF-1.4 manual sync"
    finally:
        settings.utenze_document_storage_path = original_storage_path


def test_bulk_import_from_existing_registry_and_reset(tmp_path) -> None:
    create_user("irene", module_utenze=True)
    token = login("irene")
    headers = {"Authorization": f"Bearer {token}"}
    original_storage_path = settings.utenze_document_storage_path
    settings.utenze_document_storage_path = str(tmp_path / "utenze-docs")

    try:
        create_response = client.post(
            "/utenze/subjects",
            headers=headers,
            json={
                "subject_type": "person",
                "source_name_raw": "Obinu_Santina_BNOSTN34L64I743F",
                "person": {
                    "cognome": "Obinu",
                    "nome": "Santina",
                    "codice_fiscale": "BNOSTN34L64I743F",
                },
            },
        )
        assert create_response.status_code == 201

        bulk_response = client.post("/utenze/import/run-from-subjects", headers=headers)
        assert bulk_response.status_code == 202
        bulk_payload = bulk_response.json()
        assert bulk_payload["letter"] == "REGISTRY"
        assert bulk_payload["status"] == "pending"
        job_id = bulk_payload["job_id"]

        job_detail = client.get(f"/utenze/import/jobs/{job_id}", headers=headers)
        assert job_detail.status_code == 200
        queued_job_payload = job_detail.json()
        assert queued_job_payload["status"] == "pending"
        assert queued_job_payload["items"] == []

        db = TestingSessionLocal()
        try:
            process_registry_bulk_import_job(
                db,
                uuid.UUID(job_id),
                service=AnagraficaImportPreviewService(FakeNasConnector(), archive_root="/archive"),
            )
        finally:
            db.close()

        job_detail = client.get(f"/utenze/import/jobs/{job_id}", headers=headers)
        assert job_detail.status_code == 200
        job_payload = job_detail.json()
        assert job_payload["status"] == "completed"
        assert job_payload["imported_ok"] == 1
        assert job_payload["items"][0]["documents_created"] == 1

        jobs_response = client.get("/utenze/import/jobs", headers=headers)
        assert jobs_response.status_code == 200
        jobs = jobs_response.json()
        assert jobs[0]["letter"] == "REGISTRY"
        assert jobs[0]["items"][0]["nas_folder_path"] == "/archive/O/Obinu_Santina_BNOSTN34L64I743F"
        db = TestingSessionLocal()
        try:
            document = db.query(AnagraficaDocument).filter(AnagraficaDocument.nas_path.like("%INGIUNZIONE-2024.pdf")).one()
            assert document.storage_type == "nas_link"
            assert document.local_path is None
        finally:
            db.close()

        reset_response = client.post("/utenze/reset", headers=headers, json={"confirm": "RESET UTENZE"})
        assert reset_response.status_code == 200
        reset_payload = reset_response.json()
        assert reset_payload["cleared_subject_links"] == 1
        assert reset_payload["deleted_documents"] == 1
        assert reset_payload["deleted_import_jobs"] >= 1
        assert reset_payload["deleted_storage_files"] == 0

        subjects_after_reset = client.get("/utenze/subjects", headers=headers)
        assert subjects_after_reset.status_code == 200
        assert subjects_after_reset.json()["total"] == 1
        subject_id = subjects_after_reset.json()["items"][0]["id"]
        detail_after_reset = client.get(f"/utenze/subjects/{subject_id}", headers=headers)
        assert detail_after_reset.status_code == 200
        detail_payload = detail_after_reset.json()
        assert detail_payload["documents"] == []
        assert detail_payload["nas_folder_path"] is None
        assert detail_payload["nas_folder_letter"] is None
        assert detail_payload["imported_at"] is None
    finally:
        settings.utenze_document_storage_path = original_storage_path


def test_scheduled_registry_job_runs_once_per_local_day_after_configured_time() -> None:
    timezone = ZoneInfo("Europe/Rome")
    schedule_time = time(22)
    before_schedule = datetime(2026, 9, 22, 19, 59, tzinfo=UTC)
    now = datetime(2026, 9, 22, 20, 0, tzinfo=UTC)
    db = TestingSessionLocal()
    try:
        assert ensure_scheduled_registry_bulk_import_job(
            db,
            schedule_time,
            timezone,
            now=before_schedule,
        ) is None

        first_job_id = ensure_scheduled_registry_bulk_import_job(db, schedule_time, timezone, now=now)
        assert first_job_id is not None
        first_job = db.get(AnagraficaImportJob, first_job_id)
        assert first_job is not None
        assert first_job.requested_by_user_id is None
        assert first_job.log_json["trigger"] == "worker_schedule"

        assert ensure_scheduled_registry_bulk_import_job(
            db,
            schedule_time,
            timezone,
            now=now + timedelta(hours=1),
        ) is None
        assert claim_next_registry_import_job(
            db,
            auto_import_enabled=False,
            schedule_time=schedule_time,
            schedule_timezone=timezone,
        ) == first_job_id

        first_job.status = AnagraficaImportJobStatus.COMPLETED.value
        first_job.completed_at = now
        db.add(first_job)
        db.commit()

        assert ensure_scheduled_registry_bulk_import_job(
            db,
            schedule_time,
            timezone,
            now=now + timedelta(minutes=30),
        ) is None
        assert ensure_scheduled_registry_bulk_import_job(
            db,
            schedule_time,
            timezone,
            now=before_schedule + timedelta(days=1),
        ) is None
        second_job_id = ensure_scheduled_registry_bulk_import_job(
            db,
            schedule_time,
            timezone,
            now=now + timedelta(days=1),
        )
        assert second_job_id is not None
        assert second_job_id != first_job_id
    finally:
        db.close()


def test_registry_claim_returns_none_when_auto_import_is_disabled_and_queue_is_empty() -> None:
    db = TestingSessionLocal()
    try:
        assert claim_next_registry_import_job(
            db,
            auto_import_enabled=False,
            schedule_time=time(22),
            schedule_timezone=ZoneInfo("Europe/Rome"),
        ) is None
    finally:
        db.close()


def test_registry_claim_auto_schedules_and_reads_aware_scheduled_timestamp() -> None:
    db = TestingSessionLocal()
    try:
        job_id = claim_next_registry_import_job(
            db,
            auto_import_enabled=True,
            schedule_time=time(0),
            schedule_timezone=ZoneInfo("UTC"),
        )
        assert job_id is not None
        job = db.get(AnagraficaImportJob, job_id)
        assert job is not None
        assert job.status == AnagraficaImportJobStatus.RUNNING.value
        assert job.log_json["trigger"] == "worker_schedule"

        assert _scheduled_registry_job_date(job, ZoneInfo("Europe/Rome")) == job.created_at.date()
        job.log_json = []
        job.created_at = datetime(2026, 9, 22, 8, 0)
        assert _scheduled_registry_job_date(job, ZoneInfo("UTC")) == date(2026, 9, 22)
    finally:
        db.close()


def test_scheduled_registry_import_adds_only_new_nas_documents() -> None:
    class IncrementalNasConnector(FakeNasConnector):
        def run_command(self, command: str) -> str:
            if command == "find '/archive/O/Obinu_Santina_BNOSTN34L64I743F' -type f 2>/dev/null | sort":
                return "\n".join(
                    [
                        "/archive/O/Obinu_Santina_BNOSTN34L64I743F/INGIUNZIONE-2024.pdf",
                        "/archive/O/Obinu_Santina_BNOSTN34L64I743F/NUOVO-DOCUMENTO-2026.pdf",
                    ]
                )
            return super().run_command(command)

    create_user("registry_auto", module_utenze=True)
    token = login("registry_auto")
    headers = {"Authorization": f"Bearer {token}"}
    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Obinu_Santina_BNOSTN34L64I743F",
            "person": {
                "cognome": "Obinu",
                "nome": "Santina",
                "codice_fiscale": "BNOSTN34L64I743F",
            },
        },
    )
    subject_id = create_response.json()["id"]
    assert client.post(f"/utenze/subjects/{subject_id}/import-from-nas", headers=headers).status_code == 200

    db = TestingSessionLocal()
    try:
        first_job_id = ensure_scheduled_registry_bulk_import_job(
            db,
            time(0),
            ZoneInfo("UTC"),
            now=datetime(2026, 9, 22, 8, 0, tzinfo=UTC),
        )
        assert first_job_id is not None
        service = AnagraficaImportPreviewService(IncrementalNasConnector(), archive_root="/archive")
        process_registry_bulk_import_job(db, first_job_id, service=service)

        documents = db.query(AnagraficaDocument).filter(AnagraficaDocument.subject_id == uuid.UUID(subject_id)).all()
        assert {document.filename for document in documents} == {
            "INGIUNZIONE-2024.pdf",
            "NUOVO-DOCUMENTO-2026.pdf",
        }
        first_item = db.query(AnagraficaImportJobItem).filter(AnagraficaImportJobItem.job_id == first_job_id).one()
        assert (first_item.documents_created, first_item.documents_updated) == (1, 0)
        automatic_audits = db.query(AnagraficaAuditLog).filter(
            AnagraficaAuditLog.action == "bulk_import_from_registry"
        ).all()
        assert len(automatic_audits) == 1
        assert automatic_audits[0].changed_by_user_id is None
        assert automatic_audits[0].diff_json["trigger"] == "worker_schedule"

        completed_job = db.get(AnagraficaImportJob, first_job_id)
        assert completed_job is not None
        assert completed_job.completed_at is not None
        second_job_id = ensure_scheduled_registry_bulk_import_job(
            db,
            time(0),
            ZoneInfo("UTC"),
            now=completed_job.completed_at.replace(tzinfo=UTC) + timedelta(days=1),
        )
        assert second_job_id is not None
        process_registry_bulk_import_job(
            db,
            second_job_id,
            service=AnagraficaImportPreviewService(IncrementalNasConnector(), archive_root="/archive"),
        )
        second_item = db.query(AnagraficaImportJobItem).filter(
            AnagraficaImportJobItem.job_id == second_job_id
        ).one()
        assert (second_item.documents_created, second_item.documents_updated) == (0, 0)
        assert db.query(AnagraficaAuditLog).filter(
            AnagraficaAuditLog.action == "bulk_import_from_registry"
        ).count() == 1
    finally:
        db.close()


def test_prepare_registry_import_jobs_for_recovery_requeues_processing_items() -> None:
    create_user("registry_recovery", module_utenze=True)
    db = TestingSessionLocal()
    try:
        user = db.query(ApplicationUser).filter(ApplicationUser.username == "registry_recovery").one()
        subject = AnagraficaSubject(
            subject_type="person",
            source_name_raw="Obinu_Santina_BNOSTN34L64I743F",
        )
        db.add(subject)
        db.flush()
        subject_id = subject.id

        job_id = uuid.uuid4()
        db.execute(
            AnagraficaImportJob.__table__.insert().values(
                id=job_id,
                requested_by_user_id=user.id,
                letter="REGISTRY",
                status=AnagraficaImportJobStatus.RUNNING.value,
                total_folders=1,
                imported_ok=0,
                imported_errors=0,
                warning_count=0,
                log_json={"mode": "registry_import"},
            )
        )
        db.add(
            AnagraficaImportJobItem(
                job_id=job_id,
                subject_id=subject_id,
                folder_name="Obinu_Santina_BNOSTN34L64I743F",
                nas_folder_path="subject:test",
                status=AnagraficaImportJobItemStatus.PROCESSING.value,
            )
        )
        db.commit()

        recovered_ids = prepare_registry_import_jobs_for_recovery(db)
        assert recovered_ids == [job_id]

        db.expire_all()
        recovered_job = db.get(AnagraficaImportJob, job_id)
        assert recovered_job is not None
        assert recovered_job.status == AnagraficaImportJobStatus.PENDING.value
        assert recovered_job.started_at is None
        assert recovered_job.log_json["mode"] == "registry_import_resume"
        recovered_item = db.query(AnagraficaImportJobItem).filter(AnagraficaImportJobItem.job_id == job_id).one()
        assert recovered_item.status == AnagraficaImportJobItemStatus.PENDING.value
        assert recovered_item.last_error is None
        assert recovered_item.completed_at is None
    finally:
        db.close()


def test_recovered_registry_job_runs_in_resume_mode_without_duplicate_items(tmp_path) -> None:
    create_user("registry_resume", module_utenze=True)
    token = login("registry_resume")
    headers = {"Authorization": f"Bearer {token}"}
    original_storage_path = settings.utenze_document_storage_path
    settings.utenze_document_storage_path = str(tmp_path / "utenze-docs")

    try:
        create_response = client.post(
            "/utenze/subjects",
            headers=headers,
            json={
                "subject_type": "person",
                "source_name_raw": "Obinu_Santina_BNOSTN34L64I743F",
                "person": {
                    "cognome": "Obinu",
                    "nome": "Santina",
                    "codice_fiscale": "BNOSTN34L64I743F",
                },
            },
        )
        assert create_response.status_code == 201
        subject_id = uuid.UUID(create_response.json()["id"])

        bulk_response = client.post("/utenze/import/run-from-subjects", headers=headers)
        assert bulk_response.status_code == 202
        job_id = uuid.UUID(bulk_response.json()["job_id"])

        db = TestingSessionLocal()
        try:
            job = db.get(AnagraficaImportJob, job_id)
            assert job is not None
            job.status = AnagraficaImportJobStatus.RUNNING.value
            job.started_at = None
            db.add(job)
            db.add(
                AnagraficaImportJobItem(
                    job_id=job_id,
                    subject_id=subject_id,
                    letter="O",
                    folder_name="Obinu Santina",
                    nas_folder_path=f"subject:{subject_id}",
                    status=AnagraficaImportJobItemStatus.PROCESSING.value,
                )
            )
            db.commit()

            recovered_ids = prepare_registry_import_jobs_for_recovery(db)
            assert recovered_ids == [job_id]

            process_registry_bulk_import_job(
                db,
                job_id,
                service=AnagraficaImportPreviewService(FakeNasConnector(), archive_root="/archive"),
            )

            db.expire_all()
            items = db.query(AnagraficaImportJobItem).filter(AnagraficaImportJobItem.job_id == job_id).all()
            assert len(items) == 1
            assert items[0].status == AnagraficaImportJobItemStatus.COMPLETED.value
        finally:
            db.close()
    finally:
        settings.utenze_document_storage_path = original_storage_path


def test_update_subject_applies_only_provided_fields_and_audits_each_call() -> None:
    create_user("upd", module_utenze=True)
    headers = {"Authorization": f"Bearer {login('upd')}"}
    create_response = client.post(
        "/utenze/subjects",
        headers=headers,
        json={
            "subject_type": "person",
            "source_name_raw": "Sintetico_Utente_SNTTNT80A01H501Z",
            "nas_folder_letter": "S",
            "requires_review": True,
            "person": {
                "cognome": "Sintetico",
                "nome": "Utente",
                "codice_fiscale": "SNTTNT80A01H501Z",
            },
        },
    )
    assert create_response.status_code == 201
    created = create_response.json()
    subject_id = created["id"]
    db = TestingSessionLocal()
    user_id = db.query(ApplicationUser).filter_by(username="upd").one().id
    db.close()

    def put(body: dict[str, object]) -> dict[str, object]:
        response = client.put(f"/utenze/subjects/{subject_id}", headers=headers, json=body)
        assert response.status_code == 200
        return response.json()

    def last_audit() -> tuple[AnagraficaAuditLog, int]:
        audit_db = TestingSessionLocal()
        try:
            entries = (
                audit_db.query(AnagraficaAuditLog).filter_by(subject_id=uuid.UUID(subject_id)).all()
            )
            return sorted(entries, key=lambda item: item.changed_at)[-1], len(entries)
        finally:
            audit_db.close()

    unchanged = put({})
    for field in (
        "source_name_raw",
        "status",
        "nas_folder_path",
        "nas_folder_letter",
        "requires_review",
    ):
        assert unchanged[field] == created[field]
    assert unchanged["person"]["cognome"] == "Sintetico"
    entry, count = last_audit()
    assert (entry.action, entry.changed_by_user_id, count) == ("manual_updated", user_id, 2)
    assert entry.diff_json == {"status": "active", "requires_review": True}

    updated = put(
        {
            "source_name_raw": "Rinominato",
            "status": "duplicate",
            "nas_folder_path": "/archivio/S/Rinominato",
            "nas_folder_letter": "  t ",
            "requires_review": False,
        }
    )
    assert updated["source_name_raw"] == "Rinominato"
    assert updated["status"] == "duplicate"
    assert updated["nas_folder_path"] == "/archivio/S/Rinominato"
    assert updated["nas_folder_letter"] == "T"
    assert updated["requires_review"] is False
    assert updated["person"]["codice_fiscale"] == "SNTTNT80A01H501Z"
    entry, count = last_audit()
    assert count == 3
    assert entry.diff_json == {"status": "duplicate", "requires_review": False}

    blanked = put({"source_name_raw": "", "nas_folder_letter": "   ", "status": "inactive"})
    assert blanked["source_name_raw"] == ""
    assert blanked["nas_folder_letter"] is None
    assert blanked["nas_folder_path"] == "/archivio/S/Rinominato"
    assert blanked["requires_review"] is False
    assert last_audit()[0].diff_json == {"status": "inactive", "requires_review": False}

    rejected = client.put(
        f"/utenze/subjects/{subject_id}",
        headers=headers,
        json={
            "status": "duplicate",
            "company": {"ragione_sociale": "Sintetica", "partita_iva": "01234567890"},
        },
    )
    assert rejected.status_code == 422
    assert rejected.json()["detail"] == "Company payload not allowed"
    invalid = client.put(
        f"/utenze/subjects/{subject_id}", headers=headers, json={"status": "bogus"}
    )
    assert invalid.status_code == 422
    missing = client.put(f"/utenze/subjects/{uuid.uuid4()}", headers=headers, json={})
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Subject not found"
    final_entry, final_count = last_audit()
    assert final_count == 4
    assert final_entry.diff_json == {"status": "inactive", "requires_review": False}
    assert (
        client.get(f"/utenze/subjects/{subject_id}", headers=headers).json()["status"] == "inactive"
    )
