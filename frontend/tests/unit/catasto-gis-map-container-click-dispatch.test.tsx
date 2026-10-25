import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const log: unknown[][] = [];

  class FakeMap {
    handlers = new Map<string, Array<(event: Record<string, unknown>) => unknown>>();
    layers = new Set<string>();
    sources = new Map<string, unknown>();
    renderedFeatures: Array<Record<string, unknown>> = [];
    queryCalls: unknown[][] = [];
    canvas = { style: { cursor: "" } };
    fitBounds = vi.fn();
    easeTo = vi.fn();
    getZoom = vi.fn(() => 10);
    triggerRepaint = vi.fn();
    setLayerZoomRange = vi.fn();

    on(type: string, layerOrHandler: unknown, maybeHandler?: unknown) {
      if (typeof layerOrHandler === "string" && maybeHandler) return this;
      const handlers = this.handlers.get(type) ?? [];
      handlers.push(layerOrHandler as (event: Record<string, unknown>) => unknown);
      this.handlers.set(type, handlers);
      return this;
    }
    emit(type: string, event: Record<string, unknown> = {}) {
      return Promise.all((this.handlers.get(type) ?? []).map((handler) => handler(event)));
    }
    addControl() {}
    remove() {}
    resize() {}
    addSource(id: string, source: unknown) {
      this.sources.set(id, { ...(source as object), setData: vi.fn(), setTiles: vi.fn() });
    }
    getSource(id: string) { return this.sources.get(id) ?? null; }
    addLayer(layer: { id: string }) { this.layers.add(layer.id); }
    removeLayer(id: string) { this.layers.delete(id); }
    removeSource(id: string) { this.sources.delete(id); }
    getLayer(id: string) { return this.layers.has(id) ? { id } : null; }
    setLayoutProperty() {}
    setPaintProperty() {}
    setFilter() {}
    getCanvas() { return this.canvas; }
    queryRenderedFeatures(...args: unknown[]) {
      this.queryCalls.push(args);
      return this.renderedFeatures;
    }
  }

  return { log, lastMap: null as FakeMap | null, FakeMap, getPopup: vi.fn(), getDeliveryPointPopup: vi.fn() };
});

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: vi.fn(),
  Map: class extends mocks.FakeMap {
    constructor() {
      super();
      mocks.lastMap = this;
    }
  },
  NavigationControl: class {},
  ScaleControl: class {},
  Popup: class {
    constructor(options: unknown) { mocks.log.push(["Popup", options]); }
    setLngLat(value: unknown) { mocks.log.push(["setLngLat", value]); return this; }
    setHTML(html: string) { mocks.log.push(["setHTML", html.includes("Apri scheda completa")]); return this; }
    addTo(map: unknown) { mocks.log.push(["addTo", map === mocks.lastMap]); return this; }
    remove() { mocks.log.push(["popup.remove"]); }
  },
  LngLatBounds: class {
    empty = true;
    extend() { this.empty = false; }
    isEmpty() { return this.empty; }
  },
  GPUInitializationError: class extends Error {},
}));

vi.mock("terra-draw", () => ({
  TerraDraw: class {
    start = vi.fn();
    stop = vi.fn();
    setMode = vi.fn();
    selectFeature = vi.fn();
    clear = vi.fn();
    on() {}
    off() {}
    getSnapshotFeature() { return undefined; }
  },
  TerraDrawPolygonMode: class {},
  TerraDrawSelectMode: class {},
}));

vi.mock("terra-draw-maplibre-gl-adapter", () => ({ TerraDrawMapLibreGLAdapter: class {} }));

vi.mock("@/lib/api/catasto", () => ({
  catastoGisGetPopup: mocks.getPopup,
  catastoGisGetDeliveryPointPopup: mocks.getDeliveryPointPopup,
}));

import MapContainer from "@/components/catasto/gis/MapContainer";

type Handlers = Partial<Record<"onParticellaClick" | "onDeliveryPointClick" | "onOverlayFeatureClick", (value: unknown) => void>>;

function recorder(name: string) {
  return (value: unknown) => { mocks.log.push([name, value]); };
}

const ALL_HANDLERS: Handlers = {
  onParticellaClick: recorder("particella"),
  onDeliveryPointClick: recorder("deliveryPoint"),
  onOverlayFeatureClick: recorder("overlay"),
};

async function clickWith(features: Array<Record<string, unknown>>, handlers: Handlers = ALL_HANDLERS, clicks = 1) {
  render(
    <MapContainer token="tok" onGeometryDrawn={vi.fn()} onSelectionCleared={vi.fn()} selectedIds={[]} filters={{}} drawSignal={0} clearSignal={0} {...handlers} />,
  );
  const map = mocks.lastMap!;
  await act(async () => { await map.emit("load"); });
  map.renderedFeatures = features;
  for (let index = 0; index < clicks; index += 1) {
    await act(async () => { await map.emit("click", { point: { x: 20, y: 30 }, lngLat: { lng: 8.5, lat: 39.8 } }); });
  }
  return map;
}

const geometry = { type: "Point", coordinates: [8.5, 39.8] };

describe("MapContainer click dispatch", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({}) });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    mocks.log.length = 0;
  });

  afterEach(() => {
    vi.clearAllMocks();
    mocks.lastMap = null;
  });

  test("queries the clickable base layers inside a 6px box around the click point", async () => {
    const map = await clickWith([]);
    expect(map.queryCalls).toEqual([[
      [[14, 24], [26, 36]],
      { layers: ["delivery-points-with-meter", "delivery-points-without-meter", "dui-2026-fill", "particelle-hitbox"] },
    ]]);
  });

  test.each([
    ["no feature", []],
    ["blank feature ids", [{ id: "  ", properties: { id: null } }, { properties: {} }]],
    ["numeric zero id", [{ properties: { id: 0 }, layer: { id: "particelle-hitbox" } }]],
  ])("clears every selection when nothing identifiable is clicked (%s)", async (_label, features) => {
    await clickWith(features);
    expect(mocks.log).toEqual([["particella", null], ["overlay", null], ["deliveryPoint", null]]);
  });

  test("tolerates missing handlers when nothing is clicked", async () => {
    await clickWith([], {});
    expect(mocks.log).toEqual([]);
  });

  test.each([
    [
      "named overlay with geometry",
      { properties: { id: 0, __overlayLayerKey: 42, __overlayName: "Overlay A" }, geometry },
      { layer_key: "42", layer_name: "Overlay A", properties: { id: 0, __overlayLayerKey: 42, __overlayName: "Overlay A" }, geometry },
    ],
    [
      "unnamed overlay without geometry",
      { id: false, properties: { __overlayLayerKey: "  ", __overlayName: 7 } },
      { layer_key: "  ", layer_name: null, properties: { __overlayLayerKey: "  ", __overlayName: 7 }, geometry: null },
    ],
  ])("dispatches overlay features whose id is falsy but not blank (%s)", async (_label, feature, expected) => {
    await clickWith([feature]);
    expect(mocks.log).toEqual([["particella", null], ["overlay", expected]]);
    const payload = mocks.log[1][1] as { properties: unknown };
    expect(payload.properties).not.toBe(feature.properties);
  });

  test.each([
    [
      "with properties and geometry",
      { id: "d-1", layer: { id: "dui-2026-fill" }, properties: { id: "d-1", domanda: "DUI-1" }, geometry },
      { layer_key: "dui-2026-live", layer_name: "DUI 2026", properties: { id: "d-1", domanda: "DUI-1" }, geometry },
    ],
    [
      "with null properties and no geometry",
      { id: "d-2", layer: { id: "dui-2026-fill" }, properties: null },
      { layer_key: "dui-2026-live", layer_name: "DUI 2026", properties: {}, geometry: null },
    ],
  ])("dispatches DUI 2026 features as a live overlay (%s)", async (_label, feature, expected) => {
    await clickWith([feature]);
    expect(mocks.log).toEqual([["particella", null], ["deliveryPoint", null], ["overlay", expected]]);
    expect(mocks.getPopup).not.toHaveBeenCalled();
  });

  test.each([
    [
      "with geometry",
      { id: "o-1", layer: { id: "overlay-k-fill" }, properties: { id: "o-1", __overlayFeatureClickMode: "overlay", __overlayLayerKey: "k", __overlayName: "K" }, geometry },
      { layer_key: "k", layer_name: "K", properties: { id: "o-1", __overlayFeatureClickMode: "overlay", __overlayLayerKey: "k", __overlayName: "K" }, geometry },
    ],
    [
      "without geometry",
      { id: "o-2", properties: { id: "o-2", __overlayFeatureClickMode: "overlay", __overlayLayerKey: 3 } },
      { layer_key: "3", layer_name: null, properties: { id: "o-2", __overlayFeatureClickMode: "overlay", __overlayLayerKey: 3 }, geometry: null },
    ],
    [
      "with null geometry",
      { id: "o-3", properties: { id: "o-3", __overlayFeatureClickMode: "overlay", __overlayLayerKey: "k" }, geometry: null },
      { layer_key: "k", layer_name: null, properties: { id: "o-3", __overlayFeatureClickMode: "overlay", __overlayLayerKey: "k" }, geometry: null },
    ],
    ["without a layer key", { id: "o-4", properties: { id: "o-4", __overlayFeatureClickMode: "overlay" }, geometry }, null],
  ])("dispatches overlay-mode features with an id as overlay clicks (%s)", async (_label, feature, expected) => {
    await clickWith([feature]);
    expect(mocks.log).toEqual([["particella", null], ["deliveryPoint", null], ["overlay", expected]]);
    expect(mocks.getPopup).not.toHaveBeenCalled();
    expect(mocks.getDeliveryPointPopup).not.toHaveBeenCalled();
  });

  test("tolerates missing handlers on DUI 2026 and id-less overlay clicks", async () => {
    await clickWith([{ properties: { id: 0, __overlayLayerKey: "k" } }], {});
    await clickWith([{ id: "d-1", layer: { id: "dui-2026-fill" }, properties: {} }], {});
    expect(mocks.log).toEqual([]);
  });

  test.each([
    ["delivery-points-with-meter", "resolves", ["deliveryPoint", { id: "dp" }]],
    ["delivery-points-without-meter", "rejects", ["deliveryPoint", null]],
  ])("fetches delivery point popups for %s (%s)", async (layerId, outcome, last) => {
    if (outcome === "resolves") mocks.getDeliveryPointPopup.mockResolvedValue({ id: "dp" });
    else mocks.getDeliveryPointPopup.mockRejectedValue(new Error("boom"));
    await clickWith([{ id: 5, layer: { id: layerId }, properties: {} }]);
    expect(mocks.getDeliveryPointPopup).toHaveBeenCalledWith("tok", "5");
    expect(mocks.log).toEqual([["overlay", null], ["particella", null], last]);
  });

  test("tolerates missing handlers on delivery point clicks", async () => {
    mocks.getDeliveryPointPopup.mockResolvedValueOnce({ id: "dp" }).mockRejectedValueOnce(new Error("boom"));
    await clickWith([{ id: 5, layer: { id: "delivery-points-with-meter" }, properties: {} }], {}, 2);
    expect(mocks.getDeliveryPointPopup).toHaveBeenCalledTimes(2);
    expect(mocks.log).toEqual([]);
  });

  test("hands particella popup data to the click handler and clears it on failure", async () => {
    mocks.getPopup.mockResolvedValueOnce({ id: "p-1" }).mockRejectedValueOnce(new Error("boom"));
    await clickWith([{ properties: { id: "p-1" }, layer: { id: "particelle-hitbox" } }], ALL_HANDLERS, 2);
    expect(mocks.getPopup).toHaveBeenNthCalledWith(1, "tok", "p-1");
    expect(mocks.log).toEqual([
      ["deliveryPoint", null], ["overlay", null], ["particella", { id: "p-1" }],
      ["deliveryPoint", null], ["overlay", null], ["particella", null],
    ]);
  });

  test("opens a MapLibre popup without a particella handler and removes it on the next click", async () => {
    const data = { id: "p 1", cfm: "CFM", n_anomalie_aperte: 0 };
    mocks.getPopup.mockResolvedValueOnce(data).mockRejectedValueOnce(new Error("boom"));
    await clickWith([{ id: "p 1", properties: {} }], {}, 2);
    expect(mocks.log).toEqual([
      ["Popup", { maxWidth: "320px" }],
      ["setLngLat", { lng: 8.5, lat: 39.8 }],
      ["setHTML", true],
      ["addTo", true],
      ["popup.remove"],
    ]);
  });
});
