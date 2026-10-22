import { shouldShowDeliveryPointLayer } from "@/components/catasto/gis/map-filters";
import type { DeliveryPointQuickFilter, ParticelleQuickFilter } from "@/components/catasto/gis/map-filters";

export type ParticelleColorMode = "default" | "district_preview";

export interface GisMapLayerSettings {
  showDistretti: boolean;
  showDistrettiFill?: boolean;
  showParticelleFill?: boolean;
  distrettiOpacity?: number;
  particelleOpacity?: number;
  distretto?: string | null;
  highlightSelected?: boolean;
  distrettoColors?: Record<string, string>;
  particelleQuickFilter?: ParticelleQuickFilter;
  particelleColorMode?: ParticelleColorMode;
  showParticelleTiles?: boolean;
  showDeliveryPoints?: boolean;
  deliveryPointsQuickFilter?: DeliveryPointQuickFilter;
  showDui2026?: boolean;
}

export type LayerVisibility = "visible" | "none";

export function layerVisibility(visible: boolean): LayerVisibility {
  return visible ? "visible" : "none";
}

export function resolveDistrettiLayerStyle(mapLayers: GisMapLayerSettings | undefined) {
  const showDistretti = mapLayers?.showDistretti ?? true;
  const showDistrettiFill = mapLayers?.showDistrettiFill ?? false;
  const distrettiOpacity = mapLayers?.distrettiOpacity ?? 0.3;
  return {
    fillVisibility: layerVisibility(showDistretti && showDistrettiFill),
    outlineVisibility: layerVisibility(showDistretti && !showDistrettiFill),
    fillOpacity: distrettiOpacity,
    outlineOpacity: Math.min(0.32, distrettiOpacity * 0.55 + 0.08),
  };
}

export function resolveParticelleLayerStyle(mapLayers: GisMapLayerSettings | undefined) {
  const showParticelleTiles = mapLayers?.showParticelleTiles ?? true;
  const showParticelleFill = mapLayers?.showParticelleFill ?? false;
  const opacity = mapLayers?.particelleOpacity ?? 0.5;
  const colorMode = mapLayers?.particelleColorMode ?? "default";
  const isDistrictPreview = colorMode === "district_preview";
  return {
    quickFilter: mapLayers?.particelleQuickFilter ?? "all",
    colorMode,
    opacity,
    minZoom: isDistrictPreview ? 10 : 13,
    outlineMinZoom: isDistrictPreview ? 10 : 14,
    fillVisibility: layerVisibility(showParticelleTiles && showParticelleFill),
    tilesVisibility: layerVisibility(showParticelleTiles),
    outlineOpacity: isDistrictPreview ? 0.92 : Math.min(0.65, opacity * 0.7 + 0.08),
  };
}

export function resolvePointLayersVisibility(mapLayers: GisMapLayerSettings | undefined) {
  const showDeliveryPoints = mapLayers?.showDeliveryPoints ?? true;
  const deliveryPointsQuickFilter = mapLayers?.deliveryPointsQuickFilter ?? "all";
  return {
    dui2026: layerVisibility(mapLayers?.showDui2026 ?? false),
    deliveryPointsWithMeter: layerVisibility(
      showDeliveryPoints && shouldShowDeliveryPointLayer(deliveryPointsQuickFilter, true),
    ),
    deliveryPointsWithoutMeter: layerVisibility(
      showDeliveryPoints && shouldShowDeliveryPointLayer(deliveryPointsQuickFilter, false),
    ),
  };
}
