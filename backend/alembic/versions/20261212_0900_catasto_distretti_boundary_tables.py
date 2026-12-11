"""catasto: precomputed district boundaries and parcel index on irrigation users

La vista ``cat_distretti_boundaries`` ricalcolava i confini di tutti i distretti
a ogni tile. I confini sono ora salvati in due tabelle, aggiornate da un trigger
quando cambia la geometria del distretto:

- ``cat_distretti_boundary_lines``: un confine per distretto, usato dalla vista;
- ``cat_distretti_boundary_parts``: lo stesso confine in tratti brevi indicizzati,
  pubblicato da Martin tramite ``cat_distretti_boundary_tiles``.

Revision ID: 20261212_0900
Revises: 20261211_1400
Create Date: 2026-12-11
"""

from __future__ import annotations

from alembic import op

revision = "20261212_0900"
down_revision = "20261211_1400"
branch_labels = None
depends_on = None

_BOUNDARY_GEOMETRY = """
ST_Multi(
    ST_CollectionExtract(
        ST_Boundary(ST_UnaryUnion(ST_CollectionExtract(ST_MakeValid({geometry}), 3))),
        2
    )
)::geometry(MULTILINESTRING, 4326)
"""


def _create_tables() -> None:
    op.execute(
        """
        CREATE TABLE cat_distretti_boundary_lines (
            distretto_id uuid PRIMARY KEY REFERENCES cat_distretti(id) ON DELETE CASCADE,
            geometry geometry(MULTILINESTRING, 4326) NOT NULL
        )
        """
    )
    op.execute(
        """
        CREATE TABLE cat_distretti_boundary_parts (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            distretto_id uuid NOT NULL REFERENCES cat_distretti(id) ON DELETE CASCADE,
            geometry geometry(MULTILINESTRING, 4326) NOT NULL
        )
        """
    )
    op.execute(
        "CREATE INDEX ix_cat_distretti_boundary_parts_distretto_id "
        "ON cat_distretti_boundary_parts (distretto_id)"
    )


def _create_refresh_trigger() -> None:
    op.execute(
        f"""
        CREATE FUNCTION refresh_cat_distretto_boundary(target_id uuid) RETURNS void
        LANGUAGE plpgsql AS $$
        BEGIN
            DELETE FROM cat_distretti_boundary_lines WHERE distretto_id = target_id;
            DELETE FROM cat_distretti_boundary_parts WHERE distretto_id = target_id;

            INSERT INTO cat_distretti_boundary_lines (distretto_id, geometry)
            SELECT d.id, {_BOUNDARY_GEOMETRY.format(geometry="d.geometry")}
            FROM cat_distretti d
            WHERE d.id = target_id AND d.geometry IS NOT NULL AND NOT ST_IsEmpty(d.geometry);

            INSERT INTO cat_distretti_boundary_parts (distretto_id, geometry)
            SELECT l.distretto_id, ST_Multi(part)
            FROM cat_distretti_boundary_lines l
            CROSS JOIN LATERAL ST_Subdivide(l.geometry, 256) AS part
            WHERE l.distretto_id = target_id;
        END;
        $$
        """
    )
    op.execute(
        """
        CREATE FUNCTION cat_distretti_boundary_refresh_trigger() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP = 'INSERT' OR OLD.geometry IS DISTINCT FROM NEW.geometry THEN
                PERFORM refresh_cat_distretto_boundary(NEW.id);
            END IF;
            RETURN NULL;
        END;
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER cat_distretti_boundary_refresh_trg
        AFTER INSERT OR UPDATE OF geometry ON cat_distretti
        FOR EACH ROW EXECUTE FUNCTION cat_distretti_boundary_refresh_trigger()
        """
    )


def upgrade() -> None:
    _create_tables()
    _create_refresh_trigger()
    op.execute("SELECT refresh_cat_distretto_boundary(id) FROM cat_distretti")
    op.execute(
        "CREATE INDEX ix_cat_distretti_boundary_parts_geometry "
        "ON cat_distretti_boundary_parts USING gist (geometry)"
    )
    op.execute("ANALYZE cat_distretti_boundary_parts")
    op.execute(
        """
        CREATE OR REPLACE VIEW cat_distretti_boundaries AS
        SELECT d.id, d.num_distretto, d.nome_distretto, d.attivo, l.geometry
        FROM cat_distretti d
        JOIN cat_distretti_boundary_lines l ON l.distretto_id = d.id
        """
    )
    op.execute(
        """
        CREATE VIEW cat_distretti_boundary_tiles AS
        SELECT d.id, d.num_distretto, d.nome_distretto, d.attivo, p.geometry
        FROM cat_distretti_boundary_parts p
        JOIN cat_distretti d ON d.id = p.distretto_id
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_cat_utenze_irrigue_particella_id "
        "ON cat_utenze_irrigue (particella_id)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_cat_utenze_irrigue_particella_id")
    op.execute(
        f"""
        CREATE OR REPLACE VIEW cat_distretti_boundaries AS
        SELECT d.id, d.num_distretto, d.nome_distretto, d.attivo,
               {_BOUNDARY_GEOMETRY.format(geometry="d.geometry")} AS geometry
        FROM cat_distretti d
        WHERE d.geometry IS NOT NULL AND NOT ST_IsEmpty(d.geometry)
        """
    )
    op.execute("DROP VIEW cat_distretti_boundary_tiles")
    op.execute("DROP TRIGGER cat_distretti_boundary_refresh_trg ON cat_distretti")
    op.execute("DROP FUNCTION cat_distretti_boundary_refresh_trigger()")
    op.execute("DROP FUNCTION refresh_cat_distretto_boundary(uuid)")
    op.execute("DROP TABLE cat_distretti_boundary_parts")
    op.execute("DROP TABLE cat_distretti_boundary_lines")
