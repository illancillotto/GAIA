"""Batch-load effective payment status for the displayed Poste workspace page."""

from uuid import UUID

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.models import RuoloAvviso


def add_payment_states(db, rows, items):
    visible = {row["item_id"] for row in rows}
    positions = {
        item.id: {UUID(value) for value in item.avviso_ids_json or []}
        for item in items
        if item.id in visible
    }
    ids = set().union(*positions.values())
    states = _effective_states(db, ids)
    for row in rows:
        codes = {states.get(position, "to_review") for position in positions[row["item_id"]]}
        row["payment_state"] = ", ".join(sorted(codes)) or "to_review"
    return rows


def _effective_states(db, ids):
    if not ids:
        return {}
    query, _, _ = repo._base_tributi_query()
    rows = db.execute(query.where(RuoloAvviso.id.in_(ids))).all()
    cores = repo._precompute_tributi_effective_cores(db, rows=rows)
    return {identity: core["payment_status"] for identity, core in cores.items()}
