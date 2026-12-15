"""Correzione delle geometrie convertite da Gauss-Boaga senza il cambio di datum.

L'import di aprile 2026 ha trattato le coordinate EPSG:3003 come se Monte Mario e WGS84
avessero lo stesso datum: particelle e distretti sono finiti circa 76 m a sud-est. Qui la
conversione viene annullata e rifatta con il datum giusto, solo dove i dati lo provano:

- un batch di particelle è ammesso se le sue particelle poi riallineate all'Agenzia delle
  Entrate, corrette allo stesso modo, coincidono con la geometria AdE;
- un distretto è ammesso se i suoi vertici, corretti, cadono sui confini AdE.

Le geometrie precedenti restano nello storico, da cui ``rollback`` le ripristina.
Le funzioni non eseguono il commit.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

REASON = "correzione_datum_3003"
DISTRICT_BACKUP = "prima_correzione_datum_3003"

CONTROL_SAMPLE = 5000
MIN_CONTROL = 20
MIN_SHIFT_M = 50.0
MAX_RESIDUAL_M = 1.0
DISTRICT_SAMPLE = 400
MIN_DISTRICT_GAIN = 0.05


def _corrected(column: str) -> str:
    # Senza cambio di datum i valori salvati sono longitudine e latitudine Monte Mario
    # (EPSG:4265) etichettate WGS84: basta dichiararle come tali e convertirle.
    return f"ST_Transform(ST_SetSRID({column}, 4265), 4326)"


def _corrected_polygon(column: str) -> str:
    polygon = f"ST_Multi(ST_CollectionExtract(ST_MakeValid({_corrected(column)}), 3))"
    # Una particella degenere, senza area, resta com'è invece di diventare vuota.
    return f"CASE WHEN ST_IsEmpty({polygon}) THEN {_corrected(column)} ELSE {polygon} END"


_PENDING_PARCELS = f"""
    p.source_type = 'shapefile' AND p.is_current AND p.geometry IS NOT NULL
    AND NOT EXISTS (
        SELECT 1 FROM cat_particelle_history done
        WHERE done.particella_id = p.id AND done.change_reason = '{REASON}'
    )
"""

_BATCHES_SQL = f"""
    SELECT p.import_batch_id AS batch_id, count(*) AS particelle
    FROM cat_particelle p
    WHERE p.import_batch_id IS NOT NULL AND {_PENDING_PARCELS}
    GROUP BY p.import_batch_id
    ORDER BY p.import_batch_id
"""

# Particelle dello stesso batch già riallineate all'AdE, con forma praticamente invariata.
_CONTROL_SQL = f"""
    WITH control AS (
        SELECT ST_Transform(ST_Centroid(h.geometry), 32632) AS before,
               ST_Transform(ST_Centroid({_corrected("h.geometry")}), 32632) AS after,
               ST_Transform(ST_Centroid(p.geometry), 32632) AS ade
        FROM cat_particelle_history h
        JOIN cat_particelle p ON p.id = h.particella_id
        WHERE p.import_batch_id = :batch_id
          AND p.source_type = 'ade_wfs'
          AND h.change_reason = 'ade_wfs_alignment'
          AND h.geometry IS NOT NULL AND p.geometry IS NOT NULL
          AND abs(ST_Area(h.geometry) - ST_Area(p.geometry)) < 0.02 * ST_Area(p.geometry)
        ORDER BY h.history_id
        LIMIT :sample
    )
    SELECT count(*) AS campione,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY ST_Distance(before, ade)) AS scarto_m,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY ST_Distance(after, ade)) AS residuo_m
    FROM control
"""


def _on_ade_boundary(column: str) -> str:
    return f"""
        EXISTS (
            SELECT 1 FROM cat_ade_particelle a
            WHERE a.geometry && ST_Expand({column}, 0.00001)
              AND ST_DWithin(
                  ST_Boundary(ST_Transform(a.geometry, 32632)), ST_Transform({column}, 32632), 0.5
              )
        )
    """


_DISTRICTS_SQL = f"""
    WITH points AS (
        SELECT d.id, dump.path, dump.geom AS pt,
               row_number() OVER (PARTITION BY d.id ORDER BY dump.path) AS position,
               count(*) OVER (PARTITION BY d.id) AS total
        FROM cat_distretti d CROSS JOIN LATERAL ST_DumpPoints(d.geometry) AS dump
        WHERE d.geometry IS NOT NULL
    ),
    sampled AS MATERIALIZED (
        SELECT id, pt, {_corrected("pt")} AS fixed
        FROM points
        WHERE position % greatest(total / :sample, 1) = 0
    ),
    scores AS (
        SELECT id,
               avg(({_on_ade_boundary("pt")})::int) AS prima,
               avg(({_on_ade_boundary("fixed")})::int) AS dopo
        FROM sampled
        GROUP BY id
    )
    SELECT d.id, d.num_distretto, s.prima::float AS prima, s.dopo::float AS dopo
    FROM scores s JOIN cat_distretti d ON d.id = s.id
    ORDER BY d.num_distretto
"""


def _audit_batch(db: Session, row: Any) -> dict[str, Any]:
    control = db.execute(
        text(_CONTROL_SQL), {"batch_id": row.batch_id, "sample": CONTROL_SAMPLE}
    ).one()
    eligible = (
        control.campione >= MIN_CONTROL
        and control.scarto_m >= MIN_SHIFT_M
        and control.residuo_m <= MAX_RESIDUAL_M
    )
    return {
        "batch_id": str(row.batch_id),
        "particelle": row.particelle,
        "campione": control.campione,
        "scarto_m": control.scarto_m,
        "residuo_m": control.residuo_m,
        "da_correggere": eligible,
    }


def audit(db: Session) -> dict[str, Any]:
    """Elenca batch e distretti con le prove dello spostamento, senza scrivere nulla."""
    batches = [_audit_batch(db, row) for row in db.execute(text(_BATCHES_SQL)).all()]
    districts = [
        {
            "id": str(row.id),
            "num_distretto": row.num_distretto,
            "vertici_su_ade_prima": round(row.prima, 3),
            "vertici_su_ade_dopo": round(row.dopo, 3),
            "da_correggere": row.dopo - row.prima >= MIN_DISTRICT_GAIN,
        }
        for row in db.execute(text(_DISTRICTS_SQL), {"sample": DISTRICT_SAMPLE}).all()
    ]
    return {
        "batches": batches,
        "distretti": districts,
        "particelle_da_correggere": sum(b["particelle"] for b in batches if b["da_correggere"]),
        "distretti_da_correggere": sum(d["da_correggere"] for d in districts),
    }


def _correct_parcels(db: Session, batch_ids: list[str]) -> int:
    db.execute(
        text(
            f"""
            INSERT INTO cat_particelle_history (
                history_id, particella_id, comune_id, national_code, cod_comune_capacitas,
                codice_catastale, foglio, particella, subalterno, superficie_mq,
                superficie_grafica_mq, num_distretto, geometry, valid_from, valid_to,
                changed_at, change_reason
            )
            SELECT gen_random_uuid(), p.id, p.comune_id, p.national_code, p.cod_comune_capacitas,
                   p.codice_catastale, p.foglio, p.particella, p.subalterno, p.superficie_mq,
                   p.superficie_grafica_mq, p.num_distretto, p.geometry, p.valid_from,
                   CURRENT_DATE, now(), '{REASON}'
            FROM cat_particelle p
            WHERE p.import_batch_id = ANY(CAST(:batch_ids AS uuid[])) AND {_PENDING_PARCELS}
            """
        ),
        {"batch_ids": batch_ids},
    )
    return db.execute(
        text(
            f"""
            UPDATE cat_particelle p
            SET geometry = {_corrected_polygon("h.geometry")}, updated_at = now()
            FROM cat_particelle_history h
            WHERE h.particella_id = p.id
              AND h.change_reason = '{REASON}'
              AND p.import_batch_id = ANY(CAST(:batch_ids AS uuid[]))
              AND p.geometry = h.geometry
            """
        ),
        {"batch_ids": batch_ids},
    ).rowcount


def _correct_districts(db: Session, district_ids: list[str]) -> int:
    params = {"ids": district_ids}
    db.execute(
        text(
            """
            UPDATE cat_distretti_geometry_versions
            SET is_current = false, valid_to = CURRENT_DATE
            WHERE is_current AND distretto_id = ANY(CAST(:ids AS uuid[]))
            """
        ),
        params,
    )
    insert_version = """
        INSERT INTO cat_distretti_geometry_versions (
            id, distretto_id, source_filename, num_distretto, nome_distretto, geometry,
            valid_from, valid_to, is_current, created_at
        )
        SELECT gen_random_uuid(), d.id, '{source}', d.num_distretto, d.nome_distretto, d.geometry,
               CURRENT_DATE, {valid_to}, {is_current}, now()
        FROM cat_distretti d
        WHERE d.id = ANY(CAST(:ids AS uuid[]))
    """
    db.execute(
        text(
            insert_version.format(
                source=DISTRICT_BACKUP, valid_to="CURRENT_DATE", is_current="false"
            )
        ),
        params,
    )
    updated = db.execute(
        text(
            f"""
            UPDATE cat_distretti d
            SET geometry = {_corrected_polygon("d.geometry")}, updated_at = now()
            WHERE d.id = ANY(CAST(:ids AS uuid[]))
            """
        ),
        params,
    ).rowcount
    db.execute(
        text(insert_version.format(source=REASON, valid_to="NULL", is_current="true")), params
    )
    return updated


def _refresh_overview(db: Session) -> int:
    return db.execute(text("SELECT refresh_cat_particelle_ruolo_overview(true)")).scalar_one()


def apply_correction(db: Session, report: dict[str, Any]) -> dict[str, int]:
    """Corregge batch e distretti ammessi da ``audit`` e ricalcola le aree a ruolo."""
    batch_ids = [b["batch_id"] for b in report["batches"] if b["da_correggere"]]
    district_ids = [d["id"] for d in report["distretti"] if d["da_correggere"]]
    return {
        "particelle": _correct_parcels(db, batch_ids),
        "distretti": _correct_districts(db, district_ids),
        "aree_ruolo": _refresh_overview(db),
    }


def _restore_parcels(db: Session) -> int:
    # Una geometria cambiata dopo la correzione (nuovo import, AdE) non va sovrascritta.
    return db.execute(
        text(
            f"""
            WITH restored AS (
                UPDATE cat_particelle p
                SET geometry = h.geometry, updated_at = now()
                FROM cat_particelle_history h
                WHERE h.particella_id = p.id
                  AND h.change_reason = '{REASON}'
                  AND p.geometry = {_corrected_polygon("h.geometry")}
                RETURNING h.history_id
            )
            DELETE FROM cat_particelle_history h USING restored r
            WHERE h.history_id = r.history_id
            """
        )
    ).rowcount


def _restore_districts(db: Session) -> int:
    restored = list(
        db.execute(
            text(
                f"""
                UPDATE cat_distretti d
                SET geometry = old.geometry, updated_at = now()
                FROM cat_distretti_geometry_versions old, cat_distretti_geometry_versions fixed
                WHERE old.distretto_id = d.id AND old.source_filename = '{DISTRICT_BACKUP}'
                  AND fixed.distretto_id = d.id AND fixed.source_filename = '{REASON}'
                  AND fixed.is_current AND d.geometry = fixed.geometry
                RETURNING d.id
                """
            )
        ).scalars()
    )
    params = {"ids": restored}
    db.execute(
        text(
            f"""
            DELETE FROM cat_distretti_geometry_versions
            WHERE distretto_id = ANY(CAST(:ids AS uuid[]))
              AND source_filename IN ('{REASON}', '{DISTRICT_BACKUP}')
            """
        ),
        params,
    )
    db.execute(
        text(
            """
            UPDATE cat_distretti_geometry_versions v
            SET is_current = true, valid_to = NULL
            WHERE v.id IN (
                SELECT DISTINCT ON (distretto_id) id
                FROM cat_distretti_geometry_versions
                WHERE distretto_id = ANY(CAST(:ids AS uuid[]))
                ORDER BY distretto_id, created_at DESC, valid_from DESC
            )
            """
        ),
        params,
    )
    return len(restored)


def rollback(db: Session) -> dict[str, int]:
    """Rimette le geometrie precedenti dove la correzione è ancora quella in uso."""
    return {
        "particelle": _restore_parcels(db),
        "distretti": _restore_districts(db),
        "aree_ruolo": _refresh_overview(db),
    }
