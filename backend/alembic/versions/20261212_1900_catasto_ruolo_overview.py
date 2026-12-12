"""catasto: aree a ruolo per la mappa vista da lontano

Sotto lo zoom 13 la mappa non disegna le particelle: un tile ne conterrebbe decine
di migliaia. Le particelle a ruolo (e a ruolo inferito) vengono quindi fuse per
distretto in poche aree, semplificate e divise in pezzi piccoli, nella tabella
``cat_particelle_ruolo_overview`` che Martin pubblica dallo zoom 8 al 12.

``refresh_cat_particelle_ruolo_overview(force)`` ricalcola le aree solo se è cambiata
l'impronta dei dati (numero di particelle a ruolo e ultime modifiche di flag e
geometrie); il backend la chiama periodicamente. Nessun dato esistente viene modificato.

Revision ID: 20261212_1900
Revises: 20261212_1300
Create Date: 2026-12-12
"""

from __future__ import annotations

from alembic import op

revision = "20261212_1900"
down_revision = "20261212_1300"
branch_labels = None
depends_on = None

# Chiave dell'advisory lock: un solo ricalcolo alla volta fra i worker del backend.
REFRESH_LOCK_KEY = 2026121219

_FINGERPRINT = """
SELECT concat_ws(':',
    count(*) FILTER (WHERE c.ha_ruolo),
    count(*) FILTER (WHERE c.ha_ruolo_inferito AND NOT c.ha_ruolo),
    (SELECT max(f.updated_at) FROM cat_particelle_gis_flags f),
    max(p.updated_at)
)
FROM cat_particelle_current c
JOIN cat_particelle p ON p.id = c.id
WHERE c.ha_ruolo OR c.ha_ruolo_inferito
"""


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE cat_particelle_ruolo_overview (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            num_distretto text,
            tipo text NOT NULL CHECK (tipo IN ('ruolo', 'inferito')),
            geometry geometry(POLYGON, 4326) NOT NULL
        )
        """
    )
    op.execute(
        "CREATE INDEX ix_cat_particelle_ruolo_overview_geometry "
        "ON cat_particelle_ruolo_overview USING gist (geometry)"
    )
    op.execute(
        """
        CREATE TABLE cat_particelle_ruolo_overview_state (
            id boolean PRIMARY KEY DEFAULT true CHECK (id),
            fingerprint text,
            refreshed_at timestamptz,
            aree integer NOT NULL DEFAULT 0
        )
        """
    )
    op.execute("INSERT INTO cat_particelle_ruolo_overview_state (id) VALUES (true)")
    op.execute(
        f"""
        CREATE FUNCTION refresh_cat_particelle_ruolo_overview(force boolean DEFAULT false)
        RETURNS integer LANGUAGE plpgsql AS $$
        DECLARE
            current_fingerprint text;
            created integer;
        BEGIN
            IF NOT pg_try_advisory_xact_lock({REFRESH_LOCK_KEY}) THEN
                RETURN -1;
            END IF;
            {_FINGERPRINT.strip()} INTO current_fingerprint;
            IF NOT force AND current_fingerprint IS NOT DISTINCT FROM (
                SELECT fingerprint FROM cat_particelle_ruolo_overview_state
            ) THEN
                RETURN -1;
            END IF;

            DELETE FROM cat_particelle_ruolo_overview;
            -- Buffer di 5 m per unire particelle confinanti, semplificazione a 10 m:
            -- da lontano un pixel copre decine di metri.
            WITH aree AS (
                SELECT c.num_distretto,
                       CASE WHEN c.ha_ruolo THEN 'ruolo' ELSE 'inferito' END AS tipo,
                       ST_SimplifyPreserveTopology(
                           ST_Union(ST_Buffer(ST_Transform(c.geometry, 3857), 5)), 10
                       ) AS geometry
                FROM cat_particelle_current c
                WHERE (c.ha_ruolo OR c.ha_ruolo_inferito) AND c.geometry IS NOT NULL
                GROUP BY 1, 2
            )
            INSERT INTO cat_particelle_ruolo_overview (num_distretto, tipo, geometry)
            SELECT a.num_distretto, a.tipo, ST_Transform(part, 4326)
            FROM aree a
            CROSS JOIN LATERAL ST_Subdivide(ST_CollectionExtract(ST_MakeValid(a.geometry), 3), 256) AS part
            WHERE NOT ST_IsEmpty(part);
            GET DIAGNOSTICS created = ROW_COUNT;

            UPDATE cat_particelle_ruolo_overview_state
            SET fingerprint = current_fingerprint, refreshed_at = now(), aree = created;
            RETURN created;
        END;
        $$
        """
    )
    op.execute("SELECT refresh_cat_particelle_ruolo_overview(true)")
    op.execute("ANALYZE cat_particelle_ruolo_overview")


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS refresh_cat_particelle_ruolo_overview(boolean)")
    op.execute("DROP TABLE IF EXISTS cat_particelle_ruolo_overview_state")
    op.execute("DROP TABLE IF EXISTS cat_particelle_ruolo_overview")
