import { act, renderHook } from "@testing-library/react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, test, vi } from "vitest";

vi.mock("@/components/catasto/gis/MapContainer", () => ({
  buildClickableLayerIds: (overlayKeys: Iterable<string>, hasLayer: (id: string) => boolean) =>
    [...Array.from(overlayKeys).map((key) => `overlay-${key}-fill`), "delivery-points-with-meter", "particelle-hitbox"].filter(hasLayer),
}));

import { findClickedFeature, useParcelClickPreview } from "@/app/catasto/gis/use-parcel-click-preview";
import type { GisMapOverlayLayer, ParticellaPopupData } from "@/types/gis";

type Feature = { id?: string; layer?: { id: string }; properties?: Record<string, unknown> | null };

function fakeMap(layers: string[]) {
  let clickHandler: ((event: { point: { x: number; y: number } }) => void) | null = null;
  const map = {
    features: [] as Feature[],
    queryRenderedFeatures: vi.fn(() => map.features),
    getLayer: (id: string) => (layers.includes(id) ? { id } : undefined),
    on: vi.fn((type: string, handler: typeof clickHandler) => {
      if (type === "click") clickHandler = handler;
    }),
    click: async (features: Feature[]) => {
      map.features = features;
      clickHandler?.({ point: { x: 10, y: 20 } });
      await Promise.resolve();
    },
  };
  return map;
}

const asMap = (map: ReturnType<typeof fakeMap>) => map as unknown as MapLibreMap;
const overlay = { layer_key: "focus" } as GisMapOverlayLayer;
const parcelFeature = (id: string): Feature => ({ layer: { id: "particelle-hitbox" }, properties: { id, foglio: "4" } });

describe("findClickedFeature", () => {
  test("uses the same layers, order and tolerance as the map click", () => {
    const map = fakeMap(["overlay-focus-fill", "particelle-hitbox"]);
    map.features = [
      { layer: { id: "overlay-focus-fill" }, properties: { id: " " } },
      { id: "feature-2", layer: { id: "overlay-focus-fill" }, properties: null },
      parcelFeature("p1"),
    ];
    expect(findClickedFeature(asMap(map), { x: 10, y: 20 }, ["focus"])).toEqual({
      id: "feature-2", layerId: "overlay-focus-fill", properties: null,
    });
    expect(map.queryRenderedFeatures).toHaveBeenCalledWith([[4, 14], [16, 26]], {
      layers: ["overlay-focus-fill", "particelle-hitbox"],
    });
    map.features = [{ id: "x" }];
    expect(findClickedFeature(asMap(map), { x: 0, y: 0 }, [])).toEqual({ id: "x", layerId: null, properties: null });
    map.features = [];
    expect(findClickedFeature(asMap(map), { x: 0, y: 0 }, [])).toBeNull();
  });
});

describe("useParcelClickPreview", () => {
  function setup(token: string | null = "token") {
    const deliver = vi.fn();
    const map = fakeMap(["delivery-points-with-meter", "particelle-hitbox", "overlay-focus-fill"]);
    const hook = renderHook(() => useParcelClickPreview(token, deliver, [overlay]));
    act(() => hook.result.current.onMapReady(asMap(map)));
    return { deliver, map, hook };
  }

  test("opens the card at once with the tile data, then the full card", async () => {
    const { deliver, map, hook } = setup();
    await act(() => map.click([parcelFeature("p1")]));
    expect(deliver).toHaveBeenLastCalledWith(expect.objectContaining({ id: "p1", foglio: "4", is_preview: true }));
    const full = { id: "p1" } as ParticellaPopupData;
    act(() => hook.result.current.onParticellaClick(full));
    expect(deliver).toHaveBeenLastCalledWith(full);
  });

  test("drops the answer to an older click and passes closing signals", async () => {
    const { deliver, map, hook } = setup();
    await act(() => map.click([parcelFeature("p1")]));
    await act(() => map.click([parcelFeature("p2")]));
    deliver.mockClear();
    act(() => hook.result.current.onParticellaClick({ id: "p1" } as ParticellaPopupData));
    expect(deliver).not.toHaveBeenCalled();
    act(() => hook.result.current.onParticellaClick(null));
    expect(deliver).toHaveBeenCalledExactlyOnceWith(null);
  });

  test("passes cards opened from other layers and skips the preview there", async () => {
    const { deliver, map, hook } = setup();
    await act(() => map.click([{ layer: { id: "overlay-focus-fill" }, properties: { id: "p9" } }]));
    expect(deliver).not.toHaveBeenCalled();
    act(() => hook.result.current.onParticellaClick({ id: "p9" } as ParticellaPopupData));
    expect(deliver).toHaveBeenCalledExactlyOnceWith({ id: "p9" });
  });

  test("skips the preview when a newer click arrives first or without a session", async () => {
    const { deliver, map } = setup();
    map.features = [parcelFeature("p1")];
    act(() => {
      (map.on.mock.calls[0][1] as (event: unknown) => void)({ point: { x: 1, y: 1 } });
      map.features = [];
      (map.on.mock.calls[0][1] as (event: unknown) => void)({ point: { x: 1, y: 1 } });
    });
    await act(() => Promise.resolve());
    expect(deliver).not.toHaveBeenCalled();

    const anonymous = setup(null);
    await act(() => anonymous.map.click([parcelFeature("p1")]));
    expect(anonymous.deliver).not.toHaveBeenCalled();
  });

  test("passes cards that do not come from a map click", () => {
    const { deliver, hook } = setup();
    act(() => hook.result.current.onParticellaClick({ id: "p5" } as ParticellaPopupData));
    expect(deliver).toHaveBeenCalledExactlyOnceWith({ id: "p5" });
  });

  test("drops a late card after a click on an empty spot", async () => {
    const { deliver, map, hook } = setup();
    await act(() => map.click([]));
    act(() => hook.result.current.onParticellaClick({ id: "p1" } as ParticellaPopupData));
    expect(deliver).not.toHaveBeenCalled();
  });

  test("ignores a missing map", () => {
    const { hook } = setup();
    expect(() => hook.result.current.onMapReady(null)).not.toThrow();
  });
});
