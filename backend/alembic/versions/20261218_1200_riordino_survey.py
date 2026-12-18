"""Riordino: indagine sugli intestatari di un distretto.

- ``riordino_surveys``: l'indagine, con i testi della lettera e della dichiarazione;
- ``riordino_survey_parcels``: le particelle del distretto quando l'indagine è stata creata;
- ``riordino_survey_contacts``: le persone, una riga per codice fiscale;
- ``riordino_survey_contact_parcels``: chi è intestatario di che cosa;
- ``riordino_survey_declarations``: la dichiarazione firmata in ufficio;
- ``ruolo_poste_dispatch_items``: una spedizione può nascere anche da una persona
  dell'indagine. L'origine resta una sola fra sollecito, avviso scarichi e indagine.

Revision ID: 20261218_1200
Revises: 20261217_1500
Create Date: 2026-12-18
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20261218_1200"
down_revision = "20261217_1500"
branch_labels = None
depends_on = None

SURVEYS = "riordino_surveys"
PARCELS = "riordino_survey_parcels"
CONTACTS = "riordino_survey_contacts"
LINKS = "riordino_survey_contact_parcels"
DECLARATIONS = "riordino_survey_declarations"
ITEMS = "ruolo_poste_dispatch_items"
ONE_SOURCE = "ck_poste_dispatch_item_one_source"
JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def _timestamps():
    return [
        sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
        for name in ("created_at", "updated_at")
    ]


def _create_surveys():
    op.create_table(
        SURVEYS,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("district_code", sa.String(20), nullable=False),
        sa.Column("district_name", sa.String(200)),
        sa.Column("letter_area", JSON, nullable=False),
        sa.Column("letter_config", JSON, nullable=False),
        sa.Column("declaration_config", JSON, nullable=False),
        sa.Column(
            "created_by", sa.Integer(), sa.ForeignKey("application_users.id"), nullable=False
        ),
        *_timestamps(),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
    )
    op.create_index(f"ix_{SURVEYS}_district_code", SURVEYS, ["district_code"])


def _survey_fk():
    return sa.Column(
        "survey_id", sa.Uuid(), sa.ForeignKey(f"{SURVEYS}.id", ondelete="CASCADE"), nullable=False
    )


def _create_parcels():
    op.create_table(
        PARCELS,
        sa.Column("id", sa.Uuid(), primary_key=True),
        _survey_fk(),
        sa.Column(
            "cat_particella_id", sa.Uuid(), sa.ForeignKey("cat_particelle.id", ondelete="SET NULL")
        ),
        sa.Column("comune", sa.String(100), nullable=False),
        sa.Column("sezione", sa.String(10)),
        sa.Column("foglio", sa.String(10), nullable=False),
        sa.Column("particella", sa.String(20), nullable=False),
        sa.Column("sub", sa.String(20)),
        sa.Column("maglia", sa.String(64)),
        sa.Column("lotto", sa.String(64)),
        sa.Column("riordino_code", sa.String(64)),
        sa.Column("area_sqm", sa.Numeric(14, 2)),
        sa.Column("in_letter_area", sa.Boolean(), nullable=False),
    )
    op.create_index(f"ix_{PARCELS}_survey_id", PARCELS, ["survey_id"])


def _create_contacts():
    op.create_table(
        CONTACTS,
        sa.Column("id", sa.Uuid(), primary_key=True),
        _survey_fk(),
        sa.Column("subject_id", sa.Uuid(), sa.ForeignKey("ana_subjects.id", ondelete="SET NULL")),
        sa.Column("tax_code", sa.String(32), nullable=False),
        sa.Column("catasto_codes", JSON, nullable=False),
        sa.Column("kind", sa.String(2), nullable=False),
        sa.Column("display_name", sa.String(512), nullable=False),
        sa.Column("last_name", sa.String(255)),
        sa.Column("first_name", sa.String(255)),
        sa.Column("birth_date", sa.Date()),
        sa.Column("birth_place", sa.String(255)),
        sa.Column("address", sa.String(255)),
        sa.Column("city", sa.String(255)),
        sa.Column("cap", sa.String(16)),
        sa.Column("province", sa.String(2)),
        sa.Column("phone", sa.String(64)),
        sa.Column("email", sa.String(255)),
        sa.Column("deceased", sa.Boolean(), nullable=False),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("selected_for_letter", sa.Boolean(), nullable=False),
        sa.Column("notes", sa.Text()),
        *_timestamps(),
        sa.UniqueConstraint("survey_id", "tax_code", name="uq_riordino_survey_contact_tax_code"),
        sa.CheckConstraint("kind IN ('PF','PG')", name="ck_riordino_survey_contact_kind"),
        sa.CheckConstraint(
            "source IN ('catasto','puntofisco','manuale')",
            name="ck_riordino_survey_contact_source",
        ),
    )
    op.create_index(f"ix_{CONTACTS}_survey_id", CONTACTS, ["survey_id"])
    op.create_index(f"ix_{CONTACTS}_subject_id", CONTACTS, ["subject_id"])


def _create_links():
    op.create_table(
        LINKS,
        sa.Column(
            "contact_id",
            sa.Uuid(),
            sa.ForeignKey(f"{CONTACTS}.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "parcel_id",
            sa.Uuid(),
            sa.ForeignKey(f"{PARCELS}.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_index(f"ix_{LINKS}_parcel_id", LINKS, ["parcel_id"])


def _create_declarations():
    op.create_table(
        DECLARATIONS,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "contact_id",
            sa.Uuid(),
            sa.ForeignKey(f"{CONTACTS}.id", ondelete="RESTRICT"),
            nullable=False,
            unique=True,
        ),
        sa.Column("parcels_text", sa.Text(), nullable=False),
        sa.Column("provenance", sa.Text(), nullable=False),
        sa.Column("possession_over_20_years", sa.Boolean(), nullable=False),
        sa.Column("authorizes_merge", sa.Boolean(), nullable=False),
        sa.Column("place", sa.String(100)),
        sa.Column("signed_on", sa.Date()),
        sa.Column("official_name", sa.String(200)),
        sa.Column("signed_pdf", sa.LargeBinary()),
        sa.Column("signed_filename", sa.String(255)),
        sa.Column(
            "updated_by", sa.Integer(), sa.ForeignKey("application_users.id"), nullable=False
        ),
        *_timestamps(),
    )


def upgrade():
    _create_surveys()
    _create_parcels()
    _create_contacts()
    _create_links()
    _create_declarations()
    with op.batch_alter_table(ITEMS) as batch:
        batch.add_column(sa.Column("riordino_contact_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            "fk_poste_dispatch_item_riordino_contact",
            CONTACTS,
            ["riordino_contact_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch.create_index(f"ix_{ITEMS}_riordino_contact_id", ["riordino_contact_id"])
        batch.drop_constraint(ONE_SOURCE, type_="check")
        batch.create_check_constraint(
            ONE_SOURCE,
            "(CASE WHEN batch_item_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN scarichi_notice_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN riordino_contact_id IS NULL THEN 0 ELSE 1 END) = 1",
        )


def downgrade():
    """Refused while a survey or one of its Poste items exists: both would be lost."""
    bind = op.get_bind()
    items = bind.scalar(
        sa.text(f"SELECT COUNT(*) FROM {ITEMS} WHERE riordino_contact_id IS NOT NULL")
    )
    if items or bind.scalar(sa.text(f"SELECT COUNT(*) FROM {SURVEYS}")):
        raise RuntimeError("Indagini Riordino presenti: downgrade rifiutato")
    with op.batch_alter_table(ITEMS) as batch:
        batch.drop_constraint(ONE_SOURCE, type_="check")
        batch.drop_index(f"ix_{ITEMS}_riordino_contact_id")
        batch.drop_constraint("fk_poste_dispatch_item_riordino_contact", type_="foreignkey")
        batch.drop_column("riordino_contact_id")
        batch.create_check_constraint(
            ONE_SOURCE, "(batch_item_id IS NULL) <> (scarichi_notice_id IS NULL)"
        )
    for table in (DECLARATIONS, LINKS, CONTACTS, PARCELS, SURVEYS):
        op.drop_table(table)
