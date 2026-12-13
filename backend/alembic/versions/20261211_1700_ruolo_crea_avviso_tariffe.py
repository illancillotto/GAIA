"""Crea avviso: tariffe 2011-2025 ricavate dai ruoli, con il costo base 0668."""

import uuid
from decimal import Decimal

import sqlalchemy as sa

from alembic import op

revision = "20261211_1700"
down_revision = "20261210_1800"
branch_labels = None
depends_on = None

_TABLE = "ruolo_crea_avviso_rates"
_NOTE = "Ricavate dalle righe del ruolo {anno}."
_NOTE_0985 = " L'aliquota 0985 non è ricavabile: nel ruolo non compare per particella."
# anno: (0648 euro/mq, 0985 euro/mq, 0668 euro/ha)
RATES = {
    2011: ("0.00606049", None, "155.352"),
    2012: ("0.00541350", None, "124.044"),
    2013: ("0.00416751", "0.00167195", "106.538"),
    2014: ("0.00416779", "0.00167274", "143.072"),
    2015: ("0.00416693", "0.00208320", "106.543"),
    2016: ("0.00432623", "0.00220289", "102.345"),
    2017: ("0.00430826", "0.00215650", "99.064"),
    2018: ("0.00430433", "0.00214321", "75.500"),
    2019: ("0.00231162", "0.00215994", "74.974"),
    2020: ("0.00353307", "0.00232258", "53.898"),
    2021: ("0.00454205", "0.00285152", "58.348"),
    2022: ("0.00343323", "0.00216689", "45.595"),
    2023: ("0.00302976", "0.00216456", "43.247"),
    2024: ("0.00303292", "0.00216714", "40.312"),
    2025: ("0.00304189", "0.00217241", "40.743"),
}
_rates = sa.table(
    _TABLE,
    sa.column("id", sa.Uuid()),
    sa.column("anno_tributario", sa.Integer()),
    sa.column("aliquota_0648", sa.Numeric(12, 8)),
    sa.column("aliquota_0985", sa.Numeric(12, 8)),
    sa.column("costo_0668", sa.Numeric(10, 3)),
    sa.column("notes", sa.Text()),
    sa.column("updated_by", sa.Integer()),
    sa.column("updated_at", sa.DateTime(timezone=True)),
)


def _values(anno):
    manutenzione, istituzionale, irrigazione = RATES[anno]
    note = _NOTE.format(anno=anno) + ("" if istituzionale else _NOTE_0985)
    return {
        "aliquota_0648": Decimal(manutenzione),
        "aliquota_0985": Decimal(istituzionale) if istituzionale else None,
        "costo_0668": Decimal(irrigazione),
        "notes": note,
        "updated_by": None,
        "updated_at": sa.func.now(),
    }


def upgrade():
    with op.batch_alter_table(_TABLE) as table:
        table.alter_column(
            "aliquota_0648", type_=sa.Numeric(12, 8), existing_type=sa.Numeric(10, 6)
        )
        table.alter_column(
            "aliquota_0985",
            type_=sa.Numeric(12, 8),
            existing_type=sa.Numeric(10, 6),
            nullable=True,
        )
        table.add_column(sa.Column("costo_0668", sa.Numeric(10, 3), nullable=True))
    connection = op.get_bind()
    existing = set(connection.scalars(sa.select(_rates.c.anno_tributario)))
    # Anche gli anni già presenti: i valori del ruolo sostituiscono quelli inseriti per prova.
    for anno in RATES:
        if anno in existing:
            op.execute(
                _rates.update().where(_rates.c.anno_tributario == anno).values(**_values(anno))
            )
        else:
            op.execute(
                _rates.insert().values(id=uuid.uuid4(), anno_tributario=anno, **_values(anno))
            )


def downgrade():
    op.execute(_rates.delete().where(_rates.c.aliquota_0985.is_(None)))
    with op.batch_alter_table(_TABLE) as table:
        table.drop_column("costo_0668")
        table.alter_column(
            "aliquota_0985",
            type_=sa.Numeric(10, 6),
            existing_type=sa.Numeric(12, 8),
            nullable=False,
        )
        table.alter_column(
            "aliquota_0648", type_=sa.Numeric(10, 6), existing_type=sa.Numeric(12, 8)
        )
