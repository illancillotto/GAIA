import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { GisMapOverlayLayer, ParticellaPopupData } from "@/types/gis";

const mocks = vi.hoisted(() => {
  class FakeMap {
    handlers = new Map<string, Array<(event: Record<string, unknown>) => unknown>>();
    layerHandlers = new Map<string, () => void>();
    layers = new Set<string>();
    sources = new Map<string, { setData: ReturnType<typeof vi.fn>; setTiles: ReturnType<typeof vi.fn> }>();
    renderedFeatures: Array<Record<string, unknown>> = [];
    canvas = { style: { cursor: "" } };
    throwOnceForLayer: string | null = null;
    fitBounds = vi.fn();
    easeTo = vi.fn();
    getZoom = vi.fn(() => 10);
    triggerRepaint = vi.fn();
    setLayerZoomRange = vi.fn();
    resize = vi.fn();
    remove = vi.fn();
    setLayoutProperty = vi.fn();
    setPaintProperty = vi.fn();
    removeLayer = vi.fn((id: string) => { this.layers.delete(id); });
    removeSource = vi.fn((id: string) => { this.sources.delete(id); });

    on(type: string, layerOrHandler: unknown, maybeHandler?: unknown) {
      if (typeof layerOrHandler === "string") {
        this.layerHandlers.set(`${type}:${layerOrHandler}`, maybeHandler as () => void);
        return this;
      }
      const handlers = this.handlers.get(type) ?? [];
      handlers.push(layerOrHandler as (event: Record<string, unknown>) => unknown);
      this.handlers.set(type, handlers);
      return this;
    }
    emit(type: string, event: Record<string, unknown> = {}) {
      return Promise.all((this.handlers.get(type) ?? []).map((handler) => handler(event)));
    }
    addControl() {}
    addSource(id: string) { this.sources.set(id, { setData: vi.fn(), setTiles: vi.fn() }); }
    getSource(id: string) { return this.sources.get(id) ?? null; }
    addLayer(layer: { id: string }) { this.layers.add(layer.id); }
    getLayer(id: string) {
      if (this.throwOnceForLayer === id) {
        this.throwOnceForLayer = null;
        throw new Error("style not ready");
      }
      return this.layers.has(id) ? { id } : null;
    }
    setFilter() {}
    getCanvas() { return this.canvas; }
    queryRenderedFeatures() { return this.renderedFeatures; }
  }

  return {
    maps: [] as FakeMap[],
    preload: null as null | ((map: FakeMap) => void),
    popupHtml: [] as string[],
    observerCallbacks: [] as Array<() => void>,
    getPopup: vi.fn(),
    FakeMap,
  };
});

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: vi.fn(),
  Map: class extends mocks.FakeMap {
    constructor() {
      super();
      mocks.preload?.(this);
      mocks.maps.push(this);
    }
  },
  NavigationControl: class {},
  ScaleControl: class {},
  Popup: class {
    setLngLat() { return this; }
    setHTML(html: string) { mocks.popupHtml.push(html); return this; }
    addTo() { return this; }
    remove() {}
  },
  LngLatBounds: class {
    extend() {}
    isEmpty() { return true; }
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
  catastoGisGetDeliveryPointPopup: vi.fn(),
}));

import MapContainer from "@/components/catasto/gis/MapContainer";
import { buildOverlayCentroidOpacity, buildOverlayFillOpacity } from "@/components/catasto/gis/map-filters";

type FakeMapInstance = InstanceType<typeof mocks.FakeMap>;
type Props = Partial<Parameters<typeof MapContainer>[0]>;

const frames = new Map<number, FrameRequestCallback>();
let nextFrameId = 1;
let cancelFrame: ReturnType<typeof vi.fn>;

function element(props: Props = {}) {
  return (
    <MapContainer token="tok" onGeometryDrawn={vi.fn()} onSelectionCleared={vi.fn()} selectedIds={[]} filters={{}} drawSignal={0} clearSignal={0} {...props} />
  );
}

async function renderLoaded(props: Props = {}) {
  const view = render(element(props));
  const map = mocks.maps.at(-1)!;
  await act(async () => { await map.emit("load"); });
  return { view, map };
}

function flushFrames() {
  const pending = Array.from(frames.entries());
  frames.clear();
  for (const [, callback] of pending) callback(0);
}

function paintCalls(map: FakeMapInstance, property: string) {
  return map.setPaintProperty.mock.calls.filter(([, name]) => name === property);
}

function overlay(layerKey: string, extra: Partial<GisMapOverlayLayer> = {}): GisMapOverlayLayer {
  return { layer_key: layerKey, name: layerKey, color: "#123456", visible: true, ...extra };
}

describe("MapContainer effects", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({}) });
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { mocks.observerCallbacks.push(callback); }
      observe() {}
      disconnect() {}
    });
    frames.clear();
    nextFrameId = 1;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      const id = nextFrameId++;
      frames.set(id, callback);
      return id;
    });
    cancelFrame = vi.fn((id: number) => { frames.delete(id); });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(cancelFrame);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    mocks.maps.length = 0;
    mocks.preload = null;
    mocks.popupHtml.length = 0;
    mocks.observerCallbacks.length = 0;
  });

  test("debounces container resizes through animation frames and honours the resize signal", async () => {
    const { view, map } = await renderLoaded();
    expect(Array.from(frames.keys())).toEqual([1]);

    act(() => { mocks.observerCallbacks[0](); });
    expect(cancelFrame).toHaveBeenCalledWith(1);
    expect(Array.from(frames.keys())).toEqual([2]);
    flushFrames();
    expect(map.resize).toHaveBeenCalledTimes(1);

    view.rerender(element({ resizeSignal: 3 }));
    expect(map.resize).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(cancelFrame).toHaveBeenLastCalledWith(2);
    expect(map.remove).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["visible", true],
    ["hidden", false],
  ])("refreshes particelle tiles on visibility change only when the page is %s", async (state, refreshes) => {
    const { map } = await renderLoaded();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state as DocumentVisibilityState);
    const setTiles = map.sources.get("particelle-source")!.setTiles;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(setTiles.mock.calls.length).toBe(refreshes ? 1 : 0);
  });

  test.each([
    ["resolved after the basemap changed", false, ["visible"]],
    ["rejected while still selected", true, ["visible"]],
    ["rejected after the basemap changed", true, ["visible"], true],
  ])("google satellite availability %s", async (_label, rejects, osmVisibility, switchAway = !rejects) => {
    mocks.preload = (map) => { map.layers.add("osm-tiles"); };
    const { view, map } = await renderLoaded({ basemap: "satellite" });
    map.setLayoutProperty.mockClear();
    if (rejects) map.throwOnceForLayer = "google-satellite-tiles";
    view.rerender(element({ basemap: "google_satellite" }));
    if (switchAway) view.rerender(element({ basemap: "osm" }));
    await act(async () => {});
    const osmCalls = map.setLayoutProperty.mock.calls.filter(([id]) => id === "osm-tiles").map(([, , value]) => value);
    expect(osmCalls).toEqual(osmVisibility);
  });

  test("removes stale uploaded layers and sources left by older sessions", async () => {
    mocks.preload = (map) => {
      map.layers.add("uploaded-particelle-fill");
      map.layers.add("uploaded-particelle-centroids");
      map.addSource("uploaded-particelle-source");
    };
    const { map } = await renderLoaded();
    expect(map.removeLayer.mock.calls).toEqual([["uploaded-particelle-fill"], ["uploaded-particelle-centroids"]]);
    expect(map.removeSource.mock.calls).toEqual([["uploaded-particelle-source"]]);
  });

  test("updates existing overlay layers in place and wires pointer cursors", async () => {
    const first = overlay("zone a", { opacity: 0.5, outlineWidth: 3 });
    const { view, map } = await renderLoaded({ overlayLayers: [first] });
    const ids = { fill: "overlay-zone_a-fill", outline: "overlay-zone_a-outline", centroid: "overlay-zone_a-centroid" };

    for (const layerId of [ids.fill, ids.centroid]) {
      map.layerHandlers.get(`mouseenter:${layerId}`)!();
      expect(map.canvas.style.cursor).toBe("pointer");
      map.layerHandlers.get(`mouseleave:${layerId}`)!();
      expect(map.canvas.style.cursor).toBe("");
    }

    map.setPaintProperty.mockClear();
    view.rerender(element({ overlayLayers: [{ ...first, color: "#abcdef" }] }));
    expect(map.sources.get("overlay-zone_a-source")!.setData).toHaveBeenCalledTimes(1);
    expect(map.sources.get("overlay-zone_a-centroid-source")!.setData).toHaveBeenCalledTimes(1);
    expect(map.setPaintProperty.mock.calls.filter(([id]) => String(id).startsWith("overlay-"))).toEqual([
      [ids.fill, "fill-color", ["coalesce", ["get", "__overlayColor"], "#abcdef"]],
      [ids.fill, "fill-opacity", buildOverlayFillOpacity(0.5)],
      [ids.outline, "line-color", ["coalesce", ["get", "__overlayOutlineColor"], "#abcdef"]],
      [ids.outline, "line-opacity", 0.45],
      [ids.outline, "line-width", ["interpolate", ["linear"], ["zoom"], 8, 3.5, 12, 3, 16, Math.max(0.4, 3 * 0.62)]],
      [ids.centroid, "circle-color", ["coalesce", ["get", "__overlayColor"], "#abcdef"]],
      [ids.centroid, "circle-opacity", buildOverlayCentroidOpacity(0.5)],
      [ids.centroid, "circle-stroke-opacity", 0.475],
    ]);
  });

  test("drops a removed overlay even when its map layers and sources are already gone", async () => {
    const { view, map } = await renderLoaded({ overlayLayers: [overlay("gone")] });
    map.layers.clear();
    map.sources.clear();
    view.rerender(element({ overlayLayers: [] }));
    expect(map.removeLayer).not.toHaveBeenCalled();
    expect(map.removeSource).not.toHaveBeenCalled();
    view.rerender(element({ overlayLayers: [overlay("gone")] }));
    expect(map.layers.has("overlay-gone-fill")).toBe(true);
  });

  test.each([
    ["hidden", { visible: false, pulse: true, pulseUntil: 5_000 }],
    ["not pulsing", { pulse: false, pulseUntil: 5_000 }],
    ["without a deadline", { pulse: true }],
    ["already expired", { pulse: true, pulseUntil: 999 }],
  ])("does not animate overlays that are %s", async (_label, extra) => {
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    await renderLoaded({ overlayLayers: [overlay("o", extra)] });
    expect(Array.from(frames.keys())).toEqual([1]);
  });

  test("pulses active overlays, then restores their base style once the pulse expires", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(0);
    const layers = [
      overlay("a", { pulse: true, pulseUntil: 1_000 }),
      overlay("b", { pulse: true, pulseUntil: 1_000, opacity: 0.5, outlineOpacity: 0.4 }),
      overlay("missing", { pulse: true, pulseUntil: 1_000 }),
    ];
    const { map } = await renderLoaded({ overlayLayers: layers });
    for (const suffix of ["fill", "outline", "centroid"]) map.layers.delete(`overlay-missing-${suffix}`);
    map.setPaintProperty.mockClear();
    frames.delete(1);

    flushFrames();
    const touched = new Set(map.setPaintProperty.mock.calls.map(([id]) => id));
    expect(touched.has("overlay-missing-fill")).toBe(false);
    expect(paintCalls(map, "fill-opacity").map(([id, , value]) => [id, Number(value).toFixed(4)])).toEqual([
      ["overlay-a-fill", (0.18 + 0.5 * 0.82 * 0.95).toFixed(4)],
      ["overlay-b-fill", (0.18 + 0.5 * 0.5 * 0.95).toFixed(4)],
    ]);
    expect(paintCalls(map, "line-width").map(([, , value]) => Number(value).toFixed(4))).toEqual(["4.2000", "4.2000"]);
    expect(paintCalls(map, "circle-opacity").map(([, , value]) => Number(value).toFixed(2))).toEqual(["0.92", "0.92"]);
    expect(frames.size).toBe(1);

    map.setPaintProperty.mockClear();
    now.mockReturnValue(2_000);
    flushFrames();
    expect(frames.size).toBe(0);
    expect(map.setPaintProperty.mock.calls).toEqual([
      ["overlay-a-fill", "fill-opacity", buildOverlayFillOpacity(0.82)],
      ["overlay-a-outline", "line-opacity", Math.min(1, 0.82 * 0.9)],
      ["overlay-a-outline", "line-width", ["interpolate", ["linear"], ["zoom"], 8, 2.5, 12, 2, 16, 1.25]],
      ["overlay-a-centroid", "circle-opacity", buildOverlayCentroidOpacity(0.82)],
      ["overlay-a-centroid", "circle-stroke-opacity", Math.min(1, 0.82 * 0.95)],
      ["overlay-b-fill", "fill-opacity", buildOverlayFillOpacity(0.5)],
      ["overlay-b-outline", "line-opacity", 0.4],
      ["overlay-b-outline", "line-width", ["interpolate", ["linear"], ["zoom"], 8, 2.5, 12, 2, 16, 1.25]],
      ["overlay-b-centroid", "circle-opacity", buildOverlayCentroidOpacity(0.5)],
      ["overlay-b-centroid", "circle-stroke-opacity", 0.475],
    ]);
  });

  test("cancels a running pulse and restores the base style on unmount", async () => {
    vi.spyOn(Date, "now").mockReturnValue(0);
    const { view, map } = await renderLoaded({ overlayLayers: [overlay("a", { pulse: true, pulseUntil: 1_000 })] });
    const pulseFrame = Math.max(...frames.keys());
    map.setPaintProperty.mockClear();
    view.unmount();
    expect(cancelFrame).toHaveBeenCalledWith(pulseFrame);
    expect(paintCalls(map, "fill-opacity")).toEqual([["overlay-a-fill", "fill-opacity", buildOverlayFillOpacity(0.82)]]);
  });

  test.each([
    ["min-h-[300px] border", "maplibregl-map relative h-full w-full overflow-hidden rounded-2xl min-h-[300px] border"],
    ["border", "maplibregl-map relative h-full w-full overflow-hidden rounded-2xl min-h-[560px] border"],
  ])("keeps a caller-provided min height (%s)", (className, expected) => {
    const view = render(element({ className }));
    expect((view.container.firstChild as HTMLElement).className).toBe(expected);
  });
});

const BASE_POPUP: ParticellaPopupData = {
  id: "p/1",
  is_current: true,
  suppressed: false,
  missing_fields: [],
  n_anomalie_aperte: 0,
  ha_ruolo: false,
  ha_ruolo_inferito: false,
  anomalie_aperte: [],
};

describe("MapContainer particella popup html", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({}) });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    mocks.maps.length = 0;
    mocks.popupHtml.length = 0;
  });

  test.each([
    [
      "complete data with swapped Capacitas comune",
      {
        cfm: "<CFM & 'x'>",
        nome_comune: "Arborea",
        codice_catastale: "A357",
        foglio: "12",
        particella: "34",
        subalterno: "5",
        superficie_mq: 1234,
        num_distretto: "08",
        nome_distretto: "Canaletta",
        n_anomalie_aperte: 2,
        swapped_capacitas: {
          source_comune_nome: "Terralba",
          source_codice_catastale: "L122",
          source_foglio: "7",
          source_particella: "8",
          source_subalterno: "9",
          anno_tributario_latest: 2025,
          n_righe_ruolo: 1,
        },
      },
      [
        "&lt;CFM &amp; &#039;x&#039;&gt;",
        "Comune: Arborea",
        "Foglio: 12 - Part.: 34 - Sub: 5",
        `Superficie: ${(1234).toLocaleString("it-IT")} mq`,
        "Distretto: 08 (Canaletta)",
        "2 anomalie aperte",
        "In GAIA: <strong>Arborea</strong>",
        "Capacitas/Ruolo: <strong>Terralba</strong>",
        "Rif. sorgente 7/8/9",
        " · anno 2025",
        'href="/catasto/particelle/p%2F1"',
      ],
      ["Nessuna anomalia aperta"],
    ],
    [
      "codes only with partial swap data",
      {
        codice_catastale: "A357",
        superficie_grafica_mq: 50,
        swapped_capacitas: { source_codice_catastale: "L122", n_righe_ruolo: 0 },
      },
      [
        ">Particella</div>",
        "Comune: A357",
        "Foglio: - - Part.: -</div>",
        `Superficie: ${(50).toLocaleString("it-IT")} mq`,
        "Distretto: -</div>",
        "Nessuna anomalia aperta",
        "In GAIA: <strong>A357</strong>",
        "Capacitas/Ruolo: <strong>L122</strong>",
        "Rif. sorgente -/-\n",
      ],
      ["Sub:", " · anno", "anomalie aperte</span>"],
    ],
    [
      "no location data and an empty swap",
      { swapped_capacitas: { n_righe_ruolo: 0 } },
      ["Comune: -", "Superficie: -", "In GAIA: <strong>-</strong>", "Capacitas/Ruolo: <strong>-</strong>"],
      [" mq"],
    ],
    [
      "no swap",
      {},
      ["Comune: -"],
      ["Comune Capacitas diverso"],
    ],
  ])("renders %s", async (_label, data, included, excluded) => {
    mocks.getPopup.mockResolvedValueOnce({ ...BASE_POPUP, ...data });
    const { map } = await renderLoaded();
    map.renderedFeatures = [{ id: "p/1", properties: {} }];
    await act(async () => { await map.emit("click", { point: { x: 1, y: 1 }, lngLat: { lng: 8.5, lat: 39.8 } }); });
    expect(mocks.popupHtml).toHaveLength(1);
    const html = mocks.popupHtml[0];
    for (const fragment of included) expect(html).toContain(fragment);
    for (const fragment of excluded) expect(html).not.toContain(fragment);
  });
});
