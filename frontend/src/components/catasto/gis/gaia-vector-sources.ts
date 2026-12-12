import type { ExpressionSpecification, FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { Map as MapLibreMap, VectorTileSource } from "maplibre-gl";

type GaiaVectorSource = { id: string; layer: string; minzoom: number; maxzoom: number };

// Sorgenti Martin della mappa GAIA. Oltre lo zoom 16 MapLibre ingrandisce i tile già scaricati.
export const GAIA_VECTOR_SOURCES: readonly GaiaVectorSource[] = [
  { id: "distretti-source", layer: "cat_distretti", minzoom: 7, maxzoom: 16 },
  { id: "distretti-boundaries-source", layer: "cat_distretti_boundaries", minzoom: 7, maxzoom: 16 },
  { id: "particelle-source", layer: "cat_particelle_current", minzoom: 10, maxzoom: 16 },
  // Particelle a ruolo fuse per distretto: servono solo da lontano, dove i tile delle particelle pesano troppo.
  { id: "ruolo-overview-source", layer: "cat_particelle_ruolo_overview", minzoom: 8, maxzoom: 12 },
  { id: "delivery-points-source", layer: "cat_delivery_points_current", minzoom: 11, maxzoom: 16 },
  { id: "irrigation-canals-source", layer: "cat_irrigation_canals_current", minzoom: 10, maxzoom: 16 },
  { id: "dui-2026-source", layer: "cat_dui_2026_current", minzoom: 10, maxzoom: 16 },
];

export function buildGaiaTilesUrl(layer: string, revision: string): string {
  return `${window.location.origin}/tiles/${layer}/{z}/{x}/{y}?v=${encodeURIComponent(revision)}`;
}

export function addGaiaVectorSources(map: MapLibreMap, revision: string): void {
  for (const source of GAIA_VECTOR_SOURCES) {
    map.addSource(source.id, {
      type: "vector",
      tiles: [buildGaiaTilesUrl(source.layer, revision)],
      minzoom: source.minzoom,
      maxzoom: source.maxzoom,
    });
  }
}

export function setGaiaVectorTiles(map: MapLibreMap, revision: string): void {
  for (const source of GAIA_VECTOR_SOURCES) {
    (map.getSource(source.id) as VectorTileSource | undefined)?.setTiles([buildGaiaTilesUrl(source.layer, revision)]);
  }
}

const RUOLO_OVERVIEW_LAYER = "ruolo-overview-fill";
const RUOLO_OVERVIEW_COLOR: ExpressionSpecification = ["match", ["get", "tipo"], "ruolo", "#10B981", "#F59E0B"];

// Da lontano (zoom 8-12) la mappa disegna le aree a ruolo; dallo zoom 13 le particelle vere.
export function addRuoloOverviewLayer(map: MapLibreMap): void {
  map.addLayer({
    id: RUOLO_OVERVIEW_LAYER,
    type: "fill",
    source: "ruolo-overview-source",
    "source-layer": "cat_particelle_ruolo_overview",
    minzoom: 8,
    maxzoom: 13,
    layout: { visibility: "none" },
    paint: { "fill-color": RUOLO_OVERVIEW_COLOR, "fill-opacity": 0.6 },
  });
}

export function updateRuoloOverviewLayer(
  map: MapLibreMap,
  options: { visible: boolean; opacity: number; filter: FilterSpecification | null },
): void {
  if (!map.getLayer(RUOLO_OVERVIEW_LAYER)) return;
  map.setLayoutProperty(RUOLO_OVERVIEW_LAYER, "visibility", options.visible ? "visible" : "none");
  map.setPaintProperty(RUOLO_OVERVIEW_LAYER, "fill-opacity", Math.max(0.5, options.opacity));
  map.setFilter(RUOLO_OVERVIEW_LAYER, options.filter);
}
