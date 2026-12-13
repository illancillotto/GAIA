"""Unisce i rami nati da 20261210_1000: categorie scarichi e avvisi Presenze da GATE.

20261210_1400 era gia applicata in produzione quando 20261210_1200 e entrata in main,
quindi non si puo cambiarne il genitore: questa revisione vuota riunisce i due rami.
"""

revision = "20261210_1500"
down_revision = ("20261210_1200", "20261210_1400")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
