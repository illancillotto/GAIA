"""Mappa «Particelle a ruolo» nel progetto QGIS pronto: una voce per anno."""

from __future__ import annotations

import xml.etree.ElementTree as ET

# Vista creata dalla migrazione 20261216_1100: gli anni devono coincidere.
RUOLO_PARCELS_LAYER = "ruolo_particelle_mappa"
RUOLO_YEARS = (2025, 2024, 2023, 2022)
RUOLO_GROUP_TITLE = "Particelle a ruolo (avvicinati per vederle)"

# Nomi leggibili al posto delle colonne quando si clicca una particella.
FIELD_LABELS = {
    "anno": "Anno del ruolo",
    "nominativo": "Cognome e nome",
    "codice_fiscale": "Codice fiscale",
    "comune": "Comune",
    "foglio": "Foglio",
    "particella": "Particella",
    "subalterno": "Subalterno",
    "distretto": "Distretto",
    "coltura": "Coltura",
    "sup_irrigata_ha": "Superficie irrigata (ettari)",
    "importo_manut": "Manutenzione (euro)",
    "importo_irrig": "Irrigazione (euro)",
    "importo_ist": "Quota istituzionale (euro)",
}


def append_field_labels(map_layer: ET.Element) -> None:
    aliases = ET.SubElement(map_layer, "aliases")
    for field, label in FIELD_LABELS.items():
        ET.SubElement(aliases, "alias", field=field, name=label)
    ET.SubElement(map_layer, "previewExpression").text = '"nominativo"'
