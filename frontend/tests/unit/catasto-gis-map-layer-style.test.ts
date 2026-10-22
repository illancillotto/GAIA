import { describe, expect, test } from "vitest";

import {
  layerVisibility,
  resolveDistrettiLayerStyle,
  resolveParticelleLayerStyle,
  resolvePointLayersVisibility,
} from "@/components/catasto/gis/map-layer-style";

describe("GIS base layer style resolution", () => {
  test("maps a boolean to a MapLibre visibility value", () => {
    expect(layerVisibility(true)).toBe("visible");
    expect(layerVisibility(false)).toBe("none");
  });

  test("resolves district layer defaults and explicit settings", () => {
    expect(resolveDistrettiLayerStyle(undefined)).toEqual({
      fillVisibility: "none",
      outlineVisibility: "visible",
      fillOpacity: 0.3,
      outlineOpacity: Math.min(0.32, 0.3 * 0.55 + 0.08),
    });
    expect(resolveDistrettiLayerStyle({ showDistretti: true, showDistrettiFill: true, distrettiOpacity: 0.6 })).toEqual({
      fillVisibility: "visible",
      outlineVisibility: "none",
      fillOpacity: 0.6,
      outlineOpacity: 0.32,
    });
    expect(resolveDistrettiLayerStyle({ showDistretti: false, showDistrettiFill: true })).toMatchObject({
      fillVisibility: "none",
      outlineVisibility: "none",
    });
  });

  test("resolves parcel layer defaults, district preview and quick filters", () => {
    expect(resolveParticelleLayerStyle(undefined)).toEqual({
      quickFilter: "all",
      colorMode: "default",
      opacity: 0.5,
      minZoom: 13,
      outlineMinZoom: 14,
      fillVisibility: "none",
      tilesVisibility: "visible",
      outlineOpacity: Math.min(0.65, 0.5 * 0.7 + 0.08),
    });
    expect(resolveParticelleLayerStyle({
      showDistretti: true,
      showParticelleFill: true,
      particelleOpacity: 0.9,
      particelleQuickFilter: "ruolo",
      particelleColorMode: "default",
    })).toEqual({
      quickFilter: "ruolo",
      colorMode: "default",
      opacity: 0.9,
      minZoom: 13,
      outlineMinZoom: 14,
      fillVisibility: "visible",
      tilesVisibility: "visible",
      outlineOpacity: 0.65,
    });
    expect(resolveParticelleLayerStyle({
      showDistretti: true,
      showParticelleTiles: false,
      showParticelleFill: true,
      particelleQuickFilter: "ruolo_inferito",
      particelleColorMode: "district_preview",
    })).toEqual({
      quickFilter: "ruolo_inferito",
      colorMode: "district_preview",
      opacity: 0.5,
      minZoom: 10,
      outlineMinZoom: 10,
      fillVisibility: "none",
      tilesVisibility: "none",
      outlineOpacity: 0.92,
    });
  });

  test("resolves DUI and delivery point visibility", () => {
    expect(resolvePointLayersVisibility(undefined)).toEqual({
      dui2026: "none",
      deliveryPointsWithMeter: "visible",
      deliveryPointsWithoutMeter: "visible",
    });
    expect(resolvePointLayersVisibility({
      showDistretti: true,
      showDui2026: true,
      deliveryPointsQuickFilter: "with_meter",
    })).toEqual({
      dui2026: "visible",
      deliveryPointsWithMeter: "visible",
      deliveryPointsWithoutMeter: "none",
    });
    expect(resolvePointLayersVisibility({
      showDistretti: true,
      showDeliveryPoints: false,
      deliveryPointsQuickFilter: "all",
    })).toEqual({
      dui2026: "none",
      deliveryPointsWithMeter: "none",
      deliveryPointsWithoutMeter: "none",
    });
  });
});
