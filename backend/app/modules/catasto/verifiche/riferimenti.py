"""Riferimento catastale di una particella nel contratto API della verifica."""

from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.verifiche.schemas import Riferimento


def riferimento(particella: CatParticella) -> Riferimento:
    return Riferimento(
        comune=particella.nome_comune,
        codice_catastale=particella.codice_catastale,
        sezione=particella.sezione_catastale,
        foglio=particella.foglio,
        particella=particella.particella,
        subalterno=particella.subalterno,
    )
