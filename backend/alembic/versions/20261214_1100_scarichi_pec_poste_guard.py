"""Scarichi: la PEC e la raccomandata dello stesso avviso non si bloccano a vicenda.

Per gli avvisi scarichi l'ufficio ha deciso (9 dicembre 2026) che lo stesso avviso
può partire sia via PEC sia con raccomandata. La funzione ``gaia_comm_cross_channel``
applicava invece agli scarichi la regola dei ruoli:

- una raccomandata scarichi non ancora spedita (``scarichi_notice_id``, senza
  ``batch_item_id``) impediva di approvare la PEC dello stesso numero avviso;
- una PEC scarichi approvata, anche già consegnata, impediva di prenotare la
  raccomandata.

La nuova versione salta questi due controlli solo per gli scarichi: messaggi con
``source_module = 'scarichi'`` e voci Poste con ``scarichi_notice_id``. Restano
invariati, anche per gli scarichi, il lock per numero avviso, l'unicità per canale
(``uq_comm_active_notice_channel``), il blocco fra PEC ed email di cortesia e
l'unicità delle raccomandate (``active_key``/``active_source_key``). Nessun
cambiamento per i ruoli: i numeri scarichi iniziano con 2, quelli GAIA dei ruoli con 1.

Revision ID: 20261214_1100
Revises: 20261214_1000
Create Date: 2026-12-14
"""

from pathlib import Path

from alembic.util import load_python_file

from alembic import op

revision = "20261214_1100"
down_revision = "20261214_1000"
branch_labels = None
depends_on = None

# The Poste check of the communications branch, and the communications check of the Poste one.
_MESSAGE_POSTE = "        IF EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items p\n"
_POSTE_MESSAGE = (
    "    ELSIF NEW.status <> 'sent' AND EXISTS (SELECT 1 FROM communication_messages m\n"
)
_REPLACEMENTS = (
    (
        _MESSAGE_POSTE,
        "        IF NEW.source_module <> 'scarichi' AND"
        " EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items p\n",
    ),
    (
        _POSTE_MESSAGE,
        "    ELSIF NEW.status <> 'sent' AND NEW.scarichi_notice_id IS NULL"
        " AND EXISTS (SELECT 1 FROM communication_messages m\n",
    ),
)


def previous_guard():
    """The function as left by 20261201_1215 (recipient copies)."""
    folder = str(Path(__file__).parent)
    copies = load_python_file(folder, "20261201_1215_notice_recipient_copies.py")
    original = copies._previous_guard()
    return original.replace("\nBEGIN\n", copies._DECLARATIONS).replace(
        copies._LOCK, copies._LOCK + copies._RECIPIENT_GUARD
    )


def guard():
    text = previous_guard()
    for old, new in _REPLACEMENTS:
        if text.count(old) != 1:
            raise RuntimeError("Unexpected communication reservation function")
        text = text.replace(old, new)
    return text


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute(guard())


def downgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute(previous_guard())
