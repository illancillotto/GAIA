import { useCallback, useEffect, useRef } from "react";
import type { Map as MapLibreMap, PointLike } from "maplibre-gl";

import { buildClickableLayerIds } from "@/components/catasto/gis/MapContainer";
import { buildParcelTilePreview, PARCEL_CLICK_LAYER } from "@/components/catasto/gis/map-interaction";
import type { GisMapOverlayLayer, ParticellaPopupData } from "@/types/gis";

/** Stessa tolleranza del clic in MapContainer. */
const CLICK_PADDING = 6;

type ClickedFeature = { id: string; layerId: string | null; properties: Record<string, unknown> | null };

/** L'elemento che MapContainer sceglie per lo stesso clic: stessi layer, stesso ordine, stessa tolleranza. */
export function findClickedFeature(
  map: MapLibreMap,
  point: { x: number; y: number },
  overlayKeys: string[],
): ClickedFeature | null {
  const layers = buildClickableLayerIds(overlayKeys, (layerId) => map.getLayer(layerId) != null);
  const box: [PointLike, PointLike] = [
    [point.x - CLICK_PADDING, point.y - CLICK_PADDING],
    [point.x + CLICK_PADDING, point.y + CLICK_PADDING],
  ];
  for (const feature of map.queryRenderedFeatures(box, { layers })) {
    const id = feature.properties?.id ?? feature.id;
    if (id == null || String(id).trim().length === 0) continue;
    return { id: String(id), layerId: feature.layer?.id ?? null, properties: feature.properties ?? null };
  }
  return null;
}

/**
 * Apre subito la scheda della particella con i dati del tile e scarta le risposte
 * arrivate in ritardo per un clic precedente.
 */
export function useParcelClickPreview(
  token: string | null,
  deliver: (particella: ParticellaPopupData | null) => void,
  overlayLayers: GisMapOverlayLayer[],
) {
  const state = useRef({ token, deliver, overlayKeys: [] as string[], latestId: undefined as string | null | undefined });

  useEffect(() => {
    state.current.token = token;
    state.current.deliver = deliver;
    state.current.overlayKeys = overlayLayers.map((layer) => layer.layer_key);
  }, [deliver, overlayLayers, token]);

  const onMapReady = useCallback((map: MapLibreMap | null) => {
    map?.on("click", (event) => {
      const current = state.current;
      const clicked = current.token ? findClickedFeature(map, event.point, current.overlayKeys) : null;
      current.latestId = clicked?.id ?? null;
      if (clicked?.layerId !== PARCEL_CLICK_LAYER) return;
      const preview = buildParcelTilePreview(clicked.id, clicked.properties);
      // Dopo la gestione del clic di MapContainer, che intanto chiude gli altri popup.
      queueMicrotask(() => {
        if (state.current.latestId === preview.id) state.current.deliver(preview);
      });
    });
  }, []);

  const onParticellaClick = useCallback((particella: ParticellaPopupData | null) => {
    const { latestId } = state.current;
    // undefined: nessun clic visto sulla mappa, la scheda arriva da altrove.
    if (particella && latestId !== undefined && particella.id !== latestId) return;
    state.current.deliver(particella);
  }, []);

  return { onMapReady, onParticellaClick };
}
