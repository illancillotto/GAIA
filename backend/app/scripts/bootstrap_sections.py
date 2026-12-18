from app.core.database import SessionLocal
from app.models.section_permission import RoleSectionPermission, Section
from app.repositories.section_permission import create_section
from app.schemas.permissions import SectionCreate

DEFAULT_SECTIONS = [
    ("accessi.dashboard", "Dashboard NAS Control", "accessi", "viewer"),
    ("accessi.users", "Utenti NAS", "accessi", "viewer"),
    ("accessi.groups", "Gruppi NAS", "accessi", "viewer"),
    ("accessi.shares", "Cartelle condivise", "accessi", "viewer"),
    ("accessi.permissions", "Permessi effettivi", "accessi", "viewer"),
    ("accessi.reviews", "Review NAS", "accessi", "reviewer"),
    ("accessi.export", "Export", "accessi", "reviewer"),
    ("accessi.sync", "Sincronizzazione NAS", "accessi", "admin"),
    ("accessi.snapshots", "Snapshot", "accessi", "admin"),
    ("rete.dashboard", "Dashboard Rete", "rete", "viewer"),
    ("rete.devices", "Dispositivi", "rete", "viewer"),
    ("rete.map", "Mappa di rete", "rete", "viewer"),
    ("rete.alerts", "Alert", "rete", "viewer"),
    ("rete.scan", "Scansione manuale", "rete", "admin"),
    ("rete.export", "Export rete", "rete", "reviewer"),
    ("inventario.dashboard", "Dashboard Inventario", "inventario", "viewer"),
    ("inventario.devices", "Dispositivi IT", "inventario", "viewer"),
    ("inventario.warranties", "Garanzie", "inventario", "viewer"),
    ("inventario.assignments", "Assegnazioni", "inventario", "viewer"),
    ("inventario.import", "Import CSV", "inventario", "admin"),
    ("inventario.export", "Export inventario", "inventario", "reviewer"),
    ("inventario.locations", "Sedi", "inventario", "admin"),
    ("catasto.dashboard", "Dashboard Catasto", "catasto", "viewer"),
    ("catasto.single", "Visura singola", "catasto", "viewer"),
    ("catasto.batch", "Batch Catasto", "catasto", "viewer"),
    ("catasto.documents", "Archivio documenti Catasto", "catasto", "viewer"),
    ("catasto.credentials", "Credenziali SISTER", "catasto", "admin"),
    ("catasto.verifiche", "Verifica territoriale — Consultazione", "catasto", "viewer"),
    ("catasto.verifiche.manage", "Verifica territoriale — Registrazione verifiche", "catasto", "reviewer"),
    ("utenze.dashboard", "Dashboard Utenze", "utenze", "viewer"),
    ("utenze.subjects", "Soggetti Utenze", "utenze", "viewer"),
    ("utenze.import", "Import archivio Utenze", "utenze", "admin"),
    ("utenze.documents", "Documenti Utenze", "utenze", "viewer"),
    ("utenze.export", "Export Utenze", "utenze", "reviewer"),
    ("operazioni.dashboard", "Dashboard Operazioni", "operazioni", "viewer"),
    ("operazioni.operatori", "Operatori", "operazioni", "viewer"),
    ("operazioni.mezzi", "Mezzi", "operazioni", "viewer"),
    ("operazioni.attivita", "Attività", "operazioni", "viewer"),
    ("operazioni.pratiche", "Pratiche", "operazioni", "viewer"),
    ("operazioni.segnalazioni", "Segnalazioni", "operazioni", "viewer"),
    ("operazioni.analisi", "Analisi Operazioni", "operazioni", "viewer"),
    ("operazioni.carte_carburante", "Carte carburante", "operazioni", "viewer"),
    ("operazioni.import", "Import Operazioni", "operazioni", "admin"),
    ("operazioni.export", "Export Operazioni", "operazioni", "reviewer"),
    ("riordino.dashboard", "Dashboard Riordino", "riordino", "viewer"),
    ("riordino.practices", "Pratiche Riordino", "riordino", "viewer"),
    ("riordino.workflow", "Workflow Riordino", "riordino", "viewer"),
    ("riordino.appeals", "Ricorsi Riordino", "riordino", "viewer"),
    ("riordino.issues", "Issue Riordino", "riordino", "viewer"),
    ("riordino.documents", "Documenti Riordino", "riordino", "viewer"),
    ("riordino.gis", "GIS Riordino", "riordino", "viewer"),
    ("riordino.notifications", "Notifiche Riordino", "riordino", "viewer"),
    ("riordino.export", "Export Riordino", "riordino", "reviewer"),
    ("riordino.raccomandate", "Raccomandate Riordino", "riordino", "viewer"),
    ("riordino.raccomandate.manage", "Raccomandate Riordino — Collegamento anagrafiche", "riordino", "reviewer"),
    ("riordino.indagini", "Indagini Riordino", "riordino", "viewer"),
    ("riordino.indagini.manage", "Indagini Riordino — Gestione e lettere", "riordino", "reviewer"),
    ("riordino.config", "Configurazione Riordino", "riordino", "admin"),
    ("ruolo.dashboard", "Ruolo — Dashboard", "ruolo", "viewer"),
    ("ruolo.avvisi", "Ruolo — Avvisi", "ruolo", "viewer"),
    ("ruolo.import", "Ruolo — Import", "ruolo", "admin"),
    ("ruolo.stats", "Ruolo — Statistiche", "ruolo", "viewer"),
    ("ruolo.tributi.view", "Ruolo Tributi — Consultazione", "ruolo", "viewer"),
    ("ruolo.tributi.manage_payments", "Ruolo Tributi — Gestione pagamenti", "ruolo", "admin"),
    ("ruolo.tributi.manage_status", "Ruolo Tributi — Gestione stati", "ruolo", "admin"),
    ("ruolo.tributi.manage_notes", "Ruolo Tributi — Gestione note", "ruolo", "reviewer"),
    ("ruolo.tributi.generate_reminders", "Ruolo Tributi — Generazione solleciti", "ruolo", "reviewer"),
    ("ruolo.tributi.import_payments", "Ruolo Tributi — Import pagamenti", "ruolo", "admin"),
    ("ruolo.tributi.admin", "Ruolo Tributi — Amministrazione", "ruolo", "admin"),
    ("ruolo.scarichi.view", "Ruolo Scarichi — Consultazione", "ruolo", "viewer"),
    ("ruolo.scarichi.manage", "Ruolo Scarichi — Gestione dati e riparti", "ruolo", "reviewer"),
    ("ruolo.scarichi.approve", "Ruolo Scarichi — Approvazione riparti e avvisi", "ruolo", "admin"),
    ("presenze.dashboard", "Giornaliere - Dashboard", "presenze", "viewer"),
    ("presenze.giornaliere", "Giornaliere - Giornaliere", "presenze", "viewer"),
    ("presenze.import", "Giornaliere - Import", "presenze", "admin"),
    ("presenze.sync", "Giornaliere - Sync portale", "presenze", "admin"),
    ("presenze.review", "Giornaliere - Review", "presenze", "reviewer"),
    ("presenze.export", "Giornaliere - Export", "presenze", "reviewer"),
    ("presenze.admin", "Giornaliere - Amministrazione", "presenze", "admin"),
    ("presenze.gate.read", "GATE Presenze - Lettura", "presenze", "viewer"),
    ("presenze.gate.validate", "GATE Presenze - Validazione", "presenze", "reviewer"),
    ("presenze.gate.patch", "GATE Presenze - Correzioni operative", "presenze", "reviewer"),
    ("presenze.gate.resolve_anomaly", "GATE Presenze - Chiusura anomalie", "presenze", "reviewer"),
    ("presenze.gate.export.preview", "GATE Presenze - Preview export", "presenze", "reviewer"),
    ("presenze.gate.export.generate", "GATE Presenze - Generazione export", "presenze", "reviewer"),
    ("presenze.gate.teams.read", "GATE Presenze - Lettura squadre", "presenze", "viewer"),
    ("presenze.gate.teams.manage", "GATE Presenze - Gestione squadre", "presenze", "admin"),
    ("organigramma.read", "Organigramma — Consultazione", "organigramma", "viewer"),
    ("organigramma.manage", "Organigramma — Gestione", "organigramma", "admin"),
    ("dotazioni.view", "Dotazioni — Consultazione", "dotazioni", "viewer"),
    ("dotazioni.manage", "Dotazioni — Gestione beni", "dotazioni", "admin"),
    ("dotazioni.assign", "Dotazioni — Assegnazioni organizzative", "dotazioni", "admin"),
    ("dotazioni.custody", "Dotazioni — Custodia personale", "dotazioni", "admin"),
    ("dotazioni.history", "Dotazioni — Storico custodie", "dotazioni", "viewer"),
]


def create_default_section(db, payload: SectionCreate) -> None:
    section = create_section(db, payload, updated_by_id=None)
    if payload.key == "dotazioni.custody":
        permission = db.query(RoleSectionPermission).filter_by(
            section_id=section.id, role="operator"
        ).one()
        permission.is_granted = True
        db.commit()


def ensure_default_sections(db) -> int:
    created = 0
    for idx, (key, label, module, min_role) in enumerate(DEFAULT_SECTIONS):
        existing = db.query(Section).filter(Section.key == key).one_or_none()
        if existing is not None:
            continue
        create_default_section(
            db,
            SectionCreate(module=module, key=key, label=label, min_role=min_role, sort_order=idx),
        )
        created += 1
    return created


def main() -> None:
    db = SessionLocal()
    try:
        created = ensure_default_sections(db)
    finally:
        db.close()
    print(f"sections_bootstrap_created={created}")


if __name__ == "__main__":
    main()
