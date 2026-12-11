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


def test_tile_sources_stop_at_zoom_16_and_cache_holds_heavy_tiles() -> None:
    config = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "config" / "martin.toml").read_text()
    )
    tables = config["postgres"]["tables"]

    assert config["cache_size_mb"] >= 512
    for name in (
        "cat_particelle_current",
        "cat_delivery_points_current",
        "cat_irrigation_canals_current",
        "cat_dui_2026_current",
    ):
        assert tables[name]["maxzoom"] == 16, name


def test_parcel_tiles_keep_what_the_map_reads_and_drop_the_surfaces() -> None:
    config = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "config" / "martin.toml").read_text()
    )
    properties = config["postgres"]["tables"]["cat_particelle_current"]["properties"]

    # Clic, colori, filtri rapidi e intestazione della scheda provvisoria.
    for name in (
        "id",
        "num_distretto",
        "ha_ruolo",
        "ha_ruolo_inferito",
        "ha_anomalie",
        "cfm",
        "foglio",
        "particella",
    ):
        assert name in properties, name
    assert "superficie_mq" not in properties
    assert "superficie_grafica_mq" not in properties
