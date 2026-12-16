"""Vista «Particelle a ruolo» 2022-2025 per QGIS Desktop.

``ruolo_particelle_mappa`` ha una riga per ogni riga di ruolo collegata a una particella
corrente, con intestatario, codice fiscale e importi. Contiene dati personali: nessun
grant qui, la lettura passa solo dalle viste ``gis_qgis`` concesse al singolo utente.

Il downgrade rimuove con CASCADE anche la vista ``gis_qgis`` derivata, ricreata al
successivo «Apri in QGIS».

Revision ID: 20261216_1100
Revises: 20261215_1000
Create Date: 2026-12-16
"""

from alembic import op

revision = "20261216_1100"
down_revision = "20261215_1000"
branch_labels = None
depends_on = None


def upgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(
        """
        CREATE VIEW ruolo_particelle_mappa AS
        SELECT r.id,
               r.anno_tributario AS anno,
               a.nominativo_raw AS nominativo,
               upper(btrim(a.codice_fiscale_raw)) AS codice_fiscale,
               c.nome_comune AS comune,
               c.foglio,
               c.particella,
               r.subalterno,
               r.distretto,
               r.coltura,
               r.sup_irrigata_ha,
               r.importo_manut,
               r.importo_irrig,
               r.importo_ist,
               c.geometry
        FROM ruolo_particelle r
        JOIN ruolo_partite p ON p.id = r.partita_id
        JOIN ruolo_avvisi a ON a.id = p.avviso_id
        JOIN cat_particelle c ON c.id = r.cat_particella_id
        WHERE r.anno_tributario BETWEEN 2022 AND 2025
          AND c.is_current
          AND c.suppressed IS FALSE
          AND c.geometry IS NOT NULL
        """
    )


def downgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute("DROP VIEW IF EXISTS ruolo_particelle_mappa CASCADE")
