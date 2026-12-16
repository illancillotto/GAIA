"""Registro avvisi: annullo di un tentativo di spedizione registrato per errore.

- ``ruolo_notice_attempts`` riceve ``cancelled_at``, ``cancelled_by`` e
  ``cancellation_reason``, tutti nulli oppure tutti valorizzati: la riga originale
  resta leggibile, l'annullo la marca soltanto.
- La raccomandata resta unica solo fra i tentativi attivi: un tentativo annullato
  libera la raccomandata per una registrazione corretta.
- Su PostgreSQL un trigger rende l'annullo definitivo e lascia immutabili i dati
  originali del tentativo annullato.
- ``gaia_comm_cross_channel``: una raccomandata annullata non vale più come
  spedizione postale già avvenuta.

Revision ID: 20261214_1500
Revises: 20261214_1100
Create Date: 2026-12-14
"""

from pathlib import Path

import sqlalchemy as sa
from alembic.util import load_python_file

from alembic import op

revision = "20261214_1500"
down_revision = "20261214_1100"
branch_labels = None
depends_on = None

TABLE = "ruolo_notice_attempts"
INDEX = "uq_notice_attempt_registered_mail_active"
CHECK = "ck_notice_attempt_cancellation"
_CANCELLATION = (
    "(cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL) "
    "OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL "
    "AND cancellation_reason IS NOT NULL AND length(trim(cancellation_reason)) > 0)"
)
_PG_UNIQUE = "ruolo_notice_attempts_registered_mail_id_key"
_SQLITE_UNIQUE = "uq_ruolo_notice_attempts_registered_mail_id"
_NAMING = {"uq": "uq_%(table_name)s_%(column_0_name)s"}
_POSTAL_ATTEMPT = "AND a.channel IN ('posta','raccomandata') AND a.registered_mail_id IS NOT NULL)"
_ACTIVE_POSTAL_ATTEMPT = (
    "AND a.channel IN ('posta','raccomandata') AND a.registered_mail_id IS NOT NULL"
    " AND a.cancelled_at IS NULL)"
)
_IMMUTABLE = """
CREATE OR REPLACE FUNCTION gaia_notice_attempt_cancellation_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.cancelled_at IS NOT NULL AND (
        (NEW.cancelled_at, NEW.cancelled_by, NEW.cancellation_reason, NEW.source_system,
         NEW.source_key, NEW.channel, NEW.tracking_code, NEW.sent_at, NEW.registered_mail_id)
        IS DISTINCT FROM
        (OLD.cancelled_at, OLD.cancelled_by, OLD.cancellation_reason, OLD.source_system,
         OLD.source_key, OLD.channel, OLD.tracking_code, OLD.sent_at, OLD.registered_mail_id))
    THEN RAISE EXCEPTION 'Cancelled notice attempt is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER gaia_notice_attempt_cancellation_guard BEFORE UPDATE ON ruolo_notice_attempts
FOR EACH ROW EXECUTE FUNCTION gaia_notice_attempt_cancellation_guard();
"""


def _previous():
    return load_python_file(str(Path(__file__).parent), "20261214_1100_scarichi_pec_poste_guard.py")


def guard():
    text = _previous().guard()
    if text.count(_POSTAL_ATTEMPT) != 1:
        raise RuntimeError("Unexpected communication reservation function")
    return text.replace(_POSTAL_ATTEMPT, _ACTIVE_POSTAL_ATTEMPT)


def _registered_mail_unique(bind) -> str:
    # PostgreSQL named it at creation; SQLite reflects it unnamed (see _NAMING).
    for constraint in sa.inspect(bind).get_unique_constraints(TABLE):
        if constraint["column_names"] == ["registered_mail_id"]:
            return constraint["name"] or _SQLITE_UNIQUE
    raise RuntimeError("Vincolo di unicita della raccomandata non trovato")


def upgrade():
    bind = op.get_bind()
    unique = _registered_mail_unique(bind)
    with op.batch_alter_table(TABLE, naming_convention=_NAMING) as batch:
        batch.add_column(sa.Column("cancelled_at", sa.DateTime(timezone=True)))
        batch.add_column(
            sa.Column(
                "cancelled_by",
                sa.Integer(),
                sa.ForeignKey(
                    "application_users.id",
                    name="fk_notice_attempt_cancelled_by",
                    ondelete="RESTRICT",
                ),
            )
        )
        batch.add_column(sa.Column("cancellation_reason", sa.Text()))
        batch.create_check_constraint(CHECK, _CANCELLATION)
        batch.drop_constraint(unique, type_="unique")
    op.create_index(
        INDEX,
        TABLE,
        ["registered_mail_id"],
        unique=True,
        postgresql_where=sa.text("cancelled_at IS NULL"),
        sqlite_where=sa.text("cancelled_at IS NULL"),
    )
    if bind.dialect.name == "postgresql":
        op.execute(_IMMUTABLE)
        op.execute(guard())


def downgrade():
    bind = op.get_bind()
    cancelled = sa.text(f"SELECT 1 FROM {TABLE} WHERE cancelled_at IS NOT NULL LIMIT 1")
    if bind.execute(cancelled).first():
        raise RuntimeError("Sono presenti tentativi annullati: il downgrade li renderebbe validi")
    if bind.dialect.name == "postgresql":
        op.execute(_previous().guard())
        op.execute(f"DROP TRIGGER gaia_notice_attempt_cancellation_guard ON {TABLE}")
        op.execute("DROP FUNCTION gaia_notice_attempt_cancellation_guard()")
    op.drop_index(INDEX, table_name=TABLE)
    with op.batch_alter_table(TABLE) as batch:
        batch.create_unique_constraint(_PG_UNIQUE, ["registered_mail_id"])
        batch.drop_constraint(CHECK, type_="check")
        batch.drop_constraint("fk_notice_attempt_cancelled_by", type_="foreignkey")
        batch.drop_column("cancellation_reason")
        batch.drop_column("cancelled_by")
        batch.drop_column("cancelled_at")
