"""Scarichi: copie di un avviso definitivo per eredi, coobbligati o nuovo intestatario.

La copia è una nuova riga di ``ruolo_scarichi_notices`` con ``copy_of_id`` verso
l'avviso originale definitivo: stesso numero, stesse posizioni e stessi allegati
congelati, destinatario e qualifica propri, protocollo e voce di Registro propri.

- ``copy_of_id`` (FK sulla stessa tabella, indicizzata);
- ``replaced_at``/``replaced_by``: l'originale sostituito dalle copie, che non parte più;
- ``uq_scarichi_notice_number`` diventa un indice unico parziale sugli originali
  (``copy_of_id IS NULL``): le copie ripetono il numero;
- ``uq_scarichi_notice_copy_recipient``: una sola copia per originale e destinatario;
- ``ck_scarichi_notice_copy_recipient``: una copia ha sempre destinatario e qualifica.

Il downgrade è rifiutato se esistono copie (come 20261201_1215).

Revision ID: 20261214_1700
Revises: 20261214_1600
Create Date: 2026-12-14
"""

import sqlalchemy as sa

from alembic import op

revision = "20261214_1700"
down_revision = "20261214_1600"
branch_labels = None
depends_on = None

NOTICES = "ruolo_scarichi_notices"
ORIGINAL = "copy_of_id IS NULL"
COPY = "copy_of_id IS NOT NULL"
COPY_CHECK = (
    "copy_of_id IS NULL OR (recipient_role IS NOT NULL AND recipient_subject_id IS NOT NULL)"
)


def upgrade():
    with op.batch_alter_table(NOTICES) as batch:
        batch.add_column(sa.Column("copy_of_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("replaced_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("replaced_by", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_scarichi_notice_copy_of", NOTICES, ["copy_of_id"], ["id"])
        batch.create_foreign_key(
            "fk_scarichi_notice_replaced_by", "application_users", ["replaced_by"], ["id"]
        )
        batch.create_check_constraint("ck_scarichi_notice_copy_recipient", COPY_CHECK)
        batch.drop_constraint("uq_scarichi_notice_number", type_="unique")
    op.create_index(f"ix_{NOTICES}_copy_of_id", NOTICES, ["copy_of_id"])
    op.create_index(
        "uq_scarichi_notice_number",
        NOTICES,
        ["notice_number"],
        unique=True,
        postgresql_where=sa.text(ORIGINAL),
        sqlite_where=sa.text(ORIGINAL),
    )
    op.create_index(
        "uq_scarichi_notice_copy_recipient",
        NOTICES,
        ["copy_of_id", "recipient_subject_id"],
        unique=True,
        postgresql_where=sa.text(COPY),
        sqlite_where=sa.text(COPY),
    )


def downgrade():
    """Refused once a copy exists: the notice number would no longer be unique."""
    copies = op.get_bind().scalar(sa.text(f"SELECT COUNT(*) FROM {NOTICES} WHERE {COPY}"))
    if copies:
        raise RuntimeError("Copie per destinatario degli avvisi scarichi: downgrade rifiutato")
    op.drop_index("uq_scarichi_notice_copy_recipient", table_name=NOTICES)
    op.drop_index("uq_scarichi_notice_number", table_name=NOTICES)
    op.drop_index(f"ix_{NOTICES}_copy_of_id", table_name=NOTICES)
    with op.batch_alter_table(NOTICES) as batch:
        batch.create_unique_constraint("uq_scarichi_notice_number", ["notice_number"])
        batch.drop_constraint("ck_scarichi_notice_copy_recipient", type_="check")
        batch.drop_constraint("fk_scarichi_notice_replaced_by", type_="foreignkey")
        batch.drop_constraint("fk_scarichi_notice_copy_of", type_="foreignkey")
        for column in ("replaced_by", "replaced_at", "copy_of_id"):
            batch.drop_column(column)
