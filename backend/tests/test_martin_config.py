from pathlib import Path

import yaml


def test_district_boundary_tiles_use_the_precomputed_parts() -> None:
    config = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "config" / "martin.toml").read_text()
    )
    source = config["postgres"]["tables"]["cat_distretti_boundaries"]

    # L'URL dei tile e il nome del layer restano quelli usati dalla mappa.
    assert source["layer_id"] == "cat_distretti_boundaries"
    assert source["table"] == "cat_distretti_boundary_tiles"
