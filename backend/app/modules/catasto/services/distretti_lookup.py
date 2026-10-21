"""Risoluzione dei distretti per codice, tollerante alle varianti di codifica.

Nei dati sorgente lo stesso distretto compare con codici diversi ("8" e "08",
"291" e "29a"): la forma di confronto e quella di ``normalize_num_distretto``.
"""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatDistretto
from app.modules.catasto.services.indici import normalize_num_distretto


def index_distretti_by_code(distretti: Iterable[CatDistretto]) -> dict[str, CatDistretto]:
    """Indicizza i distretti per codice salvato e per codice normalizzato.

    Se piu record condividono lo stesso codice normalizzato prevale quello gia
    salvato in forma canonica, altrimenti il primo in ordine di codice.
    """
    index = {item.num_distretto: item for item in distretti}
    for item in sorted(index.values(), key=lambda distretto: distretto.num_distretto):
        index.setdefault(normalize_num_distretto(item.num_distretto) or item.num_distretto, item)
    return index


def load_distretti_by_code(db: Session) -> dict[str, CatDistretto]:
    return index_distretti_by_code(db.execute(select(CatDistretto)).scalars().all())


def find_distretto_by_code(index: dict[str, CatDistretto], code: str) -> CatDistretto | None:
    """Risolve un codice distretto: prima il match esatto, poi il codice normalizzato."""
    return index.get(code) or index.get(normalize_num_distretto(code) or code)
